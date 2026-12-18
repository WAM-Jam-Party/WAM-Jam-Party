import { projectionLimits } from '../projection/projectionFraming';

/** Panel keys drawn as a slider: dragging sets the value continuously instead of fixed steps. */
export const panelSliderIds = ['fov-slider', 'projection-zoom'] as const;
export type PanelSliderId = typeof panelSliderIds[number];
export interface PanelSliderRange { readonly min: number; readonly max: number; /** Value decreasing to the right (ZOOM: right narrows the FOV). */ readonly reversed: boolean }

export const panelSliders: Readonly<Record<PanelSliderId, PanelSliderRange>> = Object.freeze({
  'fov-slider': Object.freeze({ min: 20, max: 90, reversed: false }),
  'projection-zoom': Object.freeze({ min: projectionLimits.fovDegrees.min, max: projectionLimits.fovDegrees.max, reversed: true }),
});

/** Track of a slider, as fractions of its face width; the name and the value sit on the left. */
export const sliderTrack = Object.freeze({ start: 0.36, end: 0.94 });

export function isPanelSlider(id: string): id is PanelSliderId { return (panelSliderIds as readonly string[]).includes(id); }

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Slider fraction under a point of the face, `across` going from 0 (left edge) to 1 (right edge). */
export function sliderFractionAt(across: number): number {
  if (!Number.isFinite(across)) throw new Error('Position du curseur non finie.');
  return clamp01((across - sliderTrack.start) / (sliderTrack.end - sliderTrack.start));
}

/** Horizontal offset from the face centre of the point showing `fraction`, for a face `faceWidth` wide. */
export function sliderFaceOffset(fraction: number, faceWidth: number): number {
  return (sliderTrack.start + clamp01(fraction) * (sliderTrack.end - sliderTrack.start) - 0.5) * faceWidth;
}

/** Whole value shown at `fraction` of the track. */
export function sliderValue(id: PanelSliderId, fraction: number): number {
  const { min, max, reversed } = panelSliders[id], f = clamp01(fraction);
  return Math.round(min + (reversed ? 1 - f : f) * (max - min));
}

/** Thumb position of `value` on the track. */
export function sliderFraction(id: PanelSliderId, value: number): number {
  const { min, max, reversed } = panelSliders[id], f = clamp01((value - min) / (max - min));
  return reversed ? 1 - f : f;
}
