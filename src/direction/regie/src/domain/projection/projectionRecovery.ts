import { projectionProfile } from '../rendering/projectionBudget';
import type { ProjectionProfile, ProjectionProfileName } from '../rendering/projectionBudget';

/**
 * Pauses of the general image itself (T24), distinct from a destination interruption (network, screen
 * removed): while any pause holds, nothing live reaches the public and the witness says so. A pause is
 * lifted only once the renderer has produced a valid image again; nothing is caught up or replayed.
 */
export type SourcePause = 'gpu' | 'hidden' | 'profile';
const priority: readonly SourcePause[] = Object.freeze(['gpu', 'hidden', 'profile']);

export const sourceNotices: Readonly<Record<SourcePause, string>> = Object.freeze({
  gpu: 'Contexte graphique perdu : image de projection interrompue jusqu’à sa restauration par le navigateur.',
  hidden: 'Onglet de régie masqué ou réduit : le navigateur suspend le rendu, la projection reprend au retour sur l’onglet.',
  profile: 'Changement de profil de projection : image momentanément interrompue.',
});

export const recoveryNotices = Object.freeze({
  noImage: 'Image de projection non rétablie dans le délai : projection arrêtée.',
  paused: 'Image de projection interrompue : attendre son rétablissement avant de projeter.',
  pending: 'Une préparation de projection est en cours : attendre ou l’arrêter avant de changer de profil.',
  changing: 'Un changement de profil est déjà en cours.',
});

export interface SourceHealth { readonly pauses: readonly SourcePause[] }
export const healthySource: SourceHealth = Object.freeze({ pauses: Object.freeze([]) });

function assertPause(cause: unknown): asserts cause is SourcePause {
  if (!priority.includes(cause as SourcePause)) throw new Error('Cause d’interruption de projection inconnue.');
}

/** Idempotent; pauses are kept in priority order so the most serious one is explained first. */
export function pauseSource(health: SourceHealth, cause: SourcePause): SourceHealth {
  assertPause(cause);
  if (health.pauses.includes(cause)) return health;
  return Object.freeze({ pauses: Object.freeze(priority.filter((entry) => entry === cause || health.pauses.includes(entry))) });
}

export function resumeSource(health: SourceHealth, cause: SourcePause): SourceHealth {
  assertPause(cause);
  if (!health.pauses.includes(cause)) return health;
  return Object.freeze({ pauses: Object.freeze(health.pauses.filter((entry) => entry !== cause)) });
}

export const isSourcePaused = (health: SourceHealth) => health.pauses.length > 0;
export const sourceReason = (health: SourceHealth): string | null => health.pauses.length ? sourceNotices[health.pauses[0]] : null;

/**
 * Projection profile change, independent of the concert screens' quality. Without any consumer of the
 * general image the choice only applies to the next one; otherwise the single general pass is rebuilt
 * (never two passes at once, so the capture budget is never exceeded) and the previous profile is
 * restored on failure. Refused while a request or another change is in progress.
 */
export type ProfileChangePlan =
  | { readonly kind: 'unchanged'; readonly profile: ProjectionProfile }
  | { readonly kind: 'immediate'; readonly profile: ProjectionProfile }
  | { readonly kind: 'rebuild'; readonly profile: ProjectionProfile; readonly previous: ProjectionProfile }
  | { readonly kind: 'refused'; readonly reason: string };

export interface ProfileChangeContext {
  readonly current: ProjectionProfile;
  /** At least one lease (preview or destination) holds the general image. */
  readonly inUse: boolean;
  readonly requestPending: boolean;
  readonly changing: boolean;
  readonly health: SourceHealth;
}

export function planProfileChange(name: ProjectionProfileName | string, context: ProfileChangeContext): ProfileChangePlan {
  const profile = projectionProfile(name);
  if (context.changing) return Object.freeze({ kind: 'refused', reason: recoveryNotices.changing });
  if (profile.name === context.current.name) return Object.freeze({ kind: 'unchanged', profile });
  if (context.requestPending) return Object.freeze({ kind: 'refused', reason: recoveryNotices.pending });
  if (!context.inUse) return Object.freeze({ kind: 'immediate', profile });
  const blocking = context.health.pauses.find((cause) => cause !== 'profile');
  if (blocking) return Object.freeze({ kind: 'refused', reason: sourceNotices[blocking] });
  return Object.freeze({ kind: 'rebuild', profile, previous: context.current });
}

/** Label shown to the director: the profile is never changed silently. */
export function profileLabel(profile: ProjectionProfile): string {
  return `${profile.name === 'standard' ? 'standard' : 'réduit'} ${profile.width} × ${profile.height}`;
}
