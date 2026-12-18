import { lookAtRotation } from '../cameras/cameraDefinition';
import type { Position3 } from '../cameras/cameraDefinition';
import { segmentHitsBox, validateTravelObstacle } from '../cameras/travelCollision';
import type { TravelObstacle } from '../cameras/travelCollision';
import type { TravelPose } from '../cameras/travelPath';
import { stageLayout, screenLayout, validateConcertLayout } from '../concert/concertLayout';
import type { StageDefinition } from '../concert/concertLayout';
import type { ScreenDefinition } from '../screens/screenDefinition';

/**
 * Orbital framing of the general projection camera. It lives outside the C1…C9 registry:
 * no numbered id, no rig, never a source of screens 1…3. Azimuth 0° looks from the audience
 * (−Z) towards the stage (+Z); positive azimuth moves the camera towards +X. No roll.
 */
export interface ProjectionFraming {
  readonly target: Position3;
  readonly azimuthDegrees: number;
  readonly elevationDegrees: number;
  readonly radius: number;
  readonly fovDegrees: number;
}
interface Range { readonly min: number; readonly max: number }
export interface ProjectionLimits {
  readonly fovDegrees: Range & { readonly initial: number };
  readonly elevationDegrees: Range & { readonly initial: number };
  readonly radius: Range;
  /** Configurable envelope of the concert in which the target stays. */
  readonly target: { readonly min: Position3; readonly max: Position3 };
  /** Camera position bounds; min[1] is the minimum height above the ground. */
  readonly position: { readonly min: Position3; readonly max: Position3 };
  /** Conservative margin around the camera and its near plane. */
  readonly clearance: number;
  /** Fraction of the 16:9 frame kept free around the general view envelope. */
  readonly margin: number;
  readonly near: number;
  readonly far: number;
}
/** Initial comfort settings of section 5.5.2, to be adjusted by the T25 comfort test. */
export interface ProjectionMotionLimits {
  readonly rotationDegreesPerSecond: number;
  readonly targetMetersPerSecond: number;
  readonly zoomDegreesPerSecond: number;
  readonly slowFactor: number;
}
export type FramingCheck =
  | { readonly ok: true }
  | { readonly ok: false; readonly safe: ProjectionFraming; readonly progress: number; readonly reason: string };

const vector = (values: readonly number[]): Position3 => Object.freeze([values[0], values[1], values[2]]) as Position3;
const radians = (degrees: number) => degrees * Math.PI / 180;
const finite = (...values: number[]) => values.every(Number.isFinite);

export const projectionLimits: ProjectionLimits = Object.freeze({
  fovDegrees: Object.freeze({ min: 20, max: 90, initial: 60 }),
  elevationDegrees: Object.freeze({ min: 10, max: 80, initial: 20 }),
  radius: Object.freeze({ min: 4, max: 45 }),
  target: Object.freeze({ min: vector([-22, 0, -12]), max: vector([22, 12, 20]) }),
  position: Object.freeze({ min: vector([-40, 0.5, -40]), max: vector([40, 35, 40]) }),
  clearance: 0.3,
  margin: 0.08,
  near: 0.1,
  far: 300,
});
export const projectionMotionLimits: ProjectionMotionLimits = Object.freeze({
  rotationDegreesPerSecond: 30, targetMetersPerSecond: 2, zoomDegreesPerSecond: 15, slowFactor: 0.25,
});

export function validateProjectionLimits(limits: ProjectionLimits): void {
  const ranges = [limits.fovDegrees, limits.elevationDegrees, limits.radius];
  const boxes = [limits.target, limits.position];
  if (!ranges.every((range) => finite(range.min, range.max) && range.min < range.max) ||
      !finite(limits.fovDegrees.initial, limits.elevationDegrees.initial, limits.clearance, limits.margin, limits.near, limits.far) ||
      limits.fovDegrees.min < 20 || limits.fovDegrees.max > 90 ||
      limits.elevationDegrees.min <= 0 || limits.elevationDegrees.max >= 90 ||
      [limits.fovDegrees, limits.elevationDegrees].some((range) => range.initial < range.min || range.initial > range.max) ||
      limits.radius.min <= 0 || limits.clearance < 0 || limits.margin < 0 || limits.margin >= 0.5 ||
      limits.near <= 0 || limits.far <= limits.near ||
      !boxes.every((box) => box.min.length === 3 && box.max.length === 3 && finite(...box.min, ...box.max) && box.min.every((value, i) => value < box.max[i])) ||
      limits.position.min[1] < 0.5) {
    throw new Error('Limites de projection invalides.');
  }
}

export function validateMotionLimits(motion: ProjectionMotionLimits): void {
  const speeds = [motion.rotationDegreesPerSecond, motion.targetMetersPerSecond, motion.zoomDegreesPerSecond];
  if (!speeds.every((value) => Number.isFinite(value) && value > 0) || !Number.isFinite(motion.slowFactor) || motion.slowFactor <= 0 || motion.slowFactor > 1) {
    throw new Error('Vitesses de projection invalides.');
  }
}

