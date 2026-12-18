import { validateStageAsset, type StageAsset } from './stageAsset';
import { validateCamera, cloneCamera, type CameraDefinition } from './domain/cameras/cameraDefinition';
import { createCameraPresets } from './domain/cameras/cameraPresets';
import { MAX_ASSET_BYTES } from './domain/decors/textureDefinition';

export type ConcertRouting = [number | null, number | null, number | null];
/** One authored environment; WAM's own graph stores its instance pose separately. */
export interface ConcertEnvironmentAsset {
    format: 'aya-concert-environment'; version: 1;
    stage: StageAsset;
    cameras: CameraDefinition[];
    routing: ConcertRouting;
}

export function validateConcertRouting(value: unknown, cameraIds: ReadonlySet<number>): ConcertRouting {
    if (!Array.isArray(value) || value.length !== 3 ||
        value.some(id => id !== null && (!Number.isInteger(id) || !cameraIds.has(id)))) {
        throw new Error('Affectation caméra/écran invalide.');
    }
    return [...value] as ConcertRouting;
}

export function validateConcertEnvironmentAsset(value: unknown): ConcertEnvironmentAsset {
    const asset = value as ConcertEnvironmentAsset;
    if (!asset || asset.format !== 'aya-concert-environment' || asset.version !== 1) {
        throw new Error('Format ou version de concert non pris en charge.');
    }
    const stage = validateStageAsset(asset.stage);
    if (stage.version !== 2 || stage.kind !== 'stage') throw new Error('Le concert doit contenir une stage complète.');
    if (!Array.isArray(asset.cameras) || asset.cameras.length < 1 || asset.cameras.length > 18) {
        throw new Error('Le concert doit contenir de 1 à 18 caméras.');
    }
    const ids = new Set<number>();
    const cameras = asset.cameras.map(camera => {
        if (!camera || typeof camera !== 'object' || typeof camera.name !== 'string' ||
            camera.name.length > 80 || !camera.pose || !Array.isArray(camera.pose.position) || !Array.isArray(camera.pose.rotation)) {
            throw new Error('Caméra de concert invalide.');
        }
        validateCamera(camera);
        if (ids.has(camera.id)) throw new Error('Identifiant caméra dupliqué.');
        ids.add(camera.id);
        const copy = cloneCamera(camera);
        // JSON has one zero representation; canonicalise before saving so the
        // in-memory contract also survives a byte-for-byte data round trip.
        const [x, y, z] = copy.pose.position, [qx, qy, qz, qw] = copy.pose.rotation;
        copy.pose = { position: [x || 0, y || 0, z || 0], rotation: [qx || 0, qy || 0, qz || 0, qw || 0] };
        return copy;
    });
    return { format: 'aya-concert-environment', version: 1, stage, cameras,
        routing: validateConcertRouting(asset.routing, ids) };
}

export function createConcertEnvironmentAsset(stage: StageAsset, cameras = createCameraPresets()): ConcertEnvironmentAsset {
    const ids = cameras.map(camera => camera.id);
    return validateConcertEnvironmentAsset({ format: 'aya-concert-environment', version: 1, stage, cameras,
        routing: [ids[0], ids[1] ?? ids[0], ids[2] ?? ids[0]] });
}

export function parseConcertEnvironmentAsset(text: string): ConcertEnvironmentAsset {
    if (text.length > MAX_ASSET_BYTES) throw new Error('Concert trop volumineux.');
    return validateConcertEnvironmentAsset(JSON.parse(text));
}

export function serializeConcertEnvironmentAsset(asset: ConcertEnvironmentAsset): string {
    return JSON.stringify(validateConcertEnvironmentAsset(asset), null, 2);
}
