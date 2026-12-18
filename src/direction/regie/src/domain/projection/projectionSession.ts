/**
 * Projection session state, separate from routing and from the C1…C9 preview. Pure and serialisable:
 * adapters report results tagged with the revision they were started for; a stale result is ignored.
 */
export type ProjectionDestinationKind = 'external-screen' | 'local-window' | 'receiver';
export const projectionDestinationKinds: readonly ProjectionDestinationKind[] = Object.freeze(['external-screen', 'local-window', 'receiver']);

export type ProjectionPhase =
  | 'inactive'          // no consumer of the general image
  | 'local'             // dedicated preview only, nothing sent to the public
  | 'preparing'         // first valid general image and destination being prepared
  | 'awaiting-pairing'  // receiver mode: code shown, waiting for a receiver approved by the director
  | 'connecting'        // destination opened, waiting for its first presented image
  | 'projecting'        // first image presented by the destination
  | 'interrupted'       // destination still owned but not showing live images (network, GPU, display removed)
  | 'error';            // last request failed; the concert routes are untouched

export interface ProjectionSession {
  readonly phase: ProjectionPhase;
  readonly revision: number;
  readonly preview: boolean;
  /** Destination being requested or active. */
  readonly destination: ProjectionDestinationKind | null;
  /** Destination still presented while a replacement is prepared. */
  readonly previous: ProjectionDestinationKind | null;
  readonly reason: string | null;
}

export type ProjectionEvent =
  | { readonly type: 'open-preview' }
  | { readonly type: 'close-preview' }
  | { readonly type: 'request'; readonly destination: ProjectionDestinationKind }
  | { readonly type: 'stop'; readonly reason?: string }
  /** The destination kept during a replacement stopped showing live images; it is released. */
  | { readonly type: 'previous-lost'; readonly reason: string }
  | { readonly type: 'prepared'; readonly revision: number; readonly pairing: boolean }
  | { readonly type: 'paired'; readonly revision: number }
  | { readonly type: 'first-frame'; readonly revision: number }
  | { readonly type: 'interrupted'; readonly revision: number; readonly reason: string }
  | { readonly type: 'resumed'; readonly revision: number }
  | { readonly type: 'closed'; readonly revision: number; readonly reason: string }
  | { readonly type: 'failed'; readonly revision: number; readonly reason: string };

export interface ProjectionStep { readonly session: ProjectionSession; readonly accepted: boolean }

/** Bounded delays; every pending phase ends in a result, a refusal or an explicit timeout. */
export interface ProjectionTimeouts {
  readonly firstImageMs: number;
  readonly openDestinationMs: number;
  readonly pairingMs: number;
  readonly firstFrameMs: number;
}
export const projectionTimeouts: ProjectionTimeouts = Object.freeze({ firstImageMs: 10_000, openDestinationMs: 15_000, pairingMs: 120_000, firstFrameMs: 10_000 });

export function validateProjectionTimeouts(timeouts: ProjectionTimeouts): void {
  if (!Object.values(timeouts).every((value) => Number.isFinite(value) && value > 0 && value <= 600_000)) throw new Error('Délais de projection invalides.');
}

export const initialProjectionSession: ProjectionSession = Object.freeze({ phase: 'inactive', revision: 0, preview: false, destination: null, previous: null, reason: null });

const pending: readonly ProjectionPhase[] = ['preparing', 'awaiting-pairing', 'connecting'];
export const isProjectionPending = (session: ProjectionSession) => pending.includes(session.phase);
/** True when something is shown to the public: an active destination, or the previous one during a replacement. */
export const isPublic = (session: ProjectionSession) => session.phase === 'projecting' || session.previous !== null;

export function assertDestinationKind(value: unknown): asserts value is ProjectionDestinationKind {
  if (!projectionDestinationKinds.includes(value as ProjectionDestinationKind)) throw new Error('Destination de projection inconnue.');
}

const idle = (session: ProjectionSession, reason: string | null, revision = session.revision): ProjectionSession =>
  Object.freeze({ phase: session.preview ? 'local' : 'inactive', revision, preview: session.preview, destination: null, previous: null, reason });
