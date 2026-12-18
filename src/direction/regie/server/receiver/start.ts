import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createReceiverService } from './createReceiverServer.ts';

/**
 * `npm run receiver`: starts the local receiver service explicitly, for the receiver mode only.
 * Options (arguments or environment): --host / RECEIVER_HOST (default 0.0.0.0, every local interface),
 * --port / RECEIVER_PORT (default 8787), RECEIVER_TLS_CERT and RECEIVER_TLS_KEY (optional HTTPS with
 * a certificate provided by the user). Nothing is published outside the local network by this process.
 */
function option(name: string, environment: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index !== -1 && process.argv[index + 1] ? process.argv[index + 1] : process.env[environment] ?? fallback;
}

const host = option('host', 'RECEIVER_HOST', '0.0.0.0');
const port = Number(option('port', 'RECEIVER_PORT', '8787'));
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Port du service de réception invalide (1024…65535).');
const certificate = process.env.RECEIVER_TLS_CERT, key = process.env.RECEIVER_TLS_KEY;
const secure = !!certificate && !!key;
const scheme = secure ? 'https' : 'http';
const staticDir = fileURLToPath(new URL('../../dist-receiver/', import.meta.url));

/** Receiver addresses: the bound host, or every non-internal IPv4 interface when bound to all. */
function addresses(): readonly string[] {
  if (host !== '0.0.0.0') return [`${scheme}://${host}:${port}/`];
  const found = Object.values(networkInterfaces()).flat()
    .filter((entry) => !!entry && entry.family === 'IPv4' && !entry.internal)
    .map((entry) => `${scheme}://${entry!.address}:${port}/`);
  return found.length ? found : [`${scheme}://127.0.0.1:${port}/`];
}

const service = createReceiverService({ staticDir, addresses });
const server = secure
  ? createSecureServer({ cert: readFileSync(certificate!), key: readFileSync(key!) }, service.handle)
  : createServer(service.handle);

server.listen(port, host, () => {
  console.log(`Service de réception local démarré (${scheme}).`);
  for (const address of addresses()) console.log(`  Récepteur : ${address}`);
  console.log('La régie se connecte via http://127.0.0.1:' + port + '. Arrêt : Ctrl+C.');
  if (host === '0.0.0.0') console.log('Le pare-feu peut demander d’autoriser Node.js sur le réseau privé : accepter pour ce réseau uniquement.');
});
server.on('error', (error: NodeJS.ErrnoException) => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} déjà utilisé : choisir --port.` : `Service de réception arrêté : ${error.message}`);
  process.exitCode = 1;
});
const stop = () => { service.dispose(); server.close(() => process.exit(0)); server.closeAllConnections?.(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
