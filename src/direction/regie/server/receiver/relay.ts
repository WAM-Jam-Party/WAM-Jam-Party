/**
 * In-memory relay of the local receiver service. It forwards pairing and WebRTC negotiation messages
 * between one director session and a few receiver pages; it never decides a pairing (the director
 * page applies the domain policy) and never logs message contents, so codes are not journaled.
 * Pure Node-free logic: sinks, randomness and time are injected.
 */
export interface Sink {
  send(data: unknown): void;
  end(): void;
}
export interface RelayOptions {
  readonly maxReceivers: number;
  readonly maxQueued: number;
  readonly maxMessagesPerMinute: number;
  /** Cryptographic random identifier made of [A-Za-z0-9_-], at least 16 characters. */
  readonly randomId: () => string;
  readonly now: () => number;
}
export type RelayResult<T = undefined> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly status: number; readonly reason: string };

/** Types a receiver page may send; mirrors `receiverSentTypes` of the domain protocol. */
export const receiverTypes: readonly string[] = Object.freeze(['code', 'answer', 'ice', 'presented', 'reconnect', 'leave']);
/** Director messages that end the receiver stream after delivery. */
const terminalTypes: readonly string[] = ['revoked', 'closed'];
const idPattern = /^[A-Za-z0-9_-]{16,64}$/;

interface Endpoint { sink: Sink | null; readonly queue: unknown[]; readonly sent: number[] }
const endpoint = (): Endpoint => ({ sink: null, queue: [], sent: [] });

const ok = <T>(value: T): RelayResult<T> => ({ ok: true, value });
const fail = (status: number, reason: string): RelayResult<never> => ({ ok: false, status, reason });

export class Relay {
  private token: string | null = null;
  private director: Endpoint = endpoint();
  private readonly receivers = new Map<string, Endpoint>();
  private readonly options: RelayOptions;

  // No parameter property: this file runs directly under Node's type stripping.
  constructor(options: RelayOptions) { this.options = options; }

  get sessionOpen(): boolean { return this.token !== null; }
  get receiverCount(): number { return this.receivers.size; }

  /** Opens the single director session; a previous one is closed and its receivers informed. */
  openSession(): RelayResult<{ token: string }> {
    this.closeAll('Session de réception remplacée par le réalisateur.');
    const token = this.options.randomId();
    if (!idPattern.test(token)) return fail(500, 'Identifiant de session invalide.');
    this.token = token;
    this.director = endpoint();
    return ok({ token });
  }

  closeSession(token: string): RelayResult {
    if (!this.isDirector(token)) return fail(403, 'Session de réception inconnue.');
    this.closeAll('Projection arrêtée par le réalisateur.');
    return ok(undefined);
  }

  attachDirector(token: string, sink: Sink): RelayResult {
    if (!this.isDirector(token)) return fail(403, 'Session de réception inconnue.');
    this.director.sink?.end();
    this.director.sink = sink;
    for (const message of this.director.queue.splice(0)) sink.send(message);
    return ok(undefined);
  }

  /** The director stream closed (page reloaded or closed): the session ends with it. */
  detachDirector(token: string, sink: Sink): void {
    if (!this.isDirector(token) || this.director.sink !== sink) return;
    this.director.sink = null;
    this.closeAll('Régie déconnectée : demander un nouveau code au réalisateur.');
  }

  join(): RelayResult<{ id: string }> {
    if (!this.token) return fail(409, 'Aucune session de réception ouverte : demander au réalisateur de lancer « Connecter un appareil ».');
    if (this.receivers.size >= this.options.maxReceivers) return fail(429, 'Trop d’appareils connectés à cette session.');
    const id = this.options.randomId();
    if (!idPattern.test(id) || this.receivers.has(id)) return fail(500, 'Identifiant de récepteur invalide.');
    this.receivers.set(id, endpoint());
    this.toDirector({ from: id, message: { type: 'joined' } });
    return ok({ id });
  }

  attachReceiver(id: string, sink: Sink): RelayResult {
    const receiver = this.receivers.get(id);
    if (!receiver) return fail(404, 'Récepteur inconnu ou session terminée.');
    receiver.sink?.end();
    receiver.sink = sink;
    for (const message of receiver.queue.splice(0)) sink.send(message);
    return ok(undefined);
  }

  /** The receiver page closed its stream: forget it and tell the director. */
  detachReceiver(id: string, sink: Sink): void {
    const receiver = this.receivers.get(id);
    if (!receiver || receiver.sink !== sink) return;
    this.receivers.delete(id);
    this.toDirector({ from: id, message: { type: 'gone' } });
  }

  fromReceiver(id: string, message: unknown): RelayResult {
    const receiver = this.receivers.get(id);
    if (!receiver) return fail(404, 'Récepteur inconnu ou session terminée.');
    const type = typeof message === 'object' && message !== null ? (message as { type?: unknown }).type : undefined;
    if (typeof type !== 'string' || !receiverTypes.includes(type)) return fail(400, 'Message de récepteur refusé.');
    if (!this.withinRate(receiver)) return fail(429, 'Trop de messages : patienter avant de réessayer.');
    this.toDirector({ from: id, message });
    if (type === 'leave') { this.receivers.delete(id); receiver.sink?.end(); }
    return ok(undefined);
  }

  fromDirector(token: string, to: string, message: unknown): RelayResult {
    if (!this.isDirector(token)) return fail(403, 'Session de réception inconnue.');
    const receiver = this.receivers.get(to);
    if (!receiver) return fail(404, 'Récepteur inconnu ou déconnecté.');
    const type = typeof message === 'object' && message !== null ? (message as { type?: unknown }).type : undefined;
    if (typeof type !== 'string') return fail(400, 'Message du réalisateur invalide.');
    this.deliver(receiver, message);
    if (terminalTypes.includes(type)) { this.receivers.delete(to); receiver.sink?.end(); }
    return ok(undefined);
  }

  /** Stops everything (service shutdown). */
  dispose(): void { this.closeAll('Service de réception arrêté.'); }

  private closeAll(reason: string): void {
    for (const receiver of this.receivers.values()) { this.deliver(receiver, { type: 'closed', reason }); receiver.sink?.end(); }
    this.receivers.clear();
    this.director.sink?.end();
    this.director = endpoint();
    this.token = null;
  }

  private isDirector(token: string): boolean {
    return this.token !== null && typeof token === 'string' && token.length === this.token.length && token === this.token;
  }

  private toDirector(data: unknown): void { this.deliver(this.director, data); }

  private deliver(target: Endpoint, data: unknown): void {
    if (target.sink) { target.sink.send(data); return; }
    // Bounded queue until the stream is attached; the oldest entries are dropped first.
    target.queue.push(data);
    if (target.queue.length > this.options.maxQueued) target.queue.shift();
  }

  private withinRate(receiver: Endpoint): boolean {
    const now = this.options.now();
    while (receiver.sent.length && now - receiver.sent[0] > 60_000) receiver.sent.shift();
    if (receiver.sent.length >= this.options.maxMessagesPerMinute) return false;
    receiver.sent.push(now);
    return true;
  }
}
