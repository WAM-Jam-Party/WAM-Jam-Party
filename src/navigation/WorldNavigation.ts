import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

export const EYE_HEIGHT = 1.6;
export const BODY_RADIUS = .18;
// Current authored stairs rise .375 m. This is a maximum, not a rescaling of the person.
export const MAX_STEP = .4;
const EPS = .015;
const role = (mesh: AbstractMesh) => mesh.metadata?.navigation;
const walkable = (mesh: AbstractMesh) => mesh.name === 'ground' || role(mesh) === 'walkable';
const solid = (mesh: AbstractMesh) => walkable(mesh) || role(mesh) === 'obstacle' || mesh.name === 'wall';

/** Geometry adapter for WAM's existing keyboard, XR movement and teleport tool.
 * Queries actual transformed triangles, including invisible navigation colliders.
 * No camera, controller, synthetic floor or duplicated stage geometry is created.
 */
export class WorldNavigation {
    private meshes: AbstractMesh[] = [];
    constructor(private readonly scene: Scene) {}

    prepare() {
        this.meshes = this.scene.meshes.filter(mesh => !mesh.isDisposed() && mesh.isEnabled() && solid(mesh));
        for (const mesh of this.meshes) mesh.computeWorldMatrix(true);
    }

    private pick(ray: Ray, meshes = this.meshes, topOnly = false) {
        let closest: ReturnType<Ray['intersectsMesh']> | null = null;
        for (const mesh of meshes) {
            const hit = ray.intersectsMesh(mesh, false, topOnly ? (a, b, c) => {
                const normal = Vector3.Cross(a.subtract(b), c.subtract(b));
                return Vector3.TransformNormal(normal, mesh.getWorldMatrix()).normalize().y > .85;
            } : undefined);
            if (hit.hit && (!closest || hit.distance < closest.distance)) closest = hit;
        }
        return closest;
    }

    /** First solid hit ends the arc, even if it is a wall or an underside. */
    trace(from: Vector3, to: Vector3, eyeHeight: number) {
        const direction = to.subtract(from), length = direction.length();
        if (!length) return null;
        const hit = this.pick(new Ray(from, direction.scaleInPlace(1 / length), length));
        if (!hit?.pickedPoint) return null;
        hit.ray = null; // Read the outward normal, not a view-facing flipped normal.
        const point = hit.pickedPoint;
        return { point, valid: !!hit.pickedMesh && walkable(hit.pickedMesh) &&
            (hit.getNormal(true)?.y ?? 0) > .85 && this.canStand(point, eyeHeight) };
    }

    canStand(foot: Vector3, eyeHeight: number, stepClearance = 0): boolean {
        if (![foot.x, foot.y, foot.z, eyeHeight].every(Number.isFinite) || eyeHeight < .3 || eyeHeight > 3) return false;
        const candidates = this.meshes.filter(mesh => {
            const box = mesh.getBoundingInfo().boundingBox;
            return box.minimumWorld.x <= foot.x + BODY_RADIUS && box.maximumWorld.x >= foot.x - BODY_RADIUS &&
                box.minimumWorld.z <= foot.z + BODY_RADIUS && box.maximumWorld.z >= foot.z - BODY_RADIUS &&
                box.minimumWorld.y < foot.y + eyeHeight + .12 && box.maximumWorld.y > foot.y + .04;
        });
        for (const mesh of candidates) {
            const bottom = foot.y + .04 + (walkable(mesh) ? stepClearance : 0);
            const clearance = eyeHeight + .12 - (bottom - foot.y);
            // Centre + eight points around the standing body. Long rays also detect
            // a destination already INSIDE a closed cabinet/cylinder/person.
            for (let i = -1; i < 8; i++) {
                const x = foot.x + (i < 0 ? 0 : Math.cos(i * Math.PI / 4) * BODY_RADIUS);
                const z = foot.z + (i < 0 ? 0 : Math.sin(i * Math.PI / 4) * BODY_RADIUS);
                const origin = new Vector3(x, bottom, z);
                const hit = new Ray(origin, Vector3.Up(), 1000).intersectsMesh(mesh, false);
                if (!hit.hit) continue;
                if (hit.distance < clearance) return false;
                hit.ray = null;
                if (mesh.getBoundingInfo().boundingBox.intersectsPoint(origin) && (hit.getNormal(true)?.y ?? 0) > .001) return false;
            }
            for (const fraction of [.2, .6, 1]) for (let i = 0; i < 8; i++) {
                const ray = new Ray(new Vector3(foot.x, bottom + clearance * fraction, foot.z),
                    new Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4)), BODY_RADIUS);
                if (ray.intersectsMesh(mesh, true).hit) return false;
            }
        }
        return true;
    }

    support(x: number, z: number, currentY: number) {
        const ray = new Ray(new Vector3(x, currentY + MAX_STEP + EPS, z), Vector3.Down(), MAX_STEP * 2 + EPS * 2);
        // At an exact tread edge the side triangle may be returned before the
        // top at the same distance. Filter faces rather than getting stuck there.
        const hit = this.pick(ray, this.meshes.filter(walkable), true);
        if (!hit?.pickedPoint) return null;
        hit.ray = null;
        return (hit.getNormal(true)?.y ?? 0) > .85 ? hit.pickedPoint.y : null;
    }

    /** A configuration loaded underneath the player, or removed, changes their
     * support. Recover vertically once, without scaling or moving the scenery. */
    settle(foot: Vector3, eyeHeight = EYE_HEIGHT) {
        this.prepare();
        const hit = this.pick(new Ray(new Vector3(foot.x, foot.y + eyeHeight + MAX_STEP, foot.z),
            Vector3.Down(), eyeHeight + MAX_STEP + 30), this.meshes.filter(walkable), true);
        if (hit?.pickedPoint && this.canStand(hit.pickedPoint, eyeHeight)) return hit.pickedPoint;
        return foot;
    }

    /** Small steps prevent tunnelling; full-height sides and steep drops are blocked. */
    walk(foot: Vector3, displacement: Vector3, eyeHeight = EYE_HEIGHT) {
        this.prepare();
        const result = foot.clone(), distance = Math.hypot(displacement.x, displacement.z);
        const count = Math.max(1, Math.ceil(distance / .06));
        const dx = displacement.x / count, dz = displacement.z / count;
        for (let i = 0; i < count; i++) {
            // Sample 1 mm into the direction of travel: exported float32 tread
            // edges can otherwise alternate between the two coincident faces.
            const y = this.support(result.x + dx + Math.sign(dx) * .001,
                result.z + dz + Math.sign(dz) * .001, result.y);
            if (y === null) break;
            const next = new Vector3(result.x + dx, y, result.z + dz);
            if (!this.canStand(next, eyeHeight, MAX_STEP)) break;
            result.copyFrom(next);
        }
        return result;
    }
}

/** Eye position uses the support surface; XR callers supply measured head height. */
export function eyesOnSurface(foot: Vector3, eyeHeight = EYE_HEIGHT) {
    return new Vector3(foot.x, foot.y + eyeHeight, foot.z);
}
