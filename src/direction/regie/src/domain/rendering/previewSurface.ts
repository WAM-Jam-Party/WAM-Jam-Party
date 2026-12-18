export interface ViewRect { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

/** Distance of the camera preview surface in front of the observer (beyond its 0.1 m near plane). */
export const previewSurfaceDistance = 1;

/**
 * Plane in the observer's space covering exactly the screen rectangle `rect` of the canvas `canvas` (CSS pixels,
 * same origin), for a vertical field of view `fov` in radians. Null when nothing can be shown.
 */
export function previewSurfacePlacement(rect: ViewRect, canvas: ViewRect, fov: number, distance = previewSurfaceDistance): { readonly position: readonly [number, number, number]; readonly width: number; readonly height: number } | null {
  const values = [rect.left, rect.top, rect.width, rect.height, canvas.left, canvas.top, canvas.width, canvas.height, fov, distance];
  if (!values.every(Number.isFinite) || canvas.width <= 0 || canvas.height <= 0 || rect.width <= 0 || rect.height <= 0 || fov <= 0 || fov >= Math.PI || distance <= 0) return null;
  const half = distance * Math.tan(fov / 2), aspect = canvas.width / canvas.height;
  const cx = (rect.left - canvas.left + rect.width / 2) / canvas.width * 2 - 1;
  const cy = 1 - (rect.top - canvas.top + rect.height / 2) / canvas.height * 2;
  return { position: [cx * half * aspect, cy * half, distance], width: rect.width / canvas.width * 2 * half * aspect, height: rect.height / canvas.height * 2 * half };
}
