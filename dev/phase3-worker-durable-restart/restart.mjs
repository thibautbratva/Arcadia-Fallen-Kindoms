import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {SqliteStore} from '../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../phase3-orchestrator/src/orchestrator.mts';

const [action,input,code,host,artifact]=process.argv.slice(2);
const file=path.resolve(input), root=path.join(import.meta.dirname,'build'), dir=path.dirname(file);
assert.equal(path.dirname(dir),root);assert.ok(/^recipe-[\w-]+$/.test(path.basename(dir)));assert.equal(path.basename(file),'orchestrator.sqlite');
assert.equal(await fs.realpath(file),file);
assert.equal(code,'FK7KQ2');assert.match(host,/^[a-f0-9-]{36}$/);assert.match(artifact,/^[a-f0-9-]{36}$/);
const db=new DatabaseSync(file);
try{
 const queue=new Orchestrator(new SqliteStore(db),Date.now,()=>true), slot='fk-1';
 const g=queue.game(code);assert.equal(g.checkpoint,artifact);assert.equal(g.host,host);
 if(action==='resume'){
  assert.equal(g.phase,'PAUSED');assert.equal(queue.lease(slot),null);
  queue.resume(code,host);const lease=queue.tryAssign();
  assert.deepEqual(lease,{code,slot,generation:2});assert.equal(queue.work(slot).checkpoint,artifact);
  assert.throws(()=>queue.prepared({code,slot,generation:1}),/stale lease/);
  assert.equal(queue.work(slot).action,'PREPARE');
  console.log('DURABLE_ORCHESTRATOR_RESTART_PASS paused artifact persists; resumed in fresh Node PID '+process.pid+'; old generation refused');
 }else{
  assert.equal(action,'inspect');assert.equal(g.phase,'RUNNING');
  assert.deepEqual(queue.lease(slot),{code,slot,generation:2});
  assert.equal(queue.work(slot),null);
  console.log('DURABLE_ORCHESTRATOR_FINAL_READ_PASS persisted RUNNING generation 2 in fresh Node PID '+process.pid);
 }
}finally{db.close();}