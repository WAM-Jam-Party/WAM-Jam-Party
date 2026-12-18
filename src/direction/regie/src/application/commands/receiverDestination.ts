import { approveReceiver, closePairing, expirePairing, maySendVideo, openPairing, pairingPolicy, rejectCandidate, submitCode } from '../../domain/projection/receiverPairing';
import type { PairingPolicy, ReceiverPairing } from '../../domain/projection/receiverPairing';
import { receiverAddress } from '../../domain/projection/receiverProtocol';
import type { DirectorMessage, ReceiverMessage } from '../../domain/projection/receiverProtocol';
import { maxReconnections } from '../../domain/projection/receiverView';
import type { ProjectionProfile } from '../../domain/rendering/projectionBudget';
import type { DestinationEvent, DestinationHandle, DestinationPort, DestinationRequest, ProjectionClock } from '../ports/projection';
import type { PeerFactory, PeerLink, PeerState, SignalingPort, SignalingSession } from '../ports/receiver';

export type ReceiverLinkPhase = 'idle' | 'opening' | 'pairing' | 'connecting' | 'live' | 'interrupted';
export interface ReceiverLinkSnapshot {
  readonly phase: ReceiverLinkPhase;
  /** Receiver page addresses without the code, to type by hand. */
  readonly addresses: readonly string[];
  /** Address opened by the QR code, carrying the current code in its fragment; null without a valid code. */
  readonly link: string | null;
  readonly code: string | null;
  readonly remainingSeconds: number | null;
  /** A device entered the right code and waits for AUTORISER / REFUSER. */
  readonly candidate: boolean;
  readonly authorized: boolean;
  readonly notice: string | null;
}
export interface ReceiverLinkActions {
  snapshot(): ReceiverLinkSnapshot;
  subscribe(listener: () => void): () => void;
  approve(): void;
  reject(): void;
  /** New code for a first or a replacement device; the authorised device keeps receiving until a replacement is approved. */
  newCode(): void;
}
export interface ReceiverDestinationOptions {
  readonly signaling: SignalingPort;
  readonly peers: PeerFactory;
  readonly clock: ProjectionClock;
  /** Uniform integer in [0, size) from a cryptographic source. */
  readonly randomIndex: (size: number) => number;
  readonly policy?: PairingPolicy;
  /** Interruption tolerated before the destination is declared lost. */
  readonly reconnectWindowMs?: number;
}

export const receiverNotices = Object.freeze({
  opening: 'Ouverture de la session de réception…',
  waitingCode: 'Ouvrir l’adresse sur l’appareil (ou scanner le QR code), puis saisir le code.',
  candidate: 'Un appareil a saisi le bon code : AUTORISER ou REFUSER.',
  expired: 'Code expiré : choisir NOUVEAU CODE pour connecter un appareil.',
  noCode: 'Aucun code actif : demander un nouveau code au réalisateur.',
  rejected: 'Connexion refusée par le réalisateur.',
  replacedCandidate: 'Un autre appareil a saisi le code : demande remplacée.',
  revoked: 'Accès retiré par le réalisateur : un autre appareil reçoit la projection.',
  replacing: 'Remplacement de l’appareil récepteur en cours…',
  /** Shown on the device while the régie image is paused (T24); the régie reason stays on the régie. */
  paused: 'Image momentanément interrompue par la régie : elle reprendra automatiquement.',
  receiverLeft: 'Appareil récepteur déconnecté.',
  network: 'Liaison réseau avec l’appareil interrompue : attendre ou toucher « Reconnecter » sur l’appareil.',
  failed: 'Connexion directe impossible : vérifier que les deux appareils sont sur le même réseau Wi-Fi ou Ethernet (un réseau invité peut isoler les appareils).',
  lost: 'Liaison avec l’appareil perdue après le délai de reconnexion.',
  serviceLost: 'Service local de réception arrêté ou injoignable.',
  unreachable: 'Service local de réception injoignable : lancer « npm run receiver » sur cet ordinateur, puis réessayer.',
  busy: 'Une session de réception est déjà ouverte : utiliser NOUVEAU CODE pour remplacer l’appareil.',
  cancelled: 'Projection annulée.',
});

const idle: ReceiverLinkSnapshot = Object.freeze({ phase: 'idle', addresses: Object.freeze([]), link: null, code: null, remainingSeconds: null, candidate: false, authorized: false, notice: null });
const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/**
 * Receiver destination: opens a session on the local service, shows an address and a temporary code,
 * and sends video only to the device approved by the director (domain `receiverPairing`). It owns the
 * signalling session, the expiry and reconnection timers and the peer link; `close` releases all once.
 */
