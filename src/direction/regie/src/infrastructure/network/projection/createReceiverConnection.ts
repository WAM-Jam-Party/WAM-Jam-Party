import { parseDirectorMessage } from '../../../domain/projection/receiverProtocol';
import type { DirectorMessage, IceCandidate, ReceiverMessage } from '../../../domain/projection/receiverProtocol';

export type ReceiverConnectionEvent =
  | { readonly type: 'message'; readonly message: DirectorMessage }
  | { readonly type: 'stream'; readonly stream: MediaStream }
  | { readonly type: 'network'; readonly state: RTCPeerConnectionState }
  /** The relay stream ended: the régie or the service is gone. */
  | { readonly type: 'lost'; readonly reason: string };

export interface ReceiverConnection {
  join(): Promise<void>;
  sendCode(code: string): Promise<void>;
  send(message: Exclude<ReceiverMessage, { type: 'joined' | 'gone' }>): Promise<void>;
  subscribe(listener: (event: ReceiverConnectionEvent) => void): () => void;
  close(): void;
}
export interface ReceiverConnectionEnvironment {
  readonly fetch: typeof fetch;
  readonly createEventSource: (url: string) => Pick<EventSource, 'close' | 'addEventListener'>;
  readonly createConnection: (configuration: RTCConfiguration) => RTCPeerConnection;
}

/**
 * Receiver side: joins the session on the same-origin local service, then answers the director's
 * offer. It only receives video (no webcam, microphone or screen capture) and sends no command other
 * than its code, its answer/candidates, « presented », « reconnect » and « leave ».
 */
export function createReceiverConnection(environment: ReceiverConnectionEnvironment, base = ''): ReceiverConnection {
  const listeners = new Set<(event: ReceiverConnectionEvent) => void>();
  const emit = (event: ReceiverConnectionEvent) => { for (const listener of [...listeners]) listener(event); };
  let id: string | null = null, source: Pick<EventSource, 'close' | 'addEventListener'> | null = null;
  let connection: RTCPeerConnection | null = null, closed = false, queue = Promise.resolve();
  const pending: IceCandidate[] = [];

  const post = (message: unknown) => {
    const sending = queue.then(async () => {
      if (!id || closed) throw new Error('Récepteur non connecté.');
      const response = await environment.fetch(`${base}/api/receiver/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, message }) });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: unknown } | null;
        throw new Error(typeof body?.error === 'string' ? body.error : `Envoi refusé (${response.status}).`);
      }
    });
    queue = sending.catch(() => undefined);
    return sending;
  };

  const peer = () => {
    if (connection) return connection;
    const created = environment.createConnection({ iceServers: [] });
    created.addEventListener('track', (event) => { const stream = event.streams[0] ?? new MediaStream([event.track]); emit({ type: 'stream', stream }); });
    created.addEventListener('icecandidate', (event) => {
      if (event.candidate?.candidate) void post({ type: 'ice', candidate: { candidate: event.candidate.candidate, sdpMid: event.candidate.sdpMid, sdpMLineIndex: event.candidate.sdpMLineIndex } }).catch(() => undefined);
    });
    created.addEventListener('connectionstatechange', () => emit({ type: 'network', state: created.connectionState }));
    connection = created;
    return created;
  };

  const onOffer = async (sdp: string) => {
    const current = peer();
    await current.setRemoteDescription({ type: 'offer', sdp });
    for (const candidate of pending.splice(0)) await current.addIceCandidate(candidate).catch(() => undefined);
    const answer = await current.createAnswer();
    await current.setLocalDescription(answer);
    await post({ type: 'answer', sdp: current.localDescription?.sdp ?? answer.sdp });
  };

  const onMessage = (event: Event) => {
    let data: unknown;
    try { data = JSON.parse((event as MessageEvent<string>).data); } catch { return; }
    const message = parseDirectorMessage(data);
    if (!message) return;
    if (message.type === 'offer') { void onOffer(message.sdp).catch(() => emit({ type: 'network', state: 'failed' })); return; }
    if (message.type === 'ice') {
      if (connection?.remoteDescription) void connection.addIceCandidate(message.candidate).catch(() => undefined);
      else pending.push(message.candidate);
      return;
    }
    // A revoked or closed receiver is already forgotten by the relay: close first, so that nothing
    // (not even « leave ») is sent afterwards.
    if (message.type === 'revoked' || message.type === 'closed') close();
    emit({ type: 'message', message });
  };

  function close() {
    if (closed) return;
    closed = true;
    source?.close(); source = null;
    connection?.close(); connection = null;
    pending.length = 0;
  }

  return {
    async join() {
      const response = await environment.fetch(`${base}/api/receiver/join`, { method: 'POST' });
      const body = await response.json().catch(() => null) as { id?: unknown; error?: unknown } | null;
      if (!response.ok || typeof body?.id !== 'string') throw new Error(typeof body?.error === 'string' ? body.error : 'Service de réception indisponible.');
      id = body.id;
      const stream = environment.createEventSource(`${base}/api/receiver/events?id=${encodeURIComponent(id)}`);
      source = stream;
      stream.addEventListener('message', onMessage);
      // No automatic resubscription: the relay forgets a receiver whose stream closed.
      stream.addEventListener('error', () => { if (closed) return; close(); emit({ type: 'lost', reason: 'Liaison avec la régie perdue : demander un nouveau code au réalisateur.' }); });
    },
    sendCode: (code) => post({ type: 'code', code }),
    send: (message) => post(message),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    close() {
      if (closed) return;
      // Best effort: tell the director before leaving.
      if (id) void environment.fetch(`${base}/api/receiver/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, message: { type: 'leave' } }), keepalive: true }).catch(() => undefined);
      close();
    },
  };
}
