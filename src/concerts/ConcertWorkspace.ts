import type { Node3DInstance } from '../node3d/instance/Node3DInstance';
import type { Node3dManager } from '../app/node3d/Node3dManager';
import type { Serialization } from '../app/node3d/Serialization';
import { createConcertSnapshot, parseConcertFile, serializeConcertSnapshot } from './concertSnapshot';
import { CONCERT_KIND } from './catalog';

/** Reuses WAM's graph serialization; never saves engine objects or touches instruments. */
export class ConcertWorkspace {
    private busy = false;
    private disposed = false;
    private input?: HTMLInputElement;
    constructor(private nodes: Node3dManager, private serialization: Serialization,
        private showMessage: (message: string) => void) {
        nodes.builder.getShared().scene.onDisposeObservable.addOnce(() => this.dispose());
    }

    private current(): Node3DInstance | undefined {
        const concerts = [...this.nodes.getRegistry().nodes.entries()]
            .map(([, node]) => node).filter(node => node.self.kind === CONCERT_KIND);
        if (concerts.length > 1) throw new Error('Gardez un seul concert complet dans cette session avant de sauvegarder ou remplacer.');
        return concerts[0];
    }
    async save() {
        if (this.disposed) return;
        try {
            const node = this.current(); if (!node) throw new Error('Chargez d’abord un concert depuis Décors → Concerts.');
            const graph = this.serialization.save([node], false);
            graph.nodes[0].data.concert = await node.getState('concert');
            graph.nodes[0].data.position = await node.getState('position'); graph.nodes[0].data.locked = node.isLocked;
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
            const snapshot = parseConcertFile(text); const previous = this.current();
            const loaded = await this.serialization.load(snapshot.graph, undefined, node => { created.push(node); });
            if (this.disposed) throw new Error('Session fermée.');
            if (loaded.length !== 1) throw new Error('Le concert n’a pas pu être chargé.');
            if (previous) await previous.dispose(); created = [];
            this.showMessage('Concert chargé. Les instruments existants sont conservés.');
        } catch (error) {
            await Promise.all(created.map(node => node.dispose()));
            if (!this.disposed) this.showMessage(error instanceof Error ? error.message : 'Chargement impossible.');
        } finally { this.busy = false; }
    }
    dispose() { this.disposed = true; if (this.input) { this.input.onchange = null; this.input.remove(); this.input = undefined; } }
}
