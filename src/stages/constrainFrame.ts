import type { Node3DGUIContext } from '../node3d/Node3DGUIContext';
import type { Node3DFrame } from '../node3d/Node3DHandle';
/** Constraint on WAM's native frame; no replacement movement or controller code. */
export function uprightFrame(B: Node3DGUIContext['babylon'], frame: Node3DFrame, y = frame.position.y): Partial<Node3DFrame> | null {
    const rotation = B.Quaternion.FromEulerAngles(0, frame.rotation.toEulerAngles().y, 0);
    if (Math.abs(frame.position.y - y) < 1e-4 && Math.abs(B.Quaternion.Dot(rotation, frame.rotation)) > .999999) return null;
    return { position: new B.Vector3(frame.position.x, y, frame.position.z), rotation };
}
