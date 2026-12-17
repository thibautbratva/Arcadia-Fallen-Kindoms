import test from 'node:test';
import assert from 'node:assert/strict';
import {Orchestrator, MemoryStore} from '../src/orchestrator.mts';

const ids = Array.from({length:24}, (_,i)=>`10000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`);
const group = (i:number)=>ids.slice(i*3,i*3+3);
function rig(free=1) {
  let now=1000;
  const store=new MemoryStore(free);
  const links=new Set(ids);
  const q=new Orchestrator(store,()=>now,(id)=>links.has(id),{freeCooldownMs:20,hostGraceMs:600,emptyMs:600,setupMs:1000,maxRecoveries:1});
  const jump=(n:number)=>{now+=n;};
  const book=(i:number,paid=false,durationMs=3600)=>q.book({code:`GAME${i}`,host:group(i)[0],players:group(i),paid,version:i%2===0?'1.8.9':'26.3',map:'vallee',durationMs});
  return {q,jump,book,links,store};
}
function ready(q:Orchestrator) { const l=q.tryAssign()!;assert.ok(l);q.prepared(l);q.ready(l);return l; }
function running(q:Orchestrator,i:number) {const l=ready(q);q.join(l,group(i)[0]);q.start(l,group(i)[0]);return l;}

test('priority paid FIFO, free quota adjustable without evicting current games',()=>{
 const {q,book}=rig();
 book(0);book(1);book(2,true);book(3,true);
 const a=q.tryAssign()!, b=q.tryAssign()!;
 assert.equal(a.code,'GAME2');assert.equal(b.code,'GAME3');assert.equal(q.tryAssign(),null);
 q.crash(a);q.archived(a);q.cleaned(a);
 assert.equal(q.tryAssign()!.code,'GAME0');
 q.setFreeLimit(0);assert.equal(q.game('GAME0')?.phase,'PREPARING');
 q.crash(b);q.archived(b);q.cleaned(b);
 assert.equal(q.tryAssign(),null);
 q.setFreeLimit(2);assert.equal(q.tryAssign()!.code,'GAME1');
});

test('one roster reservation per account, linked minimum and free cooldown',()=>{
 const {q,links,book,jump}=rig();
 links.delete(group(0)[1]);assert.throws(()=>book(0),/linked/);links.add(group(0)[1]);
 assert.throws(()=>q.book({code:'ZOO1',host:ids[0],players:ids.slice(0,2),paid:true,map:'v',durationMs:1,version:'1.8.9'}),/roster/);
 assert.throws(()=>book(0,false,2*3600000+1),/duration/);
 book(0);assert.throws(()=>q.book({code:'OTHER',host:ids[4],players:[ids[4],ids[0],ids[3]],paid:true,map:'v',durationMs:1,version:'1.8.9'}),/account/);
 q.cancel('GAME0',ids[0]);assert.throws(()=>q.book({code:'FREE2',host:ids[0],players:group(0),paid:false,map:'v',durationMs:1,version:'1.8.9'}),/cooldown/);
 jump(20);q.book({code:'FREE2',host:ids[0],players:group(0),paid:false,map:'v',durationMs:1,version:'1.8.9'});
 links.delete(ids[2]);assert.equal(q.tryAssign(),null);links.add(ids[2]);assert.equal(q.tryAssign()?.code,'FREE2');
});

test('private route, stale callback rejected, no ticket reservation/debit on host no-show',()=>{
 const {q,book,jump}=rig();
 book(0,true);
 const l=ready(q);
 assert.deepEqual(q.route(ids[0]),{code:'GAME0',slot:'fk-1',phase:'READY',version:'1.8.9'});
 assert.equal(q.route(ids[4]),null);
 q.join(l,ids[1]);assert.throws(()=>q.start(l,ids[0]),/host/);
 assert.deepEqual(q.pendingBilling(),[]);
 jump(599);q.tick();assert.equal(q.game('GAME0')?.phase,'READY');
 jump(1);q.tick();assert.equal(q.game('GAME0')?.phase,'ARCHIVING');assert.equal(q.route(ids[0]),null);
 assert.deepEqual(q.pendingBilling(),[]);
 q.archived(l);q.cleaned(l);assert.equal(q.game('GAME0')?.phase,'EXPIRED');
 book(1);const next=q.tryAssign()!;
 assert.equal(next.slot,l.slot);assert.ok(next.generation>l.generation);
 assert.throws(()=>q.ready(l),/stale/);
});

