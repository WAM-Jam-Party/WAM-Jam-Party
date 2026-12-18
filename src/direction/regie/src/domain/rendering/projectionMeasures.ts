/**
 * Measures of the projection cycle kept for the T25 acceptance (T24): durations of preparation (PROJETER
 * → first image presented by the destination), profile changes and recoveries, plus interruption counts.
 * Pure accumulators; the clock is supplied by the caller. No measure is ever used to lower quality.
 */
export interface DurationStats { readonly count: number; readonly lastMs: number | null; readonly meanMs: number | null; readonly maxMs: number | null }
export const emptyDuration: DurationStats = Object.freeze({ count: 0, lastMs: null, meanMs: null, maxMs: null });

export function recordDuration(stats: DurationStats, ms: number): DurationStats {
  if (!Number.isFinite(ms) || ms < 0) throw new Error('Durée de projection invalide.');
  const count = stats.count + 1;
  return Object.freeze({ count, lastMs: ms, meanMs: ((stats.meanMs ?? 0) * stats.count + ms) / count, maxMs: Math.max(stats.maxMs ?? 0, ms) });
}

export interface ProjectionMeasures {
  readonly preparation: DurationStats;
  readonly profileChange: DurationStats;
  readonly recovery: DurationStats;
  /** Passages from « En projection » to « Projection interrompue » (source or destination). */
  readonly interruptions: number;
  readonly failedPreparations: number;
  readonly failedProfileChanges: number;
}

export const initialMeasures: ProjectionMeasures = Object.freeze({
  preparation: emptyDuration, profileChange: emptyDuration, recovery: emptyDuration, interruptions: 0, failedPreparations: 0, failedProfileChanges: 0,
});

export type MeasureEvent =
  | { readonly type: 'prepared' | 'profile-changed' | 'recovered'; readonly ms: number }
  | { readonly type: 'interrupted' | 'preparation-failed' | 'profile-failed' };

export function measure(measures: ProjectionMeasures, event: MeasureEvent): ProjectionMeasures {
  switch (event.type) {
    case 'prepared': return Object.freeze({ ...measures, preparation: recordDuration(measures.preparation, event.ms) });
    case 'profile-changed': return Object.freeze({ ...measures, profileChange: recordDuration(measures.profileChange, event.ms) });
    case 'recovered': return Object.freeze({ ...measures, recovery: recordDuration(measures.recovery, event.ms) });
    case 'interrupted': return Object.freeze({ ...measures, interruptions: measures.interruptions + 1 });
    case 'preparation-failed': return Object.freeze({ ...measures, failedPreparations: measures.failedPreparations + 1 });
    case 'profile-failed': return Object.freeze({ ...measures, failedProfileChanges: measures.failedProfileChanges + 1 });
  }
}

/** Frames per second over a sliding window of monotonic timestamps (ms); null before two samples. */
export function cadence(timestamps: readonly number[], windowMs: number, nowMs: number): number | null {
  if (!Number.isFinite(windowMs) || windowMs <= 0 || !Number.isFinite(nowMs)) throw new Error('Fenêtre de cadence invalide.');
  const recent = timestamps.filter((time) => Number.isFinite(time) && time <= nowMs && nowMs - time <= windowMs);
  if (recent.length < 2) return null;
  const span = recent[recent.length - 1] - recent[0];
  return span > 0 ? (recent.length - 1) * 1000 / span : null;
}
