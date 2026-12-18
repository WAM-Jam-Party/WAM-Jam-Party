import { assertCameraId, validateCameraView } from './cameraDefinition';
import type { CameraDefinition, CameraId, Position3, Rotation4 } from './cameraDefinition';
import { boundedFov, boundedPose } from './cameraEditing';
import { interpolateRotation } from './travelPath';

/** Every pose and FOV change of one camera, in order. Times are milliseconds from the first sample. */
export interface MovementSample { readonly timeMs: number; readonly position: Position3; readonly rotation: Rotation4; readonly fovDegrees: number }
export interface CameraMovement { readonly name: string; readonly camera: CameraId; readonly durationMs: number; readonly samples: readonly MovementSample[] }
type View = Pick<CameraDefinition, 'pose' | 'fovDegrees'>;

export const movementLimits = Object.freeze({ maxDurationMs: 120_000, maxMovements: 50, sampleIntervalMs: 50, idleMs: 500, autoStopMs: 1500 });

const round = (value: number) => Math.round(value * 1e6) / 1e6;
export function movementSample(timeMs: number, view: View): MovementSample {
  return Object.freeze({ timeMs, position: Object.freeze([...view.pose.position]) as unknown as Position3,
    rotation: Object.freeze([...view.pose.rotation]) as unknown as Rotation4, fovDegrees: view.fovDegrees });
}
export function sameView(a: MovementSample, b: MovementSample): boolean {
  const close = (x: number, y: number) => Math.abs(x - y) < 1e-6;
  return close(a.fovDegrees, b.fovDegrees) && a.position.every((value, i) => close(value, b.position[i])) && a.rotation.every((value, i) => close(value, b.rotation[i]));
}

/**
 * Builds a movement from raw samples: waits between gestures are shortened to half a second, samples are
 * thinned to 20 per second, the first and last views are kept. Null when the camera never moved.
 */
export function createMovement(name: string, camera: CameraId, raw: readonly MovementSample[]): CameraMovement | null {
  if (!raw.length || raw.every((sample) => sameView(sample, raw[0]))) return null;
  let time = 0;
  const timed = raw.map((sample, i) => {
    if (i) time += Math.min(movementLimits.idleMs, Math.max(0, sample.timeMs - raw[i - 1].timeMs));
    return { ...sample, timeMs: time };
  });
  const kept: MovementSample[] = [];
  timed.forEach((sample, i) => {
    if (i === 0 || i === timed.length - 1 || sample.timeMs - kept.at(-1)!.timeMs >= movementLimits.sampleIntervalMs) kept.push(sample);
  });
  // Single instantaneous changes (AIM, RESET, FOV) become a short readable movement.
  const last = kept.at(-1)!;
  if (last.timeMs < movementLimits.idleMs && kept.length === 2) kept[1] = { ...last, timeMs: movementLimits.idleMs };
  return validateMovement({ name, camera, durationMs: kept.at(-1)!.timeMs, samples: kept });
}

export function validateMovement(value: unknown): CameraMovement {
  const input = value as CameraMovement;
  if (!input || typeof input.name !== 'string' || !/^movement_[1-9]\d{0,5}$/.test(input.name)) throw new Error('Nom de mouvement invalide.');
  assertCameraId(input.camera);
  if (!Array.isArray(input.samples) || input.samples.length < 2 || input.samples.length > movementLimits.maxDurationMs / movementLimits.sampleIntervalMs + 2) throw new Error('Mouvement vide ou trop long.');
  const samples = input.samples.map((sample: MovementSample, i: number) => {
    if (!Number.isFinite(sample?.timeMs) || (i === 0 ? sample.timeMs !== 0 : sample.timeMs < input.samples[i - 1].timeMs)) throw new Error('Chronologie du mouvement invalide.');
    const rotation = sample.rotation?.map(round) as unknown as Rotation4, norm = Math.hypot(...rotation ?? []);
    const view = { pose: { position: sample.position?.map(round) as unknown as Position3, rotation: rotation?.map((v) => v / norm) as unknown as Rotation4 }, fovDegrees: sample.fovDegrees };
    validateCameraView({ ...view, near: 0.1, far: 200 });
    return movementSample(round(sample.timeMs), view);
  });
  const durationMs = samples.at(-1)!.timeMs;
  if (durationMs <= 0 || durationMs > movementLimits.maxDurationMs) throw new Error('Durée de mouvement invalide.');
  return Object.freeze({ name: input.name, camera: input.camera, durationMs, samples: Object.freeze(samples) });
}

