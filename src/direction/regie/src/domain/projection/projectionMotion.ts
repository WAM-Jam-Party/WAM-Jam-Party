import type { TravelObstacle } from '../cameras/travelCollision';
import { checkFramingPath, clampFraming, interpolateFraming, projectionLimits, projectionMotionLimits, shortestAzimuthDelta, validateFraming } from './projectionFraming';
import type { ProjectionFraming, ProjectionLimits, ProjectionMotionLimits } from './projectionFraming';

/**
 * Damped, speed- and acceleration-bounded motion of the general camera towards a goal framing.
 * Integration uses fixed substeps, so the trajectory does not depend on the frame rate. Every step is
 * validated against the declared obstacles; a blocked step stops at the last safe framing.
 */
export interface MotionVelocity { readonly azimuth: number; readonly elevation: number; readonly fov: number; readonly x: number; readonly z: number }
interface ScriptedPath { readonly from: ProjectionFraming; readonly to: ProjectionFraming; readonly elapsed: number; readonly duration: number }
export interface ProjectionMotion {
  readonly current: ProjectionFraming;
  readonly goal: ProjectionFraming;
  readonly velocity: MotionVelocity;
  /** Validated return (VUE GÉNÉRALE, Escape): follows exactly the checked interpolation. */
  readonly path: ScriptedPath | null;
}
export interface MotionContext {
  readonly limits?: ProjectionLimits;
  readonly motion?: ProjectionMotionLimits;
  readonly obstacles: readonly TravelObstacle[];
  readonly slow: boolean;
}
export interface MotionStep { readonly motion: ProjectionMotion; readonly moved: boolean; readonly blocked: string | null }
export interface FramingDelta { readonly azimuth?: number; readonly elevation?: number; readonly fov?: number; readonly right?: number; readonly forward?: number }

/** Response time towards the goal, time to reach full speed, integration substep and maximal frame delta. */
export const motionTiming = Object.freeze({ settleSeconds: 0.25, accelerationSeconds: 0.3, substepSeconds: 1 / 120, maxFrameSeconds: 0.1, minPathSeconds: 0.4 });
const still: MotionVelocity = Object.freeze({ azimuth: 0, elevation: 0, fov: 0, x: 0, z: 0 });
const epsilon = 1e-4;

export function createMotion(framing: ProjectionFraming, limits: ProjectionLimits = projectionLimits): ProjectionMotion {
  const valid = validateFraming(framing, limits);
  return Object.freeze({ current: valid, goal: valid, velocity: still, path: null });
}

export const isMoving = (motion: ProjectionMotion) => motion.path !== null || Object.values(motion.velocity).some((value) => value !== 0) || !sameFraming(motion.current, motion.goal);

function sameFraming(a: ProjectionFraming, b: ProjectionFraming): boolean {
  return Math.abs(shortestAzimuthDelta(a.azimuthDegrees, b.azimuthDegrees)) < epsilon && Math.abs(a.elevationDegrees - b.elevationDegrees) < epsilon &&
    Math.abs(a.fovDegrees - b.fovDegrees) < epsilon && Math.abs(a.radius - b.radius) < epsilon && a.target.every((value, i) => Math.abs(value - b.target[i]) < epsilon);
}

/** Relative change of the goal: orbit, elevation and optical zoom in degrees, target in metres along the camera's horizontal axes. */
export function nudgeGoal(motion: ProjectionMotion, delta: FramingDelta, limits: ProjectionLimits = projectionLimits): ProjectionMotion {
  const { azimuth = 0, elevation = 0, fov = 0, right = 0, forward = 0 } = delta;
  if (![azimuth, elevation, fov, right, forward].every(Number.isFinite)) throw new Error('Commande de cadrage non finie.');
  // A free gesture interrupts a scripted return: continue from the current state.
  const base = motion.path ? motion.current : motion.goal;
  const a = base.azimuthDegrees * Math.PI / 180;
  const goal = clampFraming({
    ...base,
    azimuthDegrees: base.azimuthDegrees + azimuth,
    elevationDegrees: base.elevationDegrees + elevation,
    fovDegrees: base.fovDegrees + fov,
    target: [base.target[0] + Math.cos(a) * right - Math.sin(a) * forward, base.target[1], base.target[2] + Math.sin(a) * right + Math.cos(a) * forward],
  }, limits);
  return Object.freeze({ ...motion, goal, path: null });
}