/** Continuous azimuth in (−180°, 180°]. */
export function normalizeAzimuth(degrees: number): number {
  if (!Number.isFinite(degrees)) throw new Error('Azimut de projection non fini.');
  const value = ((degrees % 360) + 360) % 360;
  return value > 180 ? value - 360 : value;
}

/** Signed delta in (−180°, 180°], following the shortest path. */
export function shortestAzimuthDelta(from: number, to: number): number {
  return normalizeAzimuth(normalizeAzimuth(to) - normalizeAzimuth(from));
}

function freezeFraming(framing: ProjectionFraming): ProjectionFraming {
  return Object.freeze({
    target: vector(framing.target), azimuthDegrees: normalizeAzimuth(framing.azimuthDegrees),
    elevationDegrees: framing.elevationDegrees, radius: framing.radius, fovDegrees: framing.fovDegrees,
  });
}

export function projectionPosition(framing: ProjectionFraming): Position3 {
  const azimuth = radians(framing.azimuthDegrees), elevation = radians(framing.elevationDegrees);
  const horizontal = Math.cos(elevation) * framing.radius;
  return vector([
    framing.target[0] + Math.sin(azimuth) * horizontal,
    framing.target[1] + Math.sin(elevation) * framing.radius,
    framing.target[2] - Math.cos(azimuth) * horizontal,
  ]);
}

/** Validates the framing itself: finite values, bounds and camera height. Obstacles are checked separately. */
export function validateFraming(framing: ProjectionFraming, limits: ProjectionLimits = projectionLimits): ProjectionFraming {
  const { target, azimuthDegrees, elevationDegrees, radius, fovDegrees } = framing;
  if (target?.length !== 3 || !finite(...target, azimuthDegrees, elevationDegrees, radius, fovDegrees)) throw new Error('Cadrage de projection non fini ou incomplet.');
  if (fovDegrees < limits.fovDegrees.min || fovDegrees > limits.fovDegrees.max) throw new Error(`Zoom hors limites : FOV entre ${limits.fovDegrees.min}° et ${limits.fovDegrees.max}°.`);
  if (elevationDegrees < limits.elevationDegrees.min || elevationDegrees > limits.elevationDegrees.max) throw new Error(`Élévation hors limites : entre ${limits.elevationDegrees.min}° et ${limits.elevationDegrees.max}°.`);
  if (radius < limits.radius.min || radius > limits.radius.max) throw new Error('Distance de projection hors limites.');
  if (target.some((value, i) => value < limits.target.min[i] || value > limits.target.max[i])) throw new Error('Cible hors de l’enveloppe du concert.');
  const position = projectionPosition(framing);
  if (position.some((value, i) => value < limits.position.min[i] || value > limits.position.max[i])) {
    throw new Error(position[1] < limits.position.min[1] ? 'Caméra de projection sous la hauteur minimale.' : 'Caméra de projection hors limites.');
  }
  return freezeFraming(framing);
}

/** Bounded copy for command input; azimuth remains continuous. Position bounds stay a validation concern. */
export function clampFraming(framing: ProjectionFraming, limits: ProjectionLimits = projectionLimits): ProjectionFraming {
  const { target, azimuthDegrees, elevationDegrees, radius, fovDegrees } = framing;
  if (target?.length !== 3 || !finite(...target, azimuthDegrees, elevationDegrees, radius, fovDegrees)) throw new Error('Cadrage de projection non fini ou incomplet.');
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  return freezeFraming({
    target: vector(target.map((value, i) => clamp(value, limits.target.min[i], limits.target.max[i]))),
    azimuthDegrees,
    elevationDegrees: clamp(elevationDegrees, limits.elevationDegrees.min, limits.elevationDegrees.max),
    radius: clamp(radius, limits.radius.min, limits.radius.max),
    fovDegrees: clamp(fovDegrees, limits.fovDegrees.min, limits.fovDegrees.max),
  });
}

/** Camera pose for the renderer adapter; yaw/pitch only, so the horizon stays level. */
export function projectionPose(framing: ProjectionFraming, limits: ProjectionLimits = projectionLimits): TravelPose {
  const valid = validateFraming(framing, limits);
  const position = projectionPosition(valid);
  return Object.freeze({ position, rotation: Object.freeze(lookAtRotation(position, valid.target)) as TravelPose['rotation'], fovDegrees: valid.fovDegrees, near: limits.near, far: limits.far });
}

/** Linear interpolation of target, elevation, radius and FOV; azimuth by the shortest arc. */
export function interpolateFraming(from: ProjectionFraming, to: ProjectionFraming, progress: number): ProjectionFraming {
  if (!Number.isFinite(progress) || progress < 0 || progress > 1) throw new Error('Progression de cadrage invalide.');
  const mix = (a: number, b: number) => a + (b - a) * progress;
  return freezeFraming({
    target: vector(from.target.map((value, i) => mix(value, to.target[i]))),
    azimuthDegrees: from.azimuthDegrees + shortestAzimuthDelta(from.azimuthDegrees, to.azimuthDegrees) * progress,
    elevationDegrees: mix(from.elevationDegrees, to.elevationDegrees),
    radius: mix(from.radius, to.radius),
    fovDegrees: mix(from.fovDegrees, to.fovDegrees),
  });
}

