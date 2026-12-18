import { normalizeAzimuth, projectionLimits } from '../../domain/projection/projectionFraming';
import type { ProjectionFraming, ProjectionLimits } from '../../domain/projection/projectionFraming';
import type { ProjectionSession } from '../../domain/projection/projectionSession';
import { framingRefusal } from '../../domain/projection/projectionSource';
import type { ProjectionSource } from '../../domain/projection/projectionSource';
import { projectionActive } from './projectionMenuModel';

/**
 * Projection circle (16 December 2026, at the user's request): ORBITE (horizontal) and HAUTEUR (vertical) sliders
 * replace the ORBITE ←/→ and PLUS HAUT/BAS keys of the panel. Like ZOOM, they set an absolute goal that the general
 * camera reaches smoothly. The circle is shown only while the projection is launched.
 */
export type FramingSliderId = 'orbit' | 'height';
export interface FramingSliderState { readonly min: number; readonly max: number; readonly value: number }
export interface FramingSlidersModel {
  readonly visible: boolean;
  readonly enabled: boolean;
  /** Why the sliders are disabled (tooltip), empty otherwise. */
  readonly reason: string;
  readonly orbit: FramingSliderState;
  readonly height: FramingSliderState;
}
export interface FramingSlidersInput {
  readonly session: ProjectionSession;
  readonly source: ProjectionSource;
  readonly framing: ProjectionFraming;
  readonly goalAzimuthDegrees?: number;
  readonly goalElevationDegrees?: number;
}

/** Azimuth: one whole turn around the target; elevation: the bounds of the general camera. */
export function framingSliderRange(id: FramingSliderId, limits: ProjectionLimits = projectionLimits): { readonly min: number; readonly max: number } {
  return id === 'orbit' ? { min: -180, max: 180 } : { min: limits.elevationDegrees.min, max: limits.elevationDegrees.max };
}

export function framingSlidersModel(projection: FramingSlidersInput, limits: ProjectionLimits = projectionLimits): FramingSlidersModel {
  const reason = framingRefusal(projection.source) ?? '';
  const azimuth = Math.round(normalizeAzimuth(projection.goalAzimuthDegrees ?? projection.framing.azimuthDegrees));
  const elevation = Math.round(projection.goalElevationDegrees ?? projection.framing.elevationDegrees);
  return {
    visible: projectionActive(projection.session), enabled: !reason, reason,
    orbit: { ...framingSliderRange('orbit', limits), value: azimuth },
    height: { ...framingSliderRange('height', limits), value: elevation },
  };
}

/**
 * Crossing of the two sliders, where one thumb hides the other (ORBITE 0° by default): the first clear movement
 * chooses the slider, horizontal for ORBITE, vertical for HAUTEUR.
 */
export function hubAxis(dx: number, dy: number, threshold = 3): FramingSliderId | null {
  if (Math.hypot(dx, dy) < threshold) return null;
  return Math.abs(dx) >= Math.abs(dy) ? 'orbit' : 'height';
}

/** Whole, bounded value after dragging `pixels` along a track `length` pixels long, from `start`. */
export function draggedValue(range: { readonly min: number; readonly max: number }, start: number, pixels: number, length: number): number {
  const value = Math.round(start + pixels * (range.max - range.min) / Math.max(1, length));
  return Math.min(range.max, Math.max(range.min, value));
}

/** Same angle shown by the ORBITE slider: −180° and 180° are one position of the camera. */
export function sameOrbit(a: number, b: number): boolean {
  return Math.abs(normalizeAzimuth(a - b)) < 0.5;
}
