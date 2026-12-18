import { screenLimits } from '../direction/screenRouting';
import type { ScreenId } from '../direction/screenRouting';

/**
 * Screens added by other code (16 December 2026). A mesh becomes a concert screen as soon as its metadata
 * marks it as a video surface, like the three built-in screens: `{ category: 'video-surface' }`, optionally
 * with `screenId` (wanted number) and `screenName` (name shown on the panel).
 * Decor screens (`theme: 'decors'`, Aya's workshop) are excluded: they share the three programme outputs
 * through their own video channel (tutor's rule "keep three video outputs").
 */
export interface AddedScreenMark { readonly id: number | null; readonly name: string | null }

export function addedScreenMark(metadata: unknown): AddedScreenMark | null {
  if (typeof metadata !== 'object' || metadata === null) return null;
  const data = metadata as { category?: unknown; theme?: unknown; screenId?: unknown; screenName?: unknown };
  if (data.category !== 'video-surface' || data.theme === 'decors') return null;
  const id = typeof data.screenId === 'number' && Number.isInteger(data.screenId) ? data.screenId : null;
  const name = typeof data.screenName === 'string' && data.screenName.trim() ? data.screenName.trim() : null;
  return Object.freeze({ id, name });
}

/** The wanted number when it is free and valid, otherwise the smallest free one. */
export function nextScreenId(used: readonly ScreenId[], wanted: number | null = null): ScreenId {
  if (used.length >= screenLimits.max) throw new Error(`${screenLimits.max} écrans au plus.`);
  if (wanted !== null && Number.isInteger(wanted) && wanted >= 1 && wanted <= screenLimits.maxId && !used.includes(wanted)) return wanted;
  let id = 1;
  while (used.includes(id)) id++;
  return id;
}

/** Name shown on the panel key, under the screen number: at most 12 characters, in capitals. */
export function screenKeyName(id: ScreenId, name: string | null | undefined): string {
  const text = (name ?? '').trim() || `ÉCRAN ${id}`;
  return text.toLocaleUpperCase('fr').slice(0, 12);
}