/**
 * Continuous validation of the real camera path (including the orbital arc), sampled finely enough
 * that each chord stays close to the arc, then swept against every declared obstacle with clearance.
 * On refusal, returns the last safe framing before the blocked chord and a French explanation.
 */
export function checkFramingPath(from: ProjectionFraming, to: ProjectionFraming, obstacles: readonly TravelObstacle[], limits: ProjectionLimits = projectionLimits): FramingCheck {
  validateFraming(from, limits); validateFraming(to, limits);
  obstacles.forEach(validateTravelObstacle);
  const start = projectionPosition(from);
  const startHit = obstacles.find((obstacle) => segmentHitsBox(start, start, obstacle, limits.clearance));
  if (startHit) return Object.freeze({ ok: false, safe: freezeFraming(from), progress: 0, reason: `Cadrage de départ dans ${startHit.label}.` });
  const angular = Math.max(Math.abs(shortestAzimuthDelta(from.azimuthDegrees, to.azimuthDegrees)), Math.abs(to.elevationDegrees - from.elevationDegrees));
  const linear = Math.max(Math.hypot(...to.target.map((value, i) => value - from.target[i])), Math.abs(to.radius - from.radius));
  const steps = Math.max(1, Math.ceil(angular / 1), Math.ceil(linear / 0.25));
  let safe = freezeFraming(from), previous = start;
  for (let step = 1; step <= steps; step++) {
    const progress = step / steps, candidate = interpolateFraming(from, to, progress);
    try { validateFraming(candidate, limits); } catch (error) {
      return Object.freeze({ ok: false, safe, progress: (step - 1) / steps, reason: (error as Error).message });
    }
    const position = projectionPosition(candidate);
    const hit = obstacles.find((obstacle) => segmentHitsBox(previous, position, obstacle, limits.clearance));
    if (hit) return Object.freeze({ ok: false, safe, progress: (step - 1) / steps, reason: `Mouvement arrêté avant ${hit.label}.` });
    safe = candidate; previous = position;
  }
  return Object.freeze({ ok: true });
}

interface Envelope { readonly min: Position3; readonly max: Position3 }

/** Stage, roof and the three screens: the subjects the general view must contain. */
export function concertFramingEnvelope(stage: StageDefinition = stageLayout, screens: readonly ScreenDefinition[] = screenLayout): Envelope {
  validateConcertLayout(stage, screens);
  const min = [-stage.width / 2, 0, stage.centerZ - stage.depth / 2], max = [stage.width / 2, stage.roofY, stage.centerZ + stage.depth / 2];
  for (const { width, height, position: { x, y, z } } of screens) {
    min[0] = Math.min(min[0], x - width / 2); max[0] = Math.max(max[0], x + width / 2);
    min[1] = Math.min(min[1], y - height / 2); max[1] = Math.max(max[1], y + height / 2);
    min[2] = Math.min(min[2], z); max[2] = Math.max(max[2], z);
  }
  return Object.freeze({ min: vector(min), max: vector(max) });
}

/**
 * Initial general view: azimuth 0°, initial elevation and FOV, and the smallest radius whose 16:9
 * frustum contains all eight corners of the envelope with the configured margin (closed form per corner).
 */
export function generalFraming(envelope: Envelope = concertFramingEnvelope(), limits: ProjectionLimits = projectionLimits, aspect = 16 / 9): ProjectionFraming {
  validateProjectionLimits(limits);
  if (!Number.isFinite(aspect) || aspect <= 0) throw new Error('Format de projection invalide.');
  const target = vector(envelope.min.map((value, i) => (value + envelope.max[i]) / 2));
  const elevation = radians(limits.elevationDegrees.initial);
  const forward = [0, -Math.sin(elevation), Math.cos(elevation)], up = [0, Math.cos(elevation), Math.sin(elevation)];
  const scale = 1 - 2 * limits.margin;
  const tanV = Math.tan(radians(limits.fovDegrees.initial) / 2) * scale, tanH = Math.tan(radians(limits.fovDegrees.initial) / 2) * aspect * scale;
  let radius = limits.radius.min;
  for (const x of [envelope.min[0], envelope.max[0]]) for (const y of [envelope.min[1], envelope.max[1]]) for (const z of [envelope.min[2], envelope.max[2]]) {
    const relative = [x - target[0], y - target[1], z - target[2]];
    const depth = relative[0] * forward[0] + relative[1] * forward[1] + relative[2] * forward[2];
    const vertical = relative[0] * up[0] + relative[1] * up[1] + relative[2] * up[2];
    radius = Math.max(radius, Math.abs(relative[0]) / tanH - depth, Math.abs(vertical) / tanV - depth);
  }
  return validateFraming({ target, azimuthDegrees: 0, elevationDegrees: limits.elevationDegrees.initial, radius, fovDegrees: limits.fovDegrees.initial }, limits);
}
