import test from 'node:test';
import assert from 'node:assert/strict';
import {Orchestrator, MemoryStore} from '../src/orchestrator.mts';

const players = [1,2,3].map(i=>`10000000-0000-4000-8000-00000000000${i}`);
const host=players[0];
function rig(){
  let now=1000;
  const store=new MemoryStore(2);
  const make=()=>new Orchestrator(store,()=>now,()=>true);
  let q=make();
  q.book({code:'CRASH1',host,players,paid:true,version:'26.3',map:'test',durationMs:6*3600_000});
  let lease=q.tryAssign()!;
  q.prepared(lease);q.ready(lease);q.join(lease,host);q.start(lease,host);q.recordCheckpoint(lease,'save');
  return {
    crashAfter(ms:number){ now+=ms; q.crash(lease); },
    recover(){lease=q.lease('fk-1')!;q.recovered(lease);q.join(lease,host);q.start(lease,host);},
    restart(){q=make();},
    phase:()=>q.game('CRASH1')!.phase,
    pending:()=>q.pendingBilling().map(x=>x.kind)
  };
}
test('third crash inside 30 minutes ends the game and queues one refund',()=>{
 const r=rig();
 r.crashAfter(0);r.recover();r.crashAfter(899999);r.recover();
 r.restart();r.crashAfter(899999);
 assert.equal(r.phase(),'ARCHIVING');
 assert.deepEqual(r.pending(),['DEBIT','REFUND']);
});
test('a crash exactly 30 minutes old no longer counts against recovery',()=>{
 const r=rig();
 r.crashAfter(0);r.recover();r.crashAfter(900000);r.recover();
 r.restart();r.crashAfter(900000);
 assert.equal(r.phase(),'RECOVERING');
 assert.deepEqual(r.pending(),['DEBIT']);
});