test('charged only on authorized start, idempotent billing, paid empty checkpoint and resume',()=>{
 const {q,book,jump}=rig();
 book(0,true);
 const l=running(q,0);
 assert.equal(q.pendingBilling()[0].kind,'DEBIT');
 assert.throws(()=>q.start(l,ids[0]),/transition/);
 assert.equal(q.pendingBilling().length,1);
 q.ackBilling('GAME0:debit');q.ackBilling('GAME0:debit');assert.equal(q.pendingBilling().length,0);
 q.leave(l,ids[0]); jump(599);q.tick();assert.equal(q.game('GAME0')?.phase,'RUNNING');
 jump(1);q.tick();assert.equal(q.game('GAME0')?.phase,'CHECKPOINTING');
 assert.equal(q.route(ids[0]),null);
 q.checkpointed(l,'snapshot_001');q.archived(l);q.cleaned(l);assert.equal(q.game('GAME0')?.phase,'PAUSED');
 q.resume('GAME0',ids[0]);const a=ready(q);q.join(a,ids[0]);q.start(a,ids[0]);
 assert.equal(q.pendingBilling().length,0); assert.equal(q.game('GAME0')?.checkpoint,'snapshot_001');
 jump(3000); q.tick();assert.equal(q.game('GAME0')?.phase,'ARCHIVING');
});

test('empty free closes; recovery on trusted snapshot; exactly one refund after unrecoverable crash',()=>{
 const {q,book,jump}=rig(2);
 book(0);const a=running(q,0);q.leave(a,ids[0]);jump(600);q.tick();q.archived(a);q.cleaned(a);
 assert.equal(q.game('GAME0')?.phase,'ENDED');
 book(1,true);const old=running(q,1); q.recordCheckpoint(old,'snapshot_good');
 q.crash(old);const recovered=q.lease('fk-1')!; assert.equal(q.game('GAME1')?.phase,'RECOVERING');
 assert.throws(()=>q.ready(old),/stale/);
 q.recovered(recovered);q.join(recovered,ids[3]);q.start(recovered,ids[3]);
 q.crash(recovered);assert.equal(q.game('GAME1')?.phase,'ARCHIVING');
 assert.deepEqual(q.pendingBilling().map(x=>x.kind),['DEBIT','REFUND']);
 assert.throws(()=>q.ackBilling('GAME1:refund'),/order/);
 q.ackBilling('GAME1:debit');q.ackBilling('GAME1:refund');
 q.archived(recovered);q.cleaned(recovered);assert.equal(q.game('GAME1')?.phase,'FAILED');
 assert.equal(q.pendingBilling().length,0);
});

test('unfinished setup times out and holds slot until cleanup; caller cannot mutate state',()=>{
 const {q,book,jump}=rig(2);
 book(0);const l=q.tryAssign()!;
 q.snapshot().games.GAME0.players.length=0;assert.equal(q.game('GAME0')?.players.length,3);
 jump(1000);q.tick();assert.equal(q.game('GAME0')?.phase,'ARCHIVING');
 assert.throws(()=>q.cleaned(l),/transition/);q.archived(l);q.cleaned(l);
 assert.equal(q.game('GAME0')?.phase,'FAILED');
});


test('host arrives within grace and can prepare; absent host is no longer routable at deadline',()=>{
 const {q,book,jump}=rig(2);
 book(0,true);book(1);const paid=ready(q), free=ready(q);
 jump(599);q.join(paid,ids[0]);jump(1);
 assert.equal(q.route(ids[3]),null);
 q.tick();
 assert.equal(q.game('GAME0')?.phase,'READY');
 assert.equal(q.game('GAME1')?.phase,'ARCHIVING');
 q.start(paid,ids[0]);assert.equal(q.game('GAME0')?.phase,'RUNNING');
});
test('worker lease and server roster heartbeat stay authoritative despite duplicate or reordered events',()=>{
 const {q,book,jump}=rig();
 book(0);const l=q.tryAssign()!;
 assert.deepEqual(q.work(l.slot),{lease:l,action:'PREPARE',version:'1.8.9',map:'vallee',checkpoint:null});
 q.prepared(l);assert.equal(q.work(l.slot)?.action,'START');q.ready(l);
 assert.equal(q.work(l.slot),null);
 q.syncPresence(l,[ids[0],ids[0],ids[1],ids[4]]);q.start(l,ids[0]);assert.equal(q.game('GAME0')?.connected.length,2);
 q.syncPresence(l,[]);jump(599);q.syncPresence(l,[]);
 assert.equal(q.game('GAME0')?.phase,'RUNNING');jump(1);q.tick();assert.equal(q.work(l.slot)?.action,'ARCHIVE');
 q.archived(l);assert.equal(q.work(l.slot)?.action,'CLEAN');
 q.cleaned(l);assert.equal(q.work(l.slot),null);
});



test('paid resume on a different physical slot uses a strictly newer lease generation',()=>{
 const {q,book}=rig(2);
 book(0,true);
 const old=running(q,0);
 q.pause(old,ids[0]);q.checkpointed(old,'snapshot_cross_slot');q.archived(old);q.cleaned(old);
 book(1);const blocker=ready(q);
 assert.equal(blocker.slot,old.slot);
 q.resume('GAME0',ids[0]);const next=ready(q);
 assert.notEqual(next.slot,old.slot);
 assert.ok(next.generation>old.generation);
 assert.equal(q.game('GAME0')?.checkpoint,'snapshot_cross_slot');
 assert.throws(()=>q.join(old,ids[0]),/stale/);
});

