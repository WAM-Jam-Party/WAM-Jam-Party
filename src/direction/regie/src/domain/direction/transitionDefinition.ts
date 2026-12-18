import type { Position3 } from '../cameras/cameraDefinition';
import { travelWaypoints } from '../cameras/travelPath';
import { screenLimits } from './screenRouting';
import type { ScreenId } from './screenRouting';

export const transitionModes = ['cut', 'dissolve', 'dip-black', 'wipe', 'rolling-cubes', 'mosaic', 'grid-morph', 'glitch', 'zoom', 'luma-wipe', 'virtual-travel', 'split', 'drone-spiral'] as const;
export type TransitionMode = typeof transitionModes[number];
export type TransitionOrder = 'simultaneous' | 'staggered';
export type WipeDirection = 'left' | 'right' | 'up' | 'down';

export interface TransitionSettings {
  readonly mode: TransitionMode;
  readonly durationMs: number;
  readonly order: TransitionOrder;
  /** Chosen order; screens added later are appended when a passage is planned (`screenOrderFor`). */
  readonly screenOrder: readonly ScreenId[];
  readonly delayMs: number;
  readonly waypoints: readonly Position3[];
  readonly parameters: Readonly<{ direction: WipeDirection; columns: number; rows: number; seed: number; strength: number }>;
}
export interface TransitionInput {
  mode?: string;
  durationMs?: number;
  order?: string;
  screenOrder?: readonly number[];
  delayMs?: number;
  waypoints?: readonly Position3[];
  parameters?: Partial<{ direction: string; columns: number; rows: number; seed: number; strength: number }>;
}

/** 3D passages filmed by the temporary camera; the other modes combine the two images. */
export function isTravelMode(mode: TransitionMode): boolean { return mode === 'virtual-travel' || mode === 'drone-spiral'; }
export function durationRange(mode: TransitionMode): Readonly<{ min: number; max: number; step: number; initial: number }> {
  if (mode === 'virtual-travel') return { min: 500, max: 10000, step: 500, initial: 2000 };
  // Same pace as the reference clip; shorter than 4 s the full turn becomes unreadable.
  if (mode === 'drone-spiral') return { min: 4000, max: 10000, step: 500, initial: 8500 };
  return { min: 100, max: 3000, step: 100, initial: 600 };
}

function bounded(value: number, min: number, max: number, step?: number): number {
  if (!Number.isFinite(value)) throw new Error('Paramètre de transition non fini.');
  const clamped = Math.max(min, Math.min(max, value));
  return step ? Math.round(clamped / step) * step : clamped;
}

/** Owns copies of every parameter: later UI edits cannot change an active command. */
export function transitionSettings(input: TransitionInput = {}): TransitionSettings {
  const mode = input.mode ?? 'cut';
  if (!transitionModes.includes(mode as TransitionMode)) throw new Error('Mode de transition inconnu.');
  const travel = mode === 'virtual-travel';
  const range = durationRange(mode as TransitionMode);
  const duration = bounded(input.durationMs ?? range.initial, range.min, range.max, range.step);
  const order = input.order ?? 'simultaneous';
  if (order !== 'simultaneous' && order !== 'staggered') throw new Error('Ordre de transition invalide.');
  const screens = input.screenOrder ?? [3, 1, 2];
  if (!screens.length || screens.length > screenLimits.max || new Set(screens).size !== screens.length || screens.some((id) => !Number.isInteger(id) || id < 1 || id > screenLimits.maxId)) throw new Error('Ordre des écrans invalide.');
  const p = input.parameters ?? {};
  const direction = p.direction ?? 'left';
  if (!['left', 'right', 'up', 'down'].includes(direction)) throw new Error('Direction de volet invalide.');
  const seed = p.seed ?? 0;
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Graine de transition invalide.');
  return Object.freeze({
    mode: mode as TransitionMode, durationMs: mode === 'cut' ? 0 : duration,
    // One viewpoint shared by every target: the spiral shows the same image on all of them.
    order: travel ? 'staggered' : mode === 'drone-spiral' ? 'simultaneous' : order,
    screenOrder: Object.freeze([...screens]),
    delayMs: bounded(input.delayMs ?? 0, 0, 1000, 100),
    waypoints: travelWaypoints(input.waypoints),
    parameters: Object.freeze({ direction: direction as WipeDirection,
      columns: bounded(p.columns ?? 8, 1, 32, 1), rows: bounded(p.rows ?? 4, 1, 18, 1), seed,
      strength: bounded(p.strength ?? 0.3, 0, 1) }),
  });
}