export class ReceiverDestination<T> implements DestinationPort<T>, ReceiverLinkActions {
  readonly kind = 'receiver' as const;
  private session: ReceiverSession | null = null;
  private opening = false;
  private lastNotice: string | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly options: ReceiverDestinationOptions;

  constructor(options: ReceiverDestinationOptions) { this.options = options; }

  snapshot(): ReceiverLinkSnapshot {
    if (this.session) return this.session.snapshot();
    if (this.opening) return Object.freeze({ ...idle, phase: 'opening', notice: receiverNotices.opening });
    return this.lastNotice ? Object.freeze({ ...idle, notice: this.lastNotice }) : idle;
  }

  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }

  approve(): void { this.require().approve(); }
  reject(): void { this.require().reject(); }
  newCode(): void { this.require().newCode(); }

  async open(request: DestinationRequest<T>, signal: AbortSignal): Promise<DestinationHandle> {
    if (signal.aborted) throw new Error(receiverNotices.cancelled);
    if (this.session || this.opening) throw new Error(receiverNotices.busy);
    this.opening = true; this.lastNotice = null; this.changed();
    let channel: SignalingSession;
    try {
      channel = await this.options.signaling.open(signal);
    } catch (error) {
      this.opening = false; this.changed();
      throw new Error(signal.aborted ? receiverNotices.cancelled : `${receiverNotices.unreachable}${error instanceof Error && error.message ? ` (${error.message})` : ''}`, { cause: error });
    }
    this.opening = false;
    if (signal.aborted) { channel.close(); this.changed(); throw new Error(receiverNotices.cancelled); }
    const session = new ReceiverSession(channel, request.profile, this.options, () => this.changed(), (notice) => {
      if (this.session === session) { this.session = null; this.lastNotice = notice; }
      this.changed();
    });
    this.session = session;
    this.changed();
    return session.handle;
  }

  private require(): ReceiverSession {
    if (!this.session) throw new Error('Aucune session de réception ouverte.');
    return this.session;
  }

  private changed(): void { for (const listener of [...this.listeners]) listener(); }
}

class ReceiverSession {
  readonly handle: DestinationHandle;
  private pairing: ReceiverPairing;
  private peer: PeerLink | null = null;
  private peerCleanup: Array<() => void> = [];
  private restarts = 0;
  /** True once the authorised device presented an image; a later loss is an interruption. */
  private live = false;
  private interrupted = false;
  private closed = false;
  /** The general image is paused on the régie side; the authorised device is told so. */
  private sourcePaused = false;
  private notice: string | null = receiverNotices.waitingCode;
  private resolveFirst: (() => void) | null = null;
  private readonly first: Promise<void>;
  private readonly timers = new AbortController();
  private expiry: AbortController | null = null;
  private lost: AbortController | null = null;
  private readonly events = new Set<(event: DestinationEvent) => void>();
  private readonly unsubscribe: Array<() => void>;
  private readonly channel: SignalingSession;
  private readonly profile: ProjectionProfile;
  private readonly options: ReceiverDestinationOptions;
  private readonly changed: () => void;
  private readonly ended: (notice: string | null) => void;

  constructor(channel: SignalingSession, profile: ProjectionProfile, options: ReceiverDestinationOptions, changed: () => void, ended: (notice: string | null) => void) {
    this.channel = channel; this.profile = profile; this.options = options; this.changed = changed; this.ended = ended;
    this.first = new Promise<void>((resolve) => { this.resolveFirst = resolve; });
    this.pairing = openPairing(options.randomIndex, options.clock.now(), null, options.policy ?? pairingPolicy);
    this.unsubscribe = [
      channel.subscribe((from, message) => this.onMessage(from, message)),
      channel.onLost(() => this.terminate(receiverNotices.serviceLost)),
    ];
    this.armExpiry();
    this.countdown();
    this.handle = {
      kind: 'receiver',
      firstFrame: (signal) => signal.aborted ? Promise.reject(new Error(receiverNotices.cancelled)) : new Promise<void>((resolve, reject) => {
        const cancel = () => reject(new Error(receiverNotices.cancelled));
        signal.addEventListener('abort', cancel, { once: true });
        void this.first.then(() => { signal.removeEventListener('abort', cancel); resolve(); });
      }),
      subscribe: (listener) => { this.events.add(listener); return () => { this.events.delete(listener); }; },
      close: () => this.close(null),
      pause: () => this.setSourcePaused(true),
      resume: () => this.setSourcePaused(false),
    };
  }

