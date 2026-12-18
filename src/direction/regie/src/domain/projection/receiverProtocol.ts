/**
 * Messages exchanged through the local signalling relay between the director page and one receiver
 * page. The relay only forwards them; both ends validate what they receive. A receiver never gets a
 * framing or régie command: its vocabulary is limited to pairing, WebRTC negotiation and its own state.
 */
export const maxSdpLength = 32_000;
export const maxCandidateLength = 2_000;
export const maxReasonLength = 300;

export interface IceCandidate { readonly candidate: string; readonly sdpMid: string | null; readonly sdpMLineIndex: number | null }

/** Receiver → director. `joined` and `gone` are added by the relay itself, never sent by a page. */
export type ReceiverMessage =
  | { readonly type: 'joined' }
  | { readonly type: 'gone' }
  | { readonly type: 'code'; readonly code: string }
  | { readonly type: 'answer'; readonly sdp: string }
  | { readonly type: 'ice'; readonly candidate: IceCandidate }
  /** The receiver page has presented its first video frame (or again after a reconnection). */
  | { readonly type: 'presented' }
  /** Explicit « Reconnecter » by the authorised receiver after a network interruption. */
  | { readonly type: 'reconnect' }
  | { readonly type: 'leave' };

export type PairingRefusal = 'invalid' | 'expired' | 'locked' | 'closed' | 'rejected';

/** Director → receiver. */
export type DirectorMessage =
  | { readonly type: 'pairing'; readonly status: 'awaiting-approval' }
  | { readonly type: 'pairing'; readonly status: PairingRefusal; readonly reason: string }
  | { readonly type: 'approved' }
  | { readonly type: 'offer'; readonly sdp: string }
  | { readonly type: 'ice'; readonly candidate: IceCandidate }
  | { readonly type: 'revoked'; readonly reason: string }
  | { readonly type: 'closed'; readonly reason: string }
  /** The general image is paused on the régie side (GPU loss, hidden tab, profile change), T24. */
  | { readonly type: 'paused'; readonly reason: string }
  | { readonly type: 'resumed' };

/** Message types a receiver page may send; the relay rejects any other. */
export const receiverSentTypes = Object.freeze(['code', 'answer', 'ice', 'presented', 'reconnect', 'leave'] as const);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const boundedString = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max;

function parseCandidate(value: unknown): IceCandidate | null {
  if (!isRecord(value) || typeof value.candidate !== 'string' || value.candidate.length > maxCandidateLength) return null;
  const sdpMid = value.sdpMid === null || value.sdpMid === undefined ? null : typeof value.sdpMid === 'string' && value.sdpMid.length <= 64 ? value.sdpMid : undefined;
  const index = value.sdpMLineIndex === null || value.sdpMLineIndex === undefined ? null
    : Number.isInteger(value.sdpMLineIndex) && (value.sdpMLineIndex as number) >= 0 && (value.sdpMLineIndex as number) < 16 ? value.sdpMLineIndex as number : undefined;
  if (sdpMid === undefined || index === undefined) return null;
  return Object.freeze({ candidate: value.candidate, sdpMid, sdpMLineIndex: index });
}

/** Validates a message received from a receiver (through the relay); null when malformed. */
export function parseReceiverMessage(value: unknown): ReceiverMessage | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'joined': case 'gone': case 'presented': case 'reconnect': case 'leave':
      return Object.freeze({ type: value.type });
    case 'code':
      return typeof value.code === 'string' && value.code.length <= 32 ? Object.freeze({ type: 'code', code: value.code }) : null;
    case 'answer':
      return boundedString(value.sdp, maxSdpLength) ? Object.freeze({ type: 'answer', sdp: value.sdp }) : null;
    case 'ice': {
      const candidate = parseCandidate(value.candidate);
      return candidate ? Object.freeze({ type: 'ice', candidate }) : null;
    }
    default:
      return null;
  }
}

const refusals: readonly string[] = ['invalid', 'expired', 'locked', 'closed', 'rejected'];

/** Validates a message received from the director; null when malformed. */
export function parseDirectorMessage(value: unknown): DirectorMessage | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'pairing':
      if (value.status === 'awaiting-approval') return Object.freeze({ type: 'pairing', status: 'awaiting-approval' });
      return refusals.includes(value.status as string) && boundedString(value.reason, maxReasonLength)
        ? Object.freeze({ type: 'pairing', status: value.status as PairingRefusal, reason: value.reason }) : null;
    case 'approved': case 'resumed':
      return Object.freeze({ type: value.type });
    case 'offer':
      return boundedString(value.sdp, maxSdpLength) ? Object.freeze({ type: 'offer', sdp: value.sdp }) : null;
    case 'ice': {
      const candidate = parseCandidate(value.candidate);
      return candidate ? Object.freeze({ type: 'ice', candidate }) : null;
    }
    case 'revoked': case 'closed': case 'paused':
      return boundedString(value.reason, maxReasonLength) ? Object.freeze({ type: value.type, reason: value.reason }) : null;
    default:
      return null;
  }
}

/**
 * Receiver address shown as text and in the QR code. The code travels in the fragment, which browsers
 * never send to the server; the receiver still has to confirm, then the director to approve.
 */
export function receiverAddress(base: string, code?: string): string {
  let url: URL;
  try { url = new URL(base); } catch { throw new Error('Adresse du service de réception invalide.'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Adresse du service de réception invalide.');
  if (code !== undefined && !/^\d{6,12}$/.test(code)) throw new Error('Code d’appairage invalide.');
  url.pathname = '/'; url.search = ''; url.hash = code ? `code=${code}` : '';
  return url.toString();
}

/** Reads a code from the fragment of the receiver page (`#code=123456`); null when absent or malformed. */
export function codeFromFragment(hash: string): string | null {
  const match = /^#?code=(\d{6,12})$/.exec(hash);
  return match ? match[1] : null;
}
