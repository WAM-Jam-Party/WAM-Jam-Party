import type { Node3DContext } from '../node3d/Node3DContext';
import type { Node3DFrame } from '../node3d/Node3DHandle';
export function bindFrameConstraint(context: Node3DContext, constrain: (frame: Node3DFrame) => Partial<Node3DFrame> | null) {
    let correcting = false;
    const apply = () => {
        if (correcting) return;
        const next = constrain(context.self.getFrame()); if (!next) return;
        correcting = true; try { context.self.setFrame(next); } finally { correcting = false; }
    };
    context.observe(context.self.onMove, apply); context.observe(context.self.onRelease, apply); apply();
}
