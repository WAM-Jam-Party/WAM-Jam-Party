import type * as B from "@babylonjs/core";
import type * as Y from "yjs";
import type { SessionRole } from "../app/role/SessionRole.ts";
import { DirectionNetwork } from "./DirectionNetwork.ts";
import { DirectionView } from "./DirectionView.ts";

/**
 * The direction of the session: the capture cameras and the screens of the VirtualCam director, shared by
 * everyone and changed by the director alone.
 *
 * Everyone sees the screens and the cameras. The director's interface (step 3) drives `network`; until then
 * the set up can be changed from the console, by the director only:
 * `(await import('/src/direction/DirectionSystem.ts')).DirectionSystem.getInstance().network.route([3], 4)`.
 */
export class DirectionSystem {
    private static _instance?: DirectionSystem

    readonly network: DirectionNetwork
    readonly view: DirectionView
    private readonly unsubscribe: () => void

    constructor(scene: B.Scene, doc: Y.Doc, role: SessionRole, groundHeight: number) {
        this.network = new DirectionNetwork(doc, role.isDirector)
        this.view = new DirectionView(scene, groundHeight)
        this.unsubscribe = this.network.subscribe(snapshot => this.view.show(snapshot))
        scene.onDisposeObservable.addOnce(() => this.dispose())
    }

    static initialize(...args: ConstructorParameters<typeof DirectionSystem>): DirectionSystem {
        this._instance?.dispose()
        return this._instance = new DirectionSystem(...args)
    }

    static getInstance(): DirectionSystem {
        if (!this._instance) throw new Error("DirectionSystem not initialized. Call initialize() first.")
        return this._instance
    }

    static hasInstance(): boolean {
        return !!this._instance
    }

    dispose(): void {
        this.unsubscribe()
        this.view.dispose()
        if (DirectionSystem._instance === this) DirectionSystem._instance = undefined
    }
}