/** Immediate stop at the current (already validated) framing, without inertia. */
export function stopMotion(motion: ProjectionMotion): ProjectionMotion {
  return Object.freeze({ current: motion.current, goal: motion.current, velocity: still, path: null });
}

/** Starts a validated smooth return; a blocked path is refused before any movement. */
export function startPath(motion: ProjectionMotion, to: ProjectionFraming, context: MotionContext): { readonly motion: ProjectionMotion; readonly refused: string | null } {
  const limits = context.limits ?? projectionLimits, speeds = context.motion ?? projectionMotionLimits;
  const target = validateFraming(to, limits);
  const check = checkFramingPath(motion.current, target, context.obstacles, limits);
  if (!check.ok) return { motion: stopMotion(motion), refused: check.reason };
  const scale = context.slow ? speeds.slowFactor : 1, from = motion.current;
  const rotation = Math.max(Math.abs(shortestAzimuthDelta(from.azimuthDegrees, target.azimuthDegrees)), Math.abs(target.elevationDegrees - from.elevationDegrees)) / speeds.rotationDegreesPerSecond;
  const zoom = Math.abs(target.fovDegrees - from.fovDegrees) / speeds.zoomDegreesPerSecond;
  const linear = Math.max(Math.hypot(...target.target.map((value, i) => value - from.target[i])), Math.abs(target.radius - from.radius)) / speeds.targetMetersPerSecond;
  // Smoothstep peaks at 1.5 × the average speed: stretch the duration so the peak stays within the limits.
  const duration = Math.max(motionTiming.minPathSeconds, 1.5 * Math.max(rotation, zoom, linear) / scale);
  if (sameFraming(from, target)) return { motion: stopMotion(motion), refused: null };
  return { motion: Object.freeze({ current: from, goal: target, velocity: still, path: Object.freeze({ from, to: target, elapsed: 0, duration }) }), refused: null };
}

const smooth = (value: number) => value * value * (3 - 2 * value);
const clampAbs = (value: number, max: number) => Math.max(-max, Math.min(max, value));