/** movement_1, movement_2, … numbers are never reused while a later one exists. */
export function nextMovementName(movements: readonly CameraMovement[]): string {
  return `movement_${Math.max(0, ...movements.map((movement) => Number(movement.name.slice(9)))) + 1}`;
}

type Quaternion = readonly [number, number, number, number];
const multiply = (a: Quaternion, b: Quaternion): Quaternion => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const inverse = (q: Quaternion): Quaternion => [-q[0], -q[1], -q[2], q[3]];
const heading = ([x, y, z, w]: Quaternion) => Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));

/**
 * Plays the movement from any camera: displacement and turns start from its own view and follow its heading
 * (forward stays forward), FOV changes are added. On the recorded starting view it is an exact replay.
 */
export function movementView(movement: CameraMovement, base: View, timeMs: number): View {
  if (!Number.isFinite(timeMs)) throw new Error('Temps de mouvement non fini.');
  const { samples } = movement, first = samples[0], time = Math.max(0, Math.min(movement.durationMs, timeMs));
  let i = 0;
  while (i < samples.length - 2 && samples[i + 1].timeMs < time) i++;
  const a = samples[i], b = samples[i + 1], span = b.timeMs - a.timeMs, t = span > 0 ? Math.max(0, Math.min(1, (time - a.timeMs) / span)) : 1;
  const mix = (x: number, y: number) => x + (y - x) * t;
  const rotation = interpolateRotation(a.rotation, b.rotation, t);
  const angle = heading(base.pose.rotation) - heading(first.rotation), yaw: Quaternion = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
  const [dx, dy, dz] = first.position.map((value, axis) => mix(a.position[axis], b.position[axis]) - value);
  const turned = multiply(multiply(multiply(yaw, multiply(rotation, inverse(first.rotation))), inverse(yaw)), base.pose.rotation);
  const norm = Math.hypot(...turned);
  return { pose: boundedPose({ position: [base.pose.position[0] + Math.cos(angle) * dx + Math.sin(angle) * dz, base.pose.position[1] + dy, base.pose.position[2] - Math.sin(angle) * dx + Math.cos(angle) * dz],
    rotation: turned.map((value) => value / norm) as unknown as Rotation4 }), fovDegrees: boundedFov(base.fovDegrees + mix(a.fovDegrees, b.fovDegrees) - first.fovDegrees) };
}

/** Views of the movement gallery's flip-book preview (16 December 2026). */
export const movementPreview = Object.freeze({ frames: 12, minCycleMs: 2000, maxCycleMs: 5000 });

/**
 * Evenly spaced views of the recorded replay (from its own starting view, as on the recording camera), first and
 * last included: what the camera filmed, frame by frame.
 */
export function movementPreviewViews(movement: CameraMovement, frames: number = movementPreview.frames): View[] {
  if (!Number.isInteger(frames) || frames < 2) throw new Error('Aperçu de mouvement invalide.');
  const first = movement.samples[0], base: View = { pose: { position: first.position, rotation: first.rotation }, fovDegrees: first.fovDegrees };
  return Array.from({ length: frames }, (_, index) => movementView(movement, base, movement.durationMs * index / (frames - 1)));
}

/** Loop length of the flip-book: the real duration, kept between 2 and 5 seconds. */
export function movementPreviewCycle(movement: Pick<CameraMovement, 'durationMs'>): number {
  return Math.min(movementPreview.maxCycleMs, Math.max(movementPreview.minCycleMs, movement.durationMs));
}

/** Frame shown at `elapsedMs` of the loop. */
export function movementPreviewFrame(movement: Pick<CameraMovement, 'durationMs'>, elapsedMs: number, frames: number = movementPreview.frames): number {
  if (!Number.isFinite(elapsedMs) || frames < 1) return 0;
  const cycle = movementPreviewCycle(movement), phase = ((elapsedMs % cycle) + cycle) % cycle;
  return Math.min(frames - 1, Math.floor(phase / cycle * frames));
}

export function serializeMovements(movements: readonly CameraMovement[]): string { return JSON.stringify({ version: 1, movements }); }
/** Unreadable entries are skipped one by one: a damaged movement never hides the others. */
export function parseMovements(text: string | null): CameraMovement[] {
  if (!text) return [];
  let data: { version?: unknown; movements?: unknown };
  try { data = JSON.parse(text) as typeof data; } catch { return []; }
  if (data?.version !== 1 || !Array.isArray(data.movements)) return [];
  const names = new Set<string>();
  return data.movements.slice(0, movementLimits.maxMovements).flatMap((entry) => {
    try { const movement = validateMovement(entry); if (names.has(movement.name)) return []; names.add(movement.name); return [movement]; } catch { return []; }
  });
}
