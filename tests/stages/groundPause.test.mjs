import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGroundPause} from '../../src/concerts/createGroundPause.ts';
test('complete concerts suppress the animated floor through overlapping imports, then restore its original state',()=>{
    let enabled=true;const gate=createGroundPause(()=>({isEnabled:()=>enabled,setEnabled:v=>{enabled=v;}}));
    const first=gate.acquire(), replacement=gate.acquire();assert.equal(enabled,false);assert.equal(gate.paused(),true);
    first();first();assert.equal(enabled,false);replacement();assert.equal(enabled,true);assert.equal(gate.paused(),false);
    enabled=false;const release=gate.acquire();release();assert.equal(enabled,false);
});
