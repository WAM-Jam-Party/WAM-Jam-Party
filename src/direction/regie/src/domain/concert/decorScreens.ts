import type { DecorObject } from '../../../packages/stage-kit/src/domain/decors/decorDocument';
import { videoChannel } from '../../../packages/stage-kit/src/domain/decors/videoChannel';
import { screenLimits } from '../direction/screenRouting';

/** Flat or cylindrical screen of a decor. */
export const isDecorScreen = (object: Pick<DecorObject, 'kind'>) => object.kind === 'screen' || object.kind === 'cylinder_screen';

/**
 * Screen of the panel shown by each decor screen (17 December 2026, user's choice « tous indépendants »).
 * Video screens are numbered 1, 2, 3… in the decor's order, each with its own key and route on the panel;
 * `0` = colour or texture only (`videoChannel: 0`), or a video screen beyond the six screens of the régie.
 * `screens` lists the decor's screen objects, in order.
 */
export function decorScreenSlots(screens: readonly DecorObject[]): number[] {
  let slot = 0;
  return screens.map((object, index) => (videoChannel(object, index) === 0 || slot >= screenLimits.max ? 0 : ++slot));
}