  snapshot(): ReceiverLinkSnapshot {
    const now = this.options.clock.now();
    const valid = this.pairing.code !== null && now < this.pairing.expiresAtMs ? this.pairing.code : null;
    const phase: ReceiverLinkPhase = this.interrupted ? 'interrupted' : this.live ? 'live' : this.pairing.authorized ? 'connecting' : 'pairing';
    const addresses = this.channel.addresses;
    return Object.freeze({
      phase, addresses, code: valid,
      link: valid && addresses.length ? receiverAddress(addresses[0], valid) : null,
      remainingSeconds: valid ? Math.max(1, Math.ceil((this.pairing.expiresAtMs - now) / 1000)) : null,
      candidate: valid !== null && this.pairing.candidate !== null,
      authorized: this.pairing.authorized !== null,
      notice: this.notice,
    });
  }

  approve(): void {
    this.assertOpen();
    const candidate = this.pairing.candidate;
    if (!candidate) throw new Error('Aucun appareil en attente d’autorisation.');
    const { pairing, revoked } = approveReceiver(this.pairing, candidate, this.options.clock.now());
    this.pairing = pairing;
    this.expiry?.abort(); this.expiry = null;
    this.closePeer();
    if (revoked) this.send(revoked, { type: 'revoked', reason: receiverNotices.revoked });
    this.send(candidate, { type: 'approved' });
    if (this.sourcePaused) this.send(candidate, { type: 'paused', reason: receiverNotices.paused });
    this.restarts = 0;
    if (this.live) {
      // The previous device no longer receives anything: say so until the new one presents an image.
      this.interrupt(receiverNotices.replacing);
    } else this.notice = null;
    this.startPeer(candidate);
    this.emit({ type: 'paired' });
    this.changed();
  }

  reject(): void {
    this.assertOpen();
    const candidate = this.pairing.candidate;
    if (!candidate) throw new Error('Aucun appareil en attente d’autorisation.');
    this.pairing = rejectCandidate(this.pairing);
    this.send(candidate, { type: 'pairing', status: 'rejected', reason: receiverNotices.rejected });
    this.notice = receiverNotices.waitingCode;
    this.changed();
  }

  newCode(): void {
    this.assertOpen();
    const candidate = this.pairing.candidate;
    this.pairing = openPairing(this.options.randomIndex, this.options.clock.now(), this.pairing, this.options.policy ?? pairingPolicy);
    if (candidate) this.send(candidate, { type: 'pairing', status: 'closed', reason: receiverNotices.noCode });
    this.notice = receiverNotices.waitingCode;
    this.armExpiry();
    this.changed();
  }

  private onMessage(from: string, message: ReceiverMessage): void {
    if (this.closed) return;
    const authorized = maySendVideo(this.pairing, from);
    switch (message.type) {
      case 'joined':
        return;
      case 'code':
        this.onCode(from, message.code);
        return;
      case 'answer':
        if (authorized && this.peer) void this.peer.accept(message.sdp).catch((error: unknown) => this.onPeerState('failed', errorMessage(error, receiverNotices.failed)));
        return;
      case 'ice':
        if (authorized && this.peer) void this.peer.addCandidate(message.candidate).catch(() => undefined);
        return;
      case 'presented':
        if (authorized) this.onPresented();
        return;
      case 'reconnect':
        if (authorized && this.peer && this.restarts < maxReconnections) { this.restarts++; this.negotiate(from, this.peer, true); }
        return;
      case 'leave':
      case 'gone':
        if (authorized) { this.terminate(receiverNotices.receiverLeft); return; }
        if (this.pairing.candidate === from) { this.pairing = rejectCandidate(this.pairing); this.notice = receiverNotices.waitingCode; this.changed(); }
        return;
    }
  }

  private setSourcePaused(paused: boolean): void {
    if (this.closed || this.sourcePaused === paused) return;
    this.sourcePaused = paused;
    // Only the authorised device receives video, so only it is told; a candidate has nothing to show.
    const device = this.pairing.authorized;
    if (device) this.send(device, paused ? { type: 'paused', reason: receiverNotices.paused } : { type: 'resumed' });
  }

  private onCode(from: string, code: string): void {
    if (this.pairing.code === null) { this.send(from, { type: 'pairing', status: 'closed', reason: receiverNotices.noCode }); return; }
    const previous = this.pairing.candidate;
    let result: ReturnType<typeof submitCode>;
    try { result = submitCode(this.pairing, from, code, this.options.clock.now(), this.options.policy ?? pairingPolicy); } catch { return; }
    this.pairing = result.pairing;
    if (result.status === 'awaiting-approval') {
      if (previous && previous !== from) this.send(previous, { type: 'pairing', status: 'rejected', reason: receiverNotices.replacedCandidate });
      this.send(from, { type: 'pairing', status: 'awaiting-approval' });
      this.notice = receiverNotices.candidate;
    } else {
      this.send(from, { type: 'pairing', status: result.status, reason: result.reason });
      if (result.status !== 'invalid') this.notice = result.status === 'expired' ? receiverNotices.expired : result.reason;
    }
    this.changed();
  }

