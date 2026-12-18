import type { DecorVideoItem } from '@aya/stage-kit';
type Position = () => readonly number[];
type Sink = { attachDisplays(items: readonly DecorVideoItem[]): () => void; position?: Position; setTerrainDepthBias?(value: number): void };
/** Local session registry, owned by Node3DBuilder. Screens borrow an existing concert's three outputs. */
export class ConcertDisplayRegistry {
    private sinks = new Map<symbol, Sink>();
    private screens = new Set<{ items: readonly DecorVideoItem[]; position?: Position; sink?: Sink; detach?: () => void }>();
    private priorities = new Map<symbol, number>();
    refresh() {
        const candidates = [...this.sinks.values()].reverse().map(sink => ({ sink, position: sink.position?.() }));
        for (const screen of this.screens) {
            let next = candidates[0]?.sink;
            const position = screen.position?.();
            if (position) {
                let nearest = Infinity;
                for (const candidate of candidates) if (candidate.position) {
                    const distance = Math.hypot(candidate.position[0] - position[0], candidate.position[2] - position[2]);
                    if (distance < nearest) { nearest = distance; next = candidate.sink; }
                }
            }
            if (screen.sink === next) continue;
            screen.detach?.(); screen.sink = next; screen.detach = next?.attachDisplays(screen.items);
        }
    }
    registerConcert(sink: Sink) {
        const key = Symbol(); this.sinks.set(key, sink);
        const used = new Set(this.priorities.values()); let priority = 0; while (used.has(priority)) priority++;
        this.priorities.set(key, priority); sink.setTerrainDepthBias?.(priority); this.refresh();
        return () => { if (this.sinks.delete(key)) { this.priorities.delete(key); this.refresh(); } };
    }
    registerDisplays(items: readonly DecorVideoItem[], position?: Position) {
        const screen: { items: readonly DecorVideoItem[]; position?: Position; sink?: Sink; detach?: () => void } = { items, position };
        this.screens.add(screen); this.refresh();
        return () => { if (this.screens.delete(screen)) screen.detach?.(); };
    }
    dispose() { for (const screen of this.screens) screen.detach?.(); this.screens.clear(); this.sinks.clear(); this.priorities.clear(); }
}
