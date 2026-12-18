import { TransitionOperation } from "./regie/src/application/commands/transitionOperation.ts";
import type { RoutingTable } from "./regie/src/domain/direction/screenRouting.ts";
import type { FeedQuality } from "./regie/src/domain/rendering/feedQuality.ts";
import type { DirectionNetwork, Passage } from "./DirectionNetwork.ts";
import type { DirectionScreens } from "./DirectionScreens.ts";

/**
 * Plays on this participant's screens what the director puts on air: the passages, with the passage engine of
 * the VirtualCam director (TransitionOperation), the routing once they end, and the video quality.
 *
 * A passage starts here when it reaches this participant, and lasts as long as on the director's screens. One
 * that ended before this participant arrived is not played: its routing is simply shown.
 *
 * One thing at a time on the screens, in order; a cancellation does not wait its turn, it stops the passage.
 */
export class DirectionFollower {
    private readonly operation: TransitionOperation
    private readonly unsubscribe: () => void
    private queue: Promise<void> = Promise.resolve()
    /** The last passage started here, or found ended on arrival. */
    private started: string | null
    private playing: string | null = null
    /** What the screens show here, routing and quality, once settled. */
    private applied = ""
    private settling = false
    private disposed = false

    constructor(private readonly network: DirectionNetwork, private readonly screens: DirectionScreens, private readonly quality: () => FeedQuality = () => network.quality()) {
        this.operation = new TransitionOperation(screens.renderer, screens.driver)
        const passage = network.passage()
        this.started = passage?.state === "running" ? null : passage?.id ?? null
        this.unsubscribe = network.subscribe(() => this.sync())
    }

    /** Resolves once everything received so far is on the screens. */
    settled(): Promise<void> {
        return this.queue
    }

    /** What the screens are doing here: `playing` during a passage. */
    state(): { playing: string | null, phase: string } {
        return { playing: this.playing, phase: this.operation.snapshot().phase }
    }

    dispose(): void {
        if (this.disposed) return
        this.disposed = true
        this.unsubscribe()
        // The screens stay as they are: the director's console takes them over
        this.operation.cancel()
    }

    private sync(): void {
        if (this.disposed) return
        const passage = this.network.passage()
        if (passage && passage.id === this.playing && passage.state === "cancelled") this.operation.cancel()
        if (passage && passage.state === "running" && passage.id !== this.started) {
            this.started = passage.id
            this.enqueue(() => this.play(passage))
        }
        if (!this.settling) {
            this.settling = true
            this.enqueue(() => { this.settling = false; return this.settle() })
        }
    }

    private enqueue(task: () => Promise<void>): void {
        this.queue = this.queue.then(() => this.disposed ? undefined : task()).catch(error => console.warn("[direction] screens:", error))
    }

    private async play(passage: Passage): Promise<void> {
        // Ended while waiting its turn: its routing is shown by the settling that follows
        if (this.network.passage()?.id === passage.id && this.network.passage()?.state !== "running") return
        this.playing = passage.id
        try {
            await this.operation.execute(passage.plan)
            this.applied = ""
        } catch { this.applied = "" } finally { this.playing = null }
    }

    /** Brings the screens to the routing and quality of the session, unless they already show them. */
    private async settle(): Promise<void> {
        const quality = this.quality()
        const routing: RoutingTable = this.network.snapshot().routing
        const key = JSON.stringify([quality, routing])
        if (key === this.applied) return
        // Nothing happens when the quality is already the one shown
        await this.screens.renderer.setQuality(quality)
        const prepared = await this.screens.renderer.prepare(routing)
        try {
            await prepared.commit()
            prepared.complete()
            this.applied = key
        } catch (error) { prepared.rollback(); throw error }
    }
}
