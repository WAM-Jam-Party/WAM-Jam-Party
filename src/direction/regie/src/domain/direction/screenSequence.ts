import { defaultScreenIds } from './screenRouting';
import type { ScreenId } from './screenRouting';

/**
 * Orders offered for the screens present: every rotation of the ascending order, starting with the last screen,
 * then every rotation of the descending order. For the three built-in screens these are all six permutations,
 * with the initial Centre → Gauche → Droite first.
 */
export function screenOrderPresetsFor(ids: readonly ScreenId[]): readonly (readonly ScreenId[])[] {
  const ascending = [...new Set(ids)].sort((a, b) => a - b), count = ascending.length;
  if (!count) return Object.freeze([]);
  const rotations = (order: readonly ScreenId[]) => order.map((_, start) => Object.freeze(order.map((__, i) => order[(start + i) % count])));
  const up = rotations([ascending[count - 1], ...ascending.slice(0, -1)]);
  const down = rotations([...ascending].reverse());
  const seen = new Set<string>();
  return Object.freeze([...up, ...down].filter((order) => !seen.has(order.join()) && !!seen.add(order.join())));
}

export const screenOrderPresets: readonly (readonly ScreenId[])[] = screenOrderPresetsFor(defaultScreenIds);

/**
 * The order applied to the screens present: chosen screens in their chosen order, screens that are gone removed,
 * screens added since then appended in ascending order.
 */
export function screenOrderFor(order: readonly ScreenId[], ids: readonly ScreenId[]): ScreenId[] {
  const present = new Set(ids), kept = order.filter((id) => present.has(id));
  return [...kept, ...[...present].filter((id) => !kept.includes(id)).sort((a, b) => a - b)];
}

export function nextScreenOrder(current: readonly ScreenId[], ids: readonly ScreenId[] = defaultScreenIds): readonly ScreenId[] {
  const presets = screenOrderPresetsFor(ids), effective = screenOrderFor(current, ids);
  const index = presets.findIndex((order) => order.every((screen, i) => screen === effective[i]));
  return presets[(index + 1) % presets.length];
}