  private onPresented(): void {
    this.lost?.abort(); this.lost = null;
    const resumed = this.interrupted;
    this.live = true; this.interrupted = false; this.notice = null;
    this.resolveFirst?.(); this.resolveFirst = null;
    if (resumed) this.emit({ type: 'resumed' });
    this.changed();
  }

  private startPeer(receiver: string): void {
    const peer = this.options.peers.create(this.profile);
    this.peer = peer;
    this.peerCleanup = [
      peer.onCandidate((candidate) => { if (this.peer === peer) this.send(receiver, { type: 'ice', candidate }); }),
      peer.onState((state) => { if (this.peer === peer) this.onPeerState(state); }),
    ];
    this.negotiate(receiver, peer, false);
  }

  private negotiate(receiver: string, peer: PeerLink, restart: boolean): void {
    peer.offer(restart).then(
      (sdp) => { if (this.peer === peer && !this.closed) this.send(receiver, { type: 'offer', sdp }); },
      (error: unknown) => { if (this.peer === peer) this.onPeerState('failed', errorMessage(error, receiverNotices.failed)); },
    );
  }

  private onPeerState(state: PeerState, detail?: string): void {
    if (this.closed || (state !== 'disconnected' && state !== 'failed')) return;
    const reason = state === 'failed' ? detail ?? receiverNotices.failed : receiverNotices.network;
    // Before any image, a failure is final for this request; afterwards it is an interruption with a bounded window.
    if (!this.live) { if (state === 'failed') this.terminate(reason); return; }
    this.interrupt(reason);
  }

  private interrupt(reason: string): void {
    this.notice = reason;
    if (!this.interrupted) { this.interrupted = true; this.emit({ type: 'interrupted', reason }); }
    if (!this.lost) {
      const lost = new AbortController();
      this.lost = lost;
      const forward = () => lost.abort();
      this.timers.signal.addEventListener('abort', forward, { once: true });
      this.options.clock.delay(this.options.reconnectWindowMs ?? 30_000, lost.signal).then(() => {
        this.timers.signal.removeEventListener('abort', forward);
        if (this.lost === lost) this.terminate(receiverNotices.lost);
      }, () => this.timers.signal.removeEventListener('abort', forward));
    }
    this.changed();
  }

  /** Refreshes the remaining time shown with the code, once per second while a code is valid. */
  private countdown(): void {
    this.options.clock.delay(1000, this.timers.signal).then(() => {
      if (this.closed) return;
      if (this.pairing.code !== null && this.options.clock.now() < this.pairing.expiresAtMs) this.changed();
      this.countdown();
    }, () => undefined);
  }

  private armExpiry(): void {
    this.expiry?.abort();
    const expiry = new AbortController();
    this.expiry = expiry;
    const forward = () => expiry.abort();
    this.timers.signal.addEventListener('abort', forward, { once: true });
    const wait = Math.max(0, this.pairing.expiresAtMs - this.options.clock.now());
    this.options.clock.delay(wait, expiry.signal).then(() => {
      this.timers.signal.removeEventListener('abort', forward);
      if (this.expiry !== expiry || this.closed) return;
      this.expiry = null;
      const candidate = this.pairing.candidate;
      this.pairing = expirePairing(this.pairing, Math.max(this.options.clock.now(), this.pairing.expiresAtMs));
      if (candidate) this.send(candidate, { type: 'pairing', status: 'expired', reason: 'Code expiré : en demander un nouveau au réalisateur.' });
      this.notice = receiverNotices.expired;
      this.changed();
    }, () => this.timers.signal.removeEventListener('abort', forward));
  }

  private send(to: string, message: DirectorMessage): void {
    void this.channel.send(to, message).catch(() => undefined);
  }

  private emit(event: DestinationEvent): void { for (const listener of [...this.events]) listener(event); }

  private closePeer(): void {
    const peer = this.peer;
    this.peer = null;
    this.peerCleanup.forEach((cleanup) => cleanup()); this.peerCleanup = [];
    peer?.close();
  }

  /** Lost from the receiver side or the service: report a closure, then release everything. */
  private terminate(reason: string): void {
    if (this.closed) return;
    this.emit({ type: 'closed', reason });
    this.close(reason);
  }

  private close(notice: string | null): void {
    if (this.closed) return;
    this.closed = true;
    this.timers.abort();
    this.expiry = null; this.lost = null;
    this.closePeer();
    this.pairing = closePairing(this.pairing);
    this.unsubscribe.forEach((unsubscribe) => unsubscribe());
    this.channel.close();
    this.events.clear();
    this.ended(notice);
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('Session de réception terminée.');
  }
}
