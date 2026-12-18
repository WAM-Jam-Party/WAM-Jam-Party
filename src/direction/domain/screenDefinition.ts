// Copied from the VirtualCam director (packages/stage-kit/src/domain/screens/screenDefinition.ts, integration-regie-decors 00c1506).
// Keep it identical to the original so both sides stay compatible: change it there first.
/** Video surface offset towards the audience (-Z), shared with the director's projection. */
export const screenSurfaceOffset = .24;
/** Concert screens: the three built-in ones, plus screens added by other code (régie, 16 December 2026). */
export const screenLimits = Object.freeze({ max: 6, maxId: 99 });
export interface ScreenDefinition {
  id: number;
  name: string;
  width: number;
  height: number;
  position: Readonly<{ x: number; y: number; z: number }>;
}

export function validateScreens(screens: readonly ScreenDefinition[]): void {
  const ids = new Set<number>();
  if (!screens.length || screens.length > screenLimits.max) throw new Error(`De 1 à ${screenLimits.max} écrans sont requis.`);
  for (const screen of screens) {
    if (!Number.isInteger(screen.id) || screen.id < 1 || screen.id > screenLimits.maxId || ids.has(screen.id)) throw new Error('Identifiant écran invalide ou dupliqué.');
    ids.add(screen.id);
    if (!screen.name.trim()) throw new Error('Chaque écran doit avoir un nom.');
    if (![screen.width, screen.height].every((value) => Number.isFinite(value) && value > 0)) throw new Error('Dimensions écran invalides.');
    if (Math.abs(screen.width / screen.height - 16 / 9) > 0.001) throw new Error('Le format écran doit être 16:9.');
    if (!Object.values(screen.position).every(Number.isFinite)) throw new Error('Position écran invalide.');
  }
}
