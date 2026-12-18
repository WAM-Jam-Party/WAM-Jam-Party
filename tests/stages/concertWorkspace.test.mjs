import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ConcertWorkspace } from '../../src/concerts/ConcertWorkspace.ts';
const text = await readFile(new URL('../../public/assets/concerts/concert-1.json', import.meta.url), 'utf8');

function fixture(loader) {
    const nodes = new Map(), messages = [];
    const make = (id, kind = 'aya-concert-1') => {
        const node = { self: { kind }, disposed: false, async dispose() { this.disposed = true; nodes.delete(id); } };
        nodes.set(id, node); return node;
    };
    const original = make('old'), instrument = make('instrument', 'notesbox');
    const manager = { getRegistry: () => ({ nodes }), builder: { getShared: () => ({ scene: { onDisposeObservable: { addOnce() {} } } }) } };
    let calls = 0;
    const serialization = { async load(graph, _, created) { calls++; return loader({ graph, created, make }); } };
    return { workspace: new ConcertWorkspace(manager, serialization, message => messages.push(message)), nodes, messages, original, instrument, make, calls: () => calls };
}
test('invalid input preserves the current concert and instruments without invoking graph loading', async () => {
    const f = fixture(() => { throw new Error('must not run'); });
    await f.workspace.loadText('broken'); assert.equal(f.calls(), 0);
    assert.equal(f.original.disposed, false); assert.equal(f.instrument.disposed, false); assert.equal(f.nodes.size, 2);
});
test('loading a complete project also replaces the old catalogue additions while retaining musical instruments', async () => {
    const f = fixture(({ created, make }) => { const concert = make('new'); created(concert); return [concert]; });
    const oldScreen = f.make('old-screen', 'aya-decor-screen');
    await f.workspace.loadText(text);
    assert.equal(oldScreen.disposed, true); assert.equal(f.instrument.disposed, false);
    assert.deepEqual([...f.nodes.keys()].sort(), ['instrument', 'new']);
});
test('a successfully loaded concert replaces only the previous concert after the native loader has finished', async () => {
    const f = fixture(({ graph, created, make }) => {
        assert.equal(graph.nodes.length, 1); const next = make('new'); created(next); return [next];
    });
    await f.workspace.loadText(text); assert.equal(f.calls(), 1); assert.equal(f.original.disposed, true);
    assert.equal(f.instrument.disposed, false); assert.equal(f.nodes.size, 2); assert.ok(f.nodes.has('new'));
});
test('an error after partial native creation releases only that import and keeps the previous concert', async () => {
    const f = fixture(({ created, make }) => { created(make('partial')); throw new Error('render failed'); });
    await f.workspace.loadText(text); assert.equal(f.original.disposed, false); assert.equal(f.instrument.disposed, false);
    assert.equal(f.nodes.size, 2); assert.ok(!f.nodes.has('partial')); assert.equal(f.messages.at(-1), 'render failed');
});
test('closing the session during a load cancels the replacement and releases the pending import', async () => {
    let finish;
    const f = fixture(({ created, make }) => new Promise(resolve => { const next = make('pending'); created(next); finish = () => resolve([next]); }));
    const pending = f.workspace.loadText(text); await Promise.resolve();
    f.workspace.dispose(); finish(); await pending;
    assert.equal(f.original.disposed, false); assert.equal(f.instrument.disposed, false); assert.equal(f.nodes.size, 2);
    assert.equal(f.messages.length, 0);
});
