import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate} from './catalog.mjs';
const catalog=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url)));
test('four seed candidates per exact supported version',()=>assert.equal(validate(catalog),true));
for(const [name,mutate] of Object.entries({
 duplicateId:d=>{d.maps[1].id=d.maps[0].id},
 duplicateSeed:d=>{d.maps[1].seed=d.maps[0].seed},
 overflow:d=>{d.maps[0].seed='9223372036854775808'},
 wrongVersion:d=>{d.maps[0].version='1.8.8'},
 coverage:d=>{d.maps[0].version='1.8.9';d.maps[0].id='other'},
 invalidBorder:d=>{d.maps[0].radius=29999985},
 invalidTeams:d=>{d.maps[0].teams=5},
 falsePlayable:d=>{d.maps[0].status='validated'},
})){test(name,()=>{const d=structuredClone(catalog);mutate(d);assert.throws(()=>validate(d));});}