import { randomBytes } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Relay } from './relay.ts';
import type { RelayResult, Sink } from './relay.ts';

/**
 * Local receiver service (section 5.5.4), started explicitly for the receiver mode only. It serves the
 * receiver page and relays signalling; it has no access to the régie, adds no STUN/TURN server, no
 * remote host and no telemetry. Director endpoints accept loopback connections only.
 */
export interface ReceiverServiceOptions {
  /** Built receiver page (`vite build --config vite.receiver.config.ts`). */
  readonly staticDir: string;
  /** Receiver base addresses announced to the director (one per local network interface). */
  readonly addresses: () => readonly string[];
  readonly relay?: Relay;
  readonly maxBodyBytes?: number;
  readonly keepAliveMs?: number;
}
export interface ReceiverService {
  readonly relay: Relay;
  handle(request: IncomingMessage, response: ServerResponse): void;
  dispose(): void;
}

const contentTypes: Readonly<Record<string, string>> = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
});
const pageSecurity = Object.freeze({
  'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob: mediastream:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
});
/** The director page is served by the local Vite server on a loopback origin. */
const directorOrigin = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;

export const randomId = () => randomBytes(18).toString('base64url');

export function isLoopback(address: string | undefined): boolean {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

export function createReceiverService(options: ReceiverServiceOptions): ReceiverService {
  const relay = options.relay ?? new Relay({ maxReceivers: 4, maxQueued: 64, maxMessagesPerMinute: 240, randomId, now: () => Date.now() });
  const maxBody = options.maxBodyBytes ?? 64 * 1024;
  const keepAliveMs = options.keepAliveMs ?? 15_000;
  const staticRoot = resolve(options.staticDir);
  const streams = new Set<ServerResponse>();

  const json = (response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    response.end(JSON.stringify(body));
  };
  const reply = (response: ServerResponse, result: RelayResult<unknown>, headers: Record<string, string> = {}) => {
    if (result.ok) json(response, 200, result.value ?? {}, headers);
    else json(response, result.status, { error: result.reason }, headers);
  };

  async function body(request: IncomingMessage): Promise<Record<string, unknown> | null> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      size += (chunk as Buffer).length;
      if (size > maxBody) return null;
      chunks.push(chunk as Buffer);
    }
    try {
      const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
    } catch { return null; }
  }

  /** Server-sent events: one JSON message per event, comment keep-alives, cleaned up once. */
  function stream(request: IncomingMessage, response: ServerResponse, headers: Record<string, string>, attach: (sink: Sink) => RelayResult, detach: (sink: Sink) => void) {
    let ended = false;
    const sink: Sink = {
      send(data) { if (!ended) response.write(`data: ${JSON.stringify(data)}\n\n`); },
      end() { if (ended) return; ended = true; cleanup(); response.end(); },
    };
    const keepAlive = setInterval(() => { if (!ended) response.write(': maintien\n\n'); }, keepAliveMs);
    const cleanup = () => { clearInterval(keepAlive); streams.delete(response); };
    response.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Content-Type-Options': 'nosniff', ...headers });
    response.write(': ouvert\n\n');
    streams.add(response);
    const attached = attach(sink);
    if (!attached.ok) { sink.send({ type: 'closed', reason: attached.reason }); sink.end(); return; }
    request.on('close', () => { if (ended) return; ended = true; cleanup(); detach(sink); });
  }

  async function serveStatic(pathname: string, response: ServerResponse) {
    const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
    const file = normalize(join(staticRoot, relative));
    if (!file.startsWith(staticRoot + sep) || relative.includes('\0')) { json(response, 404, { error: 'Introuvable.' }); return; }
    try {
      if (!(await stat(file)).isFile()) throw new Error('not a file');
      const content = await readFile(file);
      response.writeHead(200, { 'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ...pageSecurity });
      response.end(content);
    } catch {
      if (pathname === '/') {
        response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', ...pageSecurity });
        response.end('Page réceptrice non construite : lancer « npm run receiver » sur l’ordinateur du réalisateur.');
      } else json(response, 404, { error: 'Introuvable.' });
    }
  }

  async function route(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? '/', 'http://receiver.local');
    const path = url.pathname;
    const origin = request.headers.origin;
    const isDirectorRoute = path.startsWith('/api/director/') || path === '/api/health';

    if (isDirectorRoute) {
      // Director endpoints: loopback socket and loopback origin only (the Vite page of the régie).
      if (!isLoopback(request.socket.remoteAddress) || (origin !== undefined && !directorOrigin.test(origin))) { json(response, 403, { error: 'Réservé à la régie locale.' }); return; }
      const cors: Record<string, string> = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
      if (request.method === 'OPTIONS') {
        response.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600',
          ...(request.headers['access-control-request-private-network'] ? { 'Access-Control-Allow-Private-Network': 'true' } : {}) });
        response.end();
        return;
      }
      const token = url.searchParams.get('token') ?? '';
      if (path === '/api/health' && request.method === 'GET') { json(response, 200, { ok: true, session: relay.sessionOpen }, cors); return; }
      if (path === '/api/director/session' && request.method === 'POST') {
        const opened = relay.openSession();
        if (!opened.ok) { reply(response, opened, cors); return; }
        json(response, 200, { token: opened.value.token, addresses: options.addresses() }, cors);
        return;
      }
      if (path === '/api/director/session' && request.method === 'DELETE') { reply(response, relay.closeSession(token), cors); return; }
      if (path === '/api/director/events' && request.method === 'GET') {
        stream(request, response, cors, (sink) => relay.attachDirector(token, sink), (sink) => relay.detachDirector(token, sink));
        return;
      }
      if (path === '/api/director/send' && request.method === 'POST') {
        const data = await body(request);
        if (!data || typeof data.token !== 'string' || typeof data.to !== 'string') { json(response, 400, { error: 'Requête invalide.' }, cors); return; }
        reply(response, relay.fromDirector(data.token, data.to, data.message), cors);
        return;
      }
      json(response, 404, { error: 'Introuvable.' }, cors);
      return;
    }

    if (path.startsWith('/api/receiver/')) {
      // Same-origin receiver page only; no CORS headers are ever granted here.
      const id = url.searchParams.get('id') ?? '';
      if (path === '/api/receiver/join' && request.method === 'POST') { reply(response, relay.join()); return; }
      if (path === '/api/receiver/events' && request.method === 'GET') {
        stream(request, response, {}, (sink) => relay.attachReceiver(id, sink), (sink) => relay.detachReceiver(id, sink));
        return;
      }
      if (path === '/api/receiver/send' && request.method === 'POST') {
        const data = await body(request);
        if (!data || typeof data.id !== 'string') { json(response, 400, { error: 'Requête invalide.' }); return; }
        reply(response, relay.fromReceiver(data.id, data.message));
        return;
      }
      json(response, 404, { error: 'Introuvable.' });
      return;
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') { json(response, 405, { error: 'Méthode refusée.' }); return; }
    await serveStatic(path, response);
  }

  return {
    relay,
    handle(request, response) {
      route(request, response).catch(() => { if (!response.headersSent) json(response, 500, { error: 'Erreur du service de réception.' }); else response.end(); });
    },
    dispose() {
      relay.dispose();
      for (const response of [...streams]) response.end();
      streams.clear();
    },
  };
}
