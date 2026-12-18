import type { SignalingPort, SignalingSession } from '../../../application/ports/receiver';
import { parseReceiverMessage } from '../../../domain/projection/receiverProtocol';
import type { ReceiverMessage } from '../../../domain/projection/receiverProtocol';

type EventSourceLike = Pick<EventSource, 'close' | 'addEventListener' | 'removeEventListener'>;
export interface SignalingEnvironment {
  readonly fetch: typeof fetch;
  readonly createEventSource: (url: string) => EventSourceLike;
}

/**
 * Director side of the local receiver service (`npm run receiver`). The service is reached on the
 * loopback address only; it relays messages and never receives the régie canvas or any command.
 * Sends are serialised so that a description always precedes its candidates on the relay.
 */
export function createSignalingClient(base: string, environment: SignalingEnvironment = { fetch: globalThis.fetch.bind(globalThis), createEventSource: (url) => new EventSource(url) }): SignalingPort {
  const root = base.replace(/\/+$/, '');
  return {
    async open(signal) {
      const response = await environment.fetch(`${root}/api/director/session`, { method: 'POST', signal, cache: 'no-store' });
      const body = await response.json().catch(() => null) as { token?: unknown; addresses?: unknown; error?: unknown } | null;
      if (!response.ok || !body || typeof body.token !== 'string' || !Array.isArray(body.addresses)) {
        throw new Error(typeof body?.error === 'string' ? body.error : `réponse ${response.status}`);
      }
      const token = body.token;
      const addresses = Object.freeze(body.addresses.filter((entry): entry is string => typeof entry === 'string'));
      const source = environment.createEventSource(`${root}/api/director/events?token=${encodeURIComponent(token)}`);
      const messages = new Set<(from: string, message: ReceiverMessage) => void>();
      const lostListeners = new Set<(reason: string) => void>();
      let closed = false, opened = false, queue = Promise.resolve();

      const close = () => {
        if (closed) return;
        closed = true;
        source.removeEventListener('message', onMessage); source.removeEventListener('error', onError);
        source.close();
        void environment.fetch(`${root}/api/director/session?token=${encodeURIComponent(token)}`, { method: 'DELETE', keepalive: true }).catch(() => undefined);
      };
      const lose = (reason: string) => {
        if (closed) return;
        close();
        for (const listener of [...lostListeners]) listener(reason);
      };
      function onMessage(event: Event) {
        let data: unknown;
        try { data = JSON.parse((event as MessageEvent<string>).data); } catch { return; }
        const record = data as { from?: unknown; message?: unknown; type?: unknown; reason?: unknown };
        if (record.type === 'closed') { lose(typeof record.reason === 'string' ? record.reason : 'Session de réception fermée.'); return; }
        const message = parseReceiverMessage(record.message);
        if (typeof record.from !== 'string' || !message) return;
        for (const listener of [...messages]) listener(record.from, message);
      }
      // EventSource would reconnect by itself; the relay ends the session when the stream closes,
      // so any error is reported as a loss instead of a silent reconnection.
      function onError() { lose('Service local de réception injoignable.'); }

      await new Promise<void>((resolve, reject) => {
        const ready = () => { opened = true; cleanup(); resolve(); };
        const failed = () => { cleanup(); close(); reject(new Error('flux de signalisation indisponible')); };
        const aborted = () => { cleanup(); close(); reject(new Error('Projection annulée.')); };
        const cleanup = () => { source.removeEventListener('open', ready); source.removeEventListener('error', failed); signal.removeEventListener('abort', aborted); };
        source.addEventListener('open', ready); source.addEventListener('error', failed);
        signal.addEventListener('abort', aborted, { once: true });
      });
      if (!opened) throw new Error('flux de signalisation indisponible');
      source.addEventListener('message', onMessage);
      source.addEventListener('error', onError);

      const session: SignalingSession = {
        addresses,
        send(to, message) {
          if (closed) return Promise.reject(new Error('Session de réception fermée.'));
          const sending = queue.then(async () => {
            const result = await environment.fetch(`${root}/api/director/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, to, message }) });
            if (!result.ok) throw new Error(`envoi refusé (${result.status})`);
          });
          queue = sending.catch(() => undefined);
          return sending;
        },
        subscribe(listener) { messages.add(listener); return () => { messages.delete(listener); }; },
        onLost(listener) { lostListeners.add(listener); return () => { lostListeners.delete(listener); }; },
        close,
      };
      return session;
    },
  };
}
