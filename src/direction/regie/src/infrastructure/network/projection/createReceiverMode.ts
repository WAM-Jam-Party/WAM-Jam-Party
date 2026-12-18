import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { ReceiverDestination } from '../../../application/commands/receiverDestination';
import type { ProjectionClock } from '../../../application/ports/projection';
import type { GeneralView } from '../../babylon/rendering/createGeneralView';
import { createPeerSender } from './createPeerSender';
import type { PeerSenderFactory } from './createPeerSender';
import { createSignalingClient } from './createSignalingClient';

/** Default address of `npm run receiver`, reached from the régie on the loopback interface. */
export const defaultReceiverService = 'http://127.0.0.1:8787';

/** Uniform integer in [0, size) by rejection sampling over a cryptographic source. */
export function cryptoRandomIndex(random: Pick<Crypto, 'getRandomValues'>): (size: number) => number {
  return (size) => {
    if (!Number.isInteger(size) || size < 1 || size > 256) throw new Error('Taille aléatoire invalide.');
    const limit = 256 - (256 % size), byte = new Uint8Array(1);
    do random.getRandomValues(byte); while (byte[0] >= limit);
    return byte[0] % size;
  };
}

/** Browser constructors used by the receiver mode, read from the régie window (absent in some browsers). */
type ReceiverGlobals = Window & { RTCPeerConnection?: typeof RTCPeerConnection; EventSource?: typeof EventSource; HTMLCanvasElement?: { prototype: { captureStream?: unknown } } };

/** True when this browser can capture a canvas and send it with WebRTC (the service is checked on demand). */
export function supportsReceiverMode(host: Window): boolean {
  const globals = host as ReceiverGlobals;
  return typeof globals.RTCPeerConnection === 'function' && typeof globals.HTMLCanvasElement?.prototype.captureStream === 'function'
    && typeof globals.EventSource === 'function' && !!host.crypto?.getRandomValues;
}

export interface ReceiverMode { readonly destination: ReceiverDestination<BaseTexture>; readonly peers: PeerSenderFactory }

/**
 * Receiver mode assembly: signalling client of the local service, sender peer fed by the clean general
 * image, and the destination owning pairing and session. Nothing contacts the service before PROJETER.
 */
export function createReceiverMode(host: Window, view: Pick<GeneralView, 'readFrames'>, clock: ProjectionClock, service = defaultReceiverService): ReceiverMode | null {
  if (!supportsReceiverMode(host)) return null;
  const { RTCPeerConnection: Connection, EventSource: Source } = host as ReceiverGlobals as Required<Pick<ReceiverGlobals, 'RTCPeerConnection' | 'EventSource'>>;
  const peers = createPeerSender(host.document, view, (configuration) => new Connection(configuration));
  const signaling = createSignalingClient(service, { fetch: host.fetch.bind(host), createEventSource: (url) => new Source(url) });
  const destination = new ReceiverDestination<BaseTexture>({ signaling, peers, clock, randomIndex: cryptoRandomIndex(host.crypto) });
  return { destination, peers };
}