const freeze = (session: ProjectionSession): ProjectionSession => Object.freeze({ ...session });
const ok = (session: ProjectionSession): ProjectionStep => Object.freeze({ session: freeze(session), accepted: true });
const ignored = (session: ProjectionSession): ProjectionStep => Object.freeze({ session, accepted: false });

function expect(session: ProjectionSession, phases: readonly ProjectionPhase[], event: string): void {
  if (!phases.includes(session.phase)) throw new Error(`Événement de projection inattendu : ${event} en ${session.phase}.`);
}

/**
 * Commands (open/close preview, request, stop) are refused with an explicit error when not allowed;
 * adapter results with an older revision are ignored (accepted: false) so they cannot publish.
 */
export function projectionStep(session: ProjectionSession, event: ProjectionEvent): ProjectionStep {
  switch (event.type) {
    case 'open-preview':
      return ok(session.phase === 'inactive' ? { ...session, phase: 'local', preview: true } : { ...session, preview: true });
    case 'close-preview':
      return ok(session.phase === 'local' ? { ...session, phase: 'inactive', preview: false } : { ...session, preview: false });
    case 'request': {
      assertDestinationKind(event.destination);
      if (isProjectionPending(session)) throw new Error('Une préparation de projection est déjà en cours : l’annuler ou attendre.');
      // Only a destination really showing live images is kept during a replacement; an interrupted one is released.
      const previous = session.phase === 'projecting' ? session.destination : null;
      return ok({ ...session, phase: 'preparing', revision: session.revision + 1, destination: event.destination, previous, reason: null });
    }
    case 'stop':
      return ok(idle(session, event.reason ?? null, session.revision + 1));
    case 'previous-lost':
      return session.previous === null ? ignored(session) : ok({ ...session, previous: null, reason: event.reason });
  }
  if (!Number.isInteger(event.revision) || event.revision < 0) throw new Error('Révision de projection invalide.');
  if (event.revision !== session.revision) return ignored(session);
  switch (event.type) {
    case 'prepared':
      expect(session, ['preparing'], event.type);
      if (event.pairing !== (session.destination === 'receiver')) throw new Error('Appairage réservé au mode récepteur.');
      return ok({ ...session, phase: event.pairing ? 'awaiting-pairing' : 'connecting' });
    case 'paired':
      expect(session, ['awaiting-pairing'], event.type);
      return ok({ ...session, phase: 'connecting' });
    case 'first-frame':
      expect(session, ['connecting'], event.type);
      return ok({ ...session, phase: 'projecting', previous: null, reason: null });
    case 'interrupted':
      expect(session, ['projecting', 'interrupted'], event.type);
      return ok({ ...session, phase: 'interrupted', reason: event.reason });
    case 'resumed':
      expect(session, ['interrupted'], event.type);
      return ok({ ...session, phase: 'projecting', reason: null });
    case 'closed':
      if (session.phase === 'inactive' || session.phase === 'local' || session.phase === 'error') return ignored(session);
      return ok(idle(session, event.reason));
    case 'failed':
      if (!isProjectionPending(session)) throw new Error(`Événement de projection inattendu : failed en ${session.phase}.`);
      // A failed replacement keeps the destination that is still presented.
      if (session.previous) return ok({ ...session, phase: 'projecting', destination: session.previous, previous: null, reason: event.reason });
      return ok({ ...session, phase: 'error', destination: null, reason: event.reason });
  }
}

export type ProjectionWitness = 'Local uniquement' | 'Connexion en cours' | 'En projection' | 'Projection interrompue';

/** Textual indicator of section 5.5.2: what the public sees right now, never a frozen image claimed live. */
export function projectionWitness(session: ProjectionSession): ProjectionWitness {
  if (session.phase === 'interrupted') return 'Projection interrompue';
  if (isPublic(session)) return 'En projection';
  if (isProjectionPending(session)) return 'Connexion en cours';
  return 'Local uniquement';
}
