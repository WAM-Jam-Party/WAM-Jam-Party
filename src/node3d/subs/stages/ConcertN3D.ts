import type { Node3D, Node3DFactory } from '../../Node3D';
import type { Node3DContext } from '../../Node3DContext';
import type { Node3DGUIContext } from '../../Node3DGUIContext';
import type { createConcertGui } from '../../../concerts/createConcertGui';
import { bindFrameConstraint } from '../../../stages/bindFrameConstraint';

type ConcertGUI = ReturnType<typeof createConcertGui>;
export function concertNodeFactory(metadata: { label: string; description: string },
    createGUI: (context: Node3DGUIContext) => Promise<ConcertGUI>, groundHeight: number): Node3DFactory<ConcertGUI, Node3D> {
    return { ...metadata, tags: ['decor', 'concert'], createGUI,
        async create(context, gui) { return new ConcertNode(context, gui, groundHeight); },
    };
}

class ConcertNode implements Node3D {
    private buttons: string[] = [];
    constructor(private context: Node3DContext, private gui: ConcertGUI, private groundHeight: number) {
        context.addToBoundingBox(gui.boundsMesh); this.bindControls();
        gui.onChange = () => context.notifyStateChange('concert');
        bindFrameConstraint(context, frame => gui.groundedFrame(frame, groundHeight));
    }
    private bindControls() {
        this.buttons.forEach(id => this.context.removeButton(id)); this.buttons = [];
        for (const control of this.gui.controls) { this.context.createButton(control); this.buttons.push(control.id); }
    }
    async setState(key: string, value: unknown) {
        if (key !== 'concert') return;
        const previous = this.gui.boundsMesh;
        if (this.gui.restore(value)) {
            this.context.addToBoundingBox(this.gui.boundsMesh); this.context.removeFromBoundingBox(previous); this.bindControls();
        }
    }
    async getState(key: string) { if (key === 'concert') return JSON.parse(JSON.stringify(this.gui.getAsset())); }
    getStateKeys() { return ['concert']; }
    async dispose() { this.gui.onChange = () => {}; }
}
