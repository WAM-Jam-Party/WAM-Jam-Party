import { validateConcertEnvironmentAsset, parseConcertEnvironmentAsset, createConcertEnvironmentAsset,
    parseProjectDocument, projectToStageAsset, type ConcertEnvironmentAsset } from '@aya/stage-kit';
import { CONCERT_KIND } from './catalog';
import type { Node3DGraphDescription } from '../network/Node3DNetwork';

export interface ConcertSnapshot {
    format: 'wam-concert-project'; version: 1; name: string; graph: Node3DGraphDescription;
}
const tuple = (value: unknown, length: number, bound: number): number[] => {
    if (!Array.isArray(value) || value.length !== length || value.some(n => !Number.isFinite(n) || Math.abs(n) > bound)) {
        throw new Error('Pose de concert invalide.');
    }
    return value.map(number => number || 0);
};

/** Only this known concert kind is accepted. A file cannot import executable/external node kinds. */
export function createConcertSnapshot(value: unknown): ConcertSnapshot {
    const graph = value as Node3DGraphDescription;
    if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length !== 1 ||
        !Array.isArray(graph.connections) || graph.connections.length) throw new Error('Un projet doit contenir un concert complet.');
    const node = graph.nodes[0];
    if (!node || node.kind !== CONCERT_KIND || !node.data || typeof node.data !== 'object') throw new Error('Type de concert non autorisé.');
    const concert = validateConcertEnvironmentAsset(node.data.concert);
    const position = tuple(node.position, 3, 1000), rotation = tuple(node.rotation, 4, 1.00001);
    if (Math.abs(Math.hypot(...rotation) - 1) > 1e-5) throw new Error('Orientation de concert invalide.');
    const savedFrame = node.data.position;
    if (savedFrame !== undefined && (!savedFrame || typeof savedFrame !== 'object' || Array.isArray(savedFrame))) throw new Error('Pose de concert invalide.');
    const scale = savedFrame && typeof savedFrame === 'object' && !Array.isArray(savedFrame) ? savedFrame.scale ?? 1 : 1;
    if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < .1 || scale > 5) throw new Error('Taille de concert invalide.');
    if (node.data.locked !== undefined && typeof node.data.locked !== 'boolean') throw new Error('Verrouillage de concert invalide.');
    return { format: 'wam-concert-project', version: 1, name: concert.stage.name,
        graph: { nodes: [{ kind: CONCERT_KIND, position, rotation,
            data: { concert: JSON.parse(JSON.stringify(concert)), position: { position: [...position], rotation: [...rotation], scale }, locked: node.data.locked ?? false } }], connections: [] } };
}

export function snapshotFromEnvironment(concert: ConcertEnvironmentAsset, position = [0, 0, 0], rotation = [0, 0, 0, 1]): ConcertSnapshot {
    return createConcertSnapshot({ nodes: [{ kind: CONCERT_KIND, position, rotation, data: { concert } }], connections: [] });
}

export function parseConcertFile(text: string): ConcertSnapshot {
    if (text.length > 8_500_000) throw new Error('Fichier de concert trop volumineux.');
    const value = JSON.parse(text);
    if (value?.format === 'wam-concert-project') {
        if (value.version !== 1) throw new Error('Version de projet WAM non prise en charge.');
        return createConcertSnapshot(value.graph);
    }
    if (value?.format === 'aya-concert-environment') return snapshotFromEnvironment(parseConcertEnvironmentAsset(text));
    if (value?.format === 'aya-concert-project' || value?.format === 'aya-decors') {
        // Legacy editor projects have no authored cameras: use the documented director presets.
        return snapshotFromEnvironment(createConcertEnvironmentAsset(projectToStageAsset(parseProjectDocument(text))));
    }
    throw new Error('Fichier de concert inconnu.');
}

export function serializeConcertSnapshot(value: ConcertSnapshot): string {
    return JSON.stringify(createConcertSnapshot(value.graph), null, 2);
}
