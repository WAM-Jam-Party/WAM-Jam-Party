import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConcertDisplayRegistry } from '../../src/concerts/ConcertDisplayRegistry.ts';
test('screens created before a concert bind to its existing outputs and survive a replacement without duplicate consumers', () => {
    const registry = new ConcertDisplayRegistry(), items = [{}], attached = new Set();
    const sink = name => ({ attachDisplays(value) { assert.equal(value, items); const key = Symbol(name); attached.add(key);
        return () => attached.delete(key); } });
    const screenGone = registry.registerDisplays(items); assert.equal(attached.size, 0);
    const firstGone = registry.registerConcert(sink('first')); assert.equal(attached.size, 1);
    const secondGone = registry.registerConcert(sink('replacement')); assert.equal(attached.size, 1);
    firstGone(); assert.equal(attached.size, 1);
    secondGone(); assert.equal(attached.size, 0);
    registry.registerConcert(sink('later')); assert.equal(attached.size, 1);
    screenGone(); screenGone(); assert.equal(attached.size, 0);
});
test('an added screen follows the nearest assembly as it moves, without allocating another camera feed', () => {
    const registry = new ConcertDisplayRegistry(), items = [{}]; let x = 1, source;
    const sink = (name, cx) => ({ position: () => [cx, 0, 0], attachDisplays() { source = name; return () => { source = undefined; }; } });
    registry.registerConcert(sink('original', 0)); registry.registerConcert(sink('orbit', 30));
    registry.registerDisplays(items, () => [x, 0, 0]); assert.equal(source, 'original');
    x = 29; registry.refresh(); assert.equal(source, 'orbit');
    x = 2; registry.refresh(); assert.equal(source, 'original'); registry.dispose(); assert.equal(source, undefined);
});
