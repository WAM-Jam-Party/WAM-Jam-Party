/**
 * Single-receiver authorisation policy (section 5.5.4). Pure: randomness and time are injected.
 * No video may be sent before the director approves; replacing the receiver revokes the previous one.
 * Error messages never contain the code, so they can be logged.
 */
export interface PairingPolicy {
  readonly codeLength: number;
  readonly ttlMs: number;
  readonly maxAttempts: number;
}
export const pairingPolicy: PairingPolicy = Object.freeze({ codeLength: 6, ttlMs: 120_000, maxAttempts: 5 });

export interface ReceiverPairing {
  readonly code: string | null;
  readonly expiresAtMs: number;
  readonly attempts: number;
  /** Receiver that entered a valid code and waits for the director's approval. */
  readonly candidate: string | null;
  readonly authorized: string | null;
  readonly revoked: readonly string[];
}
export type PairingResult =
  | { readonly status: 'awaiting-approval'; readonly pairing: ReceiverPairing }
  | { readonly status: 'invalid' | 'expired' | 'locked' | 'closed'; readonly pairing: ReceiverPairing; readonly reason: string };

const alphabet = '0123456789';

export function validatePairingPolicy(policy: PairingPolicy): void {
  if (!Number.isInteger(policy.codeLength) || policy.codeLength < 6 || policy.codeLength > 12 ||
      !Number.isFinite(policy.ttlMs) || policy.ttlMs <= 0 || policy.ttlMs > 600_000 ||
      !Number.isInteger(policy.maxAttempts) || policy.maxAttempts < 1 || policy.maxAttempts > 20) {
    throw new Error('Politique d’appairage invalide.');
  }
}

function assertNow(nowMs: number): void {
  if (!Number.isFinite(nowMs)) throw new Error('Horloge d’appairage invalide.');
}
function assertReceiver(id: string): void {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) throw new Error('Identifiant de récepteur invalide.');
}
const freeze = (pairing: ReceiverPairing): ReceiverPairing => Object.freeze({ ...pairing, revoked: Object.freeze([...pairing.revoked]) });

/** randomIndex(n) must return a uniform integer in [0, n) from a cryptographic source in the adapter. */
export function openPairing(randomIndex: (size: number) => number, nowMs: number, previous: ReceiverPairing | null = null, policy: PairingPolicy = pairingPolicy): ReceiverPairing {
  validatePairingPolicy(policy); assertNow(nowMs);
  let code = '';
  for (let i = 0; i < policy.codeLength; i++) {
    const index = randomIndex(alphabet.length);
    if (!Number.isInteger(index) || index < 0 || index >= alphabet.length) throw new Error('Source aléatoire d’appairage invalide.');
    code += alphabet[index];
  }
  // A new code keeps the authorised receiver until a replacement is approved.
  return freeze({ code, expiresAtMs: nowMs + policy.ttlMs, attempts: 0, candidate: null, authorized: previous?.authorized ?? null, revoked: previous?.revoked ?? [] });
}

function sameCode(expected: string, received: string): boolean {
  let difference = expected.length ^ received.length;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ (received.charCodeAt(i) || 0);
  return difference === 0;
}

export function submitCode(pairing: ReceiverPairing, receiver: string, code: string, nowMs: number, policy: PairingPolicy = pairingPolicy): PairingResult {
  assertReceiver(receiver); assertNow(nowMs);
  if (pairing.code === null) return Object.freeze({ status: 'closed', pairing, reason: 'Aucun appairage ouvert.' });
  if (nowMs >= pairing.expiresAtMs) return Object.freeze({ status: 'expired', pairing: freeze({ ...pairing, code: null, candidate: null }), reason: 'Code expiré : en demander un nouveau au réalisateur.' });
  if (pairing.attempts >= policy.maxAttempts) return Object.freeze({ status: 'locked', pairing: freeze({ ...pairing, code: null, candidate: null }), reason: 'Trop d’essais : appairage fermé.' });
  if (pairing.revoked.includes(receiver)) return Object.freeze({ status: 'invalid', pairing: freeze({ ...pairing, attempts: pairing.attempts + 1 }), reason: 'Récepteur révoqué.' });
  if (typeof code !== 'string' || !sameCode(pairing.code, code.trim())) {
    const attempts = pairing.attempts + 1;
    const next = freeze({ ...pairing, attempts, ...(attempts >= policy.maxAttempts ? { code: null, candidate: null } : {}) });
    return Object.freeze({ status: attempts >= policy.maxAttempts ? 'locked' : 'invalid', pairing: next, reason: attempts >= policy.maxAttempts ? 'Trop d’essais : appairage fermé.' : 'Code incorrect.' });
  }
  return Object.freeze({ status: 'awaiting-approval', pairing: freeze({ ...pairing, candidate: receiver }) });
}

/** Director's approval. Single use: the code is invalidated; a replaced receiver is revoked. */
export function approveReceiver(pairing: ReceiverPairing, receiver: string, nowMs: number): { readonly pairing: ReceiverPairing; readonly revoked: string | null } {
  assertReceiver(receiver); assertNow(nowMs);
  if (pairing.code === null || pairing.candidate !== receiver) throw new Error('Aucun récepteur en attente avec cet identifiant.');
  if (nowMs >= pairing.expiresAtMs) throw new Error('Code expiré : relancer l’appairage.');
  const revoked = pairing.authorized && pairing.authorized !== receiver ? pairing.authorized : null;
  return Object.freeze({ pairing: freeze({ code: null, expiresAtMs: pairing.expiresAtMs, attempts: 0, candidate: null, authorized: receiver, revoked: revoked ? [...pairing.revoked, revoked] : pairing.revoked }), revoked });
}

/** Expiry reached: the code and a waiting candidate are dropped; an authorised receiver is kept. */
export function expirePairing(pairing: ReceiverPairing, nowMs: number): ReceiverPairing {
  assertNow(nowMs);
  if (pairing.code === null || nowMs < pairing.expiresAtMs) return pairing;
  return freeze({ ...pairing, code: null, candidate: null, attempts: 0 });
}

export function rejectCandidate(pairing: ReceiverPairing): ReceiverPairing {
  return freeze({ ...pairing, candidate: null });
}

/** Stop or explicit revocation: invalidates the code, the candidate and the authorised receiver. */
export function closePairing(pairing: ReceiverPairing): ReceiverPairing {
  return freeze({ code: null, expiresAtMs: pairing.expiresAtMs, attempts: 0, candidate: null, authorized: null, revoked: pairing.authorized ? [...pairing.revoked, pairing.authorized] : pairing.revoked });
}

export function maySendVideo(pairing: ReceiverPairing, receiver: string): boolean {
  return pairing.authorized !== null && pairing.authorized === receiver && !pairing.revoked.includes(receiver);
}