/** Advances by dtSeconds (clamped to 0.1 s: a hidden tab never catches up). */
export function stepMotion(motion: ProjectionMotion, dtSeconds: number, context: MotionContext): MotionStep {
  if (!Number.isFinite(dtSeconds) || dtSeconds < 0) throw new Error('Pas de temps de projection invalide.');
  const limits = context.limits ?? projectionLimits, speeds = context.motion ?? projectionMotionLimits;
  const dt = Math.min(dtSeconds, motionTiming.maxFrameSeconds);
  if (dt === 0 || !isMoving(motion)) return { motion, moved: false, blocked: null };
  const accept = (next: ProjectionFraming, settled: ProjectionMotion): MotionStep => {
    let valid: ProjectionFraming;
    try { valid = validateFraming(next, limits); } catch (error) {
      return { motion: stopMotion(motion), moved: false, blocked: (error as Error).message };
    }
    const check = checkFramingPath(motion.current, valid, context.obstacles, limits);
    if (!check.ok) {
      const safe = stopMotion({ ...motion, current: check.safe });
      return { motion: safe, moved: !sameFraming(check.safe, motion.current), blocked: check.reason };
    }
    return { motion: Object.freeze({ ...settled, current: valid }), moved: true, blocked: null };
  };

  if (motion.path) {
    const elapsed = Math.min(motion.path.duration, motion.path.elapsed + dt);
    const next = interpolateFraming(motion.path.from, motion.path.to, smooth(elapsed / motion.path.duration));
    const done = elapsed >= motion.path.duration;
    return accept(done ? motion.path.to : next, { ...motion, velocity: still, path: done ? null : Object.freeze({ ...motion.path, elapsed }) });
  }

  const scale = context.slow ? speeds.slowFactor : 1;
  const max = { rotation: speeds.rotationDegreesPerSecond * scale, zoom: speeds.zoomDegreesPerSecond * scale, target: speeds.targetMetersPerSecond * scale };
  const accel = { rotation: max.rotation / motionTiming.accelerationSeconds, zoom: max.zoom / motionTiming.accelerationSeconds, target: max.target / motionTiming.accelerationSeconds };
  const start = motion.current;
  let az = start.azimuthDegrees, el = start.elevationDegrees, fov = start.fovDegrees, x = start.target[0], z = start.target[2];
  let v = { ...motion.velocity };
  const goal = motion.goal;
  const steps = Math.ceil(dt / motionTiming.substepSeconds - 1e-9), h = dt / steps;
  const channel = (error: number, velocity: number, maxSpeed: number, maxAccel: number) => {
    const desired = clampAbs(error / motionTiming.settleSeconds, maxSpeed);
    const next = velocity + clampAbs(desired - velocity, maxAccel * h);
    const moved = next * h;
    // Never overshoot the goal: arrive and stop.
    if (Math.abs(moved) >= Math.abs(error) && Math.sign(moved) === Math.sign(error)) return { delta: error, velocity: 0 };
    return { delta: moved, velocity: next };
  };
  for (let i = 0; i < steps; i++) {
    const a = channel(shortestAzimuthDelta(az, goal.azimuthDegrees), v.azimuth, max.rotation, accel.rotation);
    const e = channel(goal.elevationDegrees - el, v.elevation, max.rotation, accel.rotation);
    const f = channel(goal.fovDegrees - fov, v.fov, max.zoom, accel.zoom);
    // Target speed and acceleration are bounded as a horizontal vector, not per axis.
    const ex = goal.target[0] - x, ez = goal.target[2] - z;
    let dx = ex / motionTiming.settleSeconds, dz = ez / motionTiming.settleSeconds;
    const desiredNorm = Math.hypot(dx, dz);
    if (desiredNorm > max.target) { dx *= max.target / desiredNorm; dz *= max.target / desiredNorm; }
    let ax = dx - v.x, azv = dz - v.z;
    const accelNorm = Math.hypot(ax, azv), limit = accel.target * h;
    if (accelNorm > limit) { ax *= limit / accelNorm; azv *= limit / accelNorm; }
    let vx = v.x + ax, vz = v.z + azv, mx = vx * h, mz = vz * h;
    if (Math.hypot(mx, mz) >= Math.hypot(ex, ez)) { mx = ex; mz = ez; vx = 0; vz = 0; }
    az += a.delta; el += e.delta; fov += f.delta; x += mx; z += mz;
    v = { azimuth: a.velocity, elevation: e.velocity, fov: f.velocity, x: vx, z: vz };
  }
  const arrived = Math.abs(shortestAzimuthDelta(az, goal.azimuthDegrees)) < epsilon && Math.abs(goal.elevationDegrees - el) < epsilon && Math.abs(goal.fovDegrees - fov) < epsilon &&
    Math.hypot(goal.target[0] - x, goal.target[2] - z) < epsilon && Object.values(v).every((value) => Math.abs(value) < epsilon);
  const next: ProjectionFraming = arrived ? goal : { target: [x, goal.target[1], z], azimuthDegrees: az, elevationDegrees: el, radius: goal.radius, fovDegrees: fov };
  return accept(next, { ...motion, velocity: arrived ? still : Object.freeze(v), path: null });
}
