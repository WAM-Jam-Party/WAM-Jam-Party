import type { Node3DInstance } from '../node3d/instance/Node3DInstance';
import type { Node3dManager } from '../app/node3d/Node3dManager';
import type { Serialization } from '../app/node3d/Serialization';
import { createConcertSnapshot, parseConcertFile, serializeConcertSnapshot, isProjectDecorKind } from './concertSnapshot';
import { isConcertKind } from './catalog';
import { DECOR_CATALOG } from '../decors/catalog';

/** Reuses WAM's graph serialization; never saves engine objects or touches instruments. */
export class ConcertWorkspace {
    private busy = false;
    private disposed = false;
    private input?: HTMLInputElement;
    constructor(private nodes: Node3dManager, private serialization: Serialization,
        private showMessage: (message: string) => void) {
        nodes.builder.getShared().scene.onDisposeObservable.addOnce(() => this.dispose());
    }

    private projectNodes() {
        return [...this.nodes.getRegistry().nodes.entries()].map(([, node]) => node).filter(node => isProjectDecorKind(node.self.kind));
    }
    async save() {
        if (this.disposed) return;
        if (this.busy) { this.showMessage('Attendez la fin du chargement.'); return; }
        try {
            const nodes = this.projectNodes(); if (!nodes.length) throw new Error('Ajoutez d’abord un élément depuis le catalogue Décors.');
            const graph = this.serialization.save(nodes, false);
            await Promise.all(nodes.map(async (item, index) => {
                const data = graph.nodes[index].data;
                if (isConcertKind(item.self.kind)) data.concert = await item.getState('concert');
                else if (DECOR_CATALOG.some(entry => entry.kind === item.self.kind)) data.decor = await item.getState('decor');
                data.position = await item.getState('position'); data.locked = item.isLocked;
            }));
            if (this.disposed) return;
            const snapshot = createConcertSnapshot(graph), text = serializeConcertSnapshot(snapshot);
            const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
            const link = document.createElement('a'); link.href = url;
            link.download = (snapshot.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'concert') + '.wam-concert.json';
            document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.showMessage('Concert sauvegardé : décors, caméras, lumières et affectations.');
        } catch (error) { if (!this.disposed) this.showMessage(error instanceof Error ? error.message : 'Sauvegarde impossible.'); }
    }
    open() {
        if (this.busy || this.disposed) return;
        this.input ??= Object.assign(document.createElement('input'), { id: 'wam-concert-file', type: 'file', accept: '.json,application/json', hidden: true });
        if (!this.input.isConnected) document.body.append(this.input);
        this.input.value = '';
        this.input.onchange = () => {
            const file = this.input?.files?.[0];
            if (file) void file.text().then(text => this.loadText(text)).catch(() => {
                if (!this.disposed) this.showMessage('Lecture du fichier impossible.');
            });
        };
        this.input.click();
    }
    async loadText(text: string) {
        if (this.busy || this.disposed) return;
        let created: Node3DInstance[] = [];
        this.busy = true;
        try {
            const snapshot = parseConcertFile(text); const previous = this.projectNodes();
            const loaded = await this.serialization.load(snapshot.graph, undefined, node => { created.push(node); });
            if (this.disposed) throw new Error('Session fermée.');
            if (loaded.length !== snapshot.graph.nodes.length) throw new Error('Le concert n’a pas pu être chargé.');
            await Promise.all(previous.map(node => node.dispose())); created = [];
            this.showMessage('Concert chargé. Les instruments existants sont conservés.');
        } catch (error) {
            await Promise.all(created.map(node => node.dispose()));
            if (!this.disposed) this.showMessage(error instanceof Error ? error.message : 'Chargement impossible.');
        } finally { this.busy = false; }
    }
    dispose() { this.disposed = true; if (this.input) { this.input.onchange = null; this.input.remove(); this.input = undefined; } }
}
