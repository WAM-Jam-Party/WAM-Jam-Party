import type * as B from "@babylonjs/core";
import type { StageAsset } from "../regie/packages/stage-kit/src/stageAsset.ts";
import { createDecorVideoOutputs } from "../regie/src/infrastructure/babylon/rendering/createDecorVideoOutputs.ts";
import type { ScreenId } from "../regie/src/domain/direction/screenRouting.ts";
import type { DirectionView } from "../DirectionView.ts";
import { renderDecor } from "./renderDecor.ts";

/** Screens of the session whose output a screen of the decor can show: those of the director's concert. */
const OUTPUTS: readonly ScreenId[] = [1, 2, 3]
/** Metres between the floor of WAM's world and the deck of the decor, which stand at the same height. */
const DECK_LIFT = 0.02

/**
 * The decor of the stage, in everyone's world, as the director's runtime shows it: built from the `wam-stage`
 * document of the decor workshop, set in the director's stage, its video screens showing what is on air.
 *
 * Video screen n of the decor shows screen n of the session (createDecorVideoOutputs, the director's own): the same
 * picture, transitions included, with no new feed. The giant screen it stands for leaves the world while the decor
 * shows it. Screens beyond the third keep their decor look, as do the screens of colour or texture only.
 *
 * The decor is scenery: nothing in it takes WAM's pointers. It is filmed by the cameras, its video screens aside, as
 * the giant screens are (isFilmedInWam).
 */
export class DirectionDecor {
    private shown = ""
    private current: ReturnType<typeof renderDecor> | null = null
    private readonly outputs: ReturnType<typeof createDecorVideoOutputs>
    /** Why the last decor could not be built, for the director. */
    error: string | null = null

    constructor(private readonly scene: B.Scene, private readonly view: DirectionView) {
        this.outputs = createDecorVideoOutputs(scene, new Map(OUTPUTS.map(id => [id, () => view.screenMaterial(id)])))
    }

    /** Shows `decor`, known by `key` (its text), or none; built again only when the key changes. */
    show(decor: StageAsset | null, key: string): void {
        if (key === this.shown) return
        this.shown = key
        this.clear()
        if (!decor) return
        try {
            const built = this.current = renderDecor(this.scene, decor)
            // The workshop's coordinates are the director's: the decor stands in the director's stage
            built.root.parent = this.view.stage
            built.root.position.fromArray(decor.origin ?? [0, 0, 10])
            // Its deck is the floor of WAM's world: a little above it, so that the two do not flicker into each other
            built.root.position.y += DECK_LIFT
            for (const mesh of built.root.getChildMeshes()) mesh.isPickable = false
            this.outputs.sync(built.screens)
            const shown = this.outputs.channels().map(screen => screen.channel).filter((channel): channel is ScreenId => OUTPUTS.includes(channel as ScreenId))
            this.view.setScreensReplaced(shown)
        } catch (error) {
            this.clear()
            this.error = error instanceof Error ? error.message : "Décor impossible à afficher."
        }
    }

    /** The screens of the decor and the output each one shows (0: none), for checks. */
    screens(): { id: string, channel: number }[] {
        return this.outputs.channels().map(({ id, channel }) => ({ id, channel }))
    }

    /** The root of the decor in the world, null when there is none. */
    get root(): B.TransformNode | null {
        return this.current?.root ?? null
    }

    dispose(): void {
        this.clear()
        this.outputs.dispose()
    }

    private clear(): void {
        this.error = null
        this.outputs.sync([])
        this.view.setScreensReplaced([])
        this.current?.dispose()
        this.current = null
    }
}
