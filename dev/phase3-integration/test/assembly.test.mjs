import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {APIGateway,credential} from '../../phase3-local-contract/gateway.mjs';
import {SqliteStore} from '../../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../../phase3-orchestrator/src/orchestrator.mts';
import {SqliteRecipeRepository} from '../src/repository.mjs';
import {RecipeWorker} from '../src/worker.mjs';

const ids=Array.from({length:5},(_,i)=>'30000000-0000-4000-8000-00000000000'+String(i+1));
const [host,second,third,unknown]=ids;
const code='FKTEST01';
const keys={lobby:'fixture_lobby_only_a_fake_token_123456789',identity:'fixture_identity_only_a_fake_token_12345',proxy:'fixture_proxy_only_a_fake_token_123456789',game:'fixture_game_only_a_fake_token_123456789'};
const scopes=['lobby','proxy','identity'];
function setup() {
 let time=1000000, failed=false;const log=[];
 const db=new DatabaseSync(':memory:');
 const clock=()=>time;
 let repo;
 const queue=new Orchestrator(new SqliteStore(db),clock,uuid=>repo.linked(uuid));
 repo=new SqliteRecipeRepository(db,{queue,modernProtocol:777,afterEvent(){if(failed)throw Error('fixture rollback')}});
 const config={schema:1,gameCode:code,host,version:'1.8.9',mode17:false,paid:true,
  map:{id:'vallee',world:'world',borderRadius:500},rules:{daySeconds:1200,maxSeconds:7200,pvpDay:2,netherDay:3,assaultDay:4,endDay:5,captureSeconds:90,vehicleBuffer:2,allowTnt:true},
  teams:[{id:'red',name:'Rouges',color:'RED',base:{x:-150,y:72,z:40,radius:16},members:[host,second]},{id:'blue',name:'Bleus',color:'BLUE',base:{x:150,y:69,z:40,radius:16},members:[third]}],api:{url:'http://127.0.0.1:30100',token:keys.game}};
 const creds=scopes.map(scope=>credential(keys[scope],{scope}));
 const gateway=generation=>new APIGateway({repo,credentials:generation?[...creds,credential(keys.game,{scope:'game',gameCode:code,generation})]:creds,now:()=>Math.floor(time/1000)});
 const call=(api,method,path,scope,document,id,remoteAddress='127.0.0.1')=>api.handle({method,path,remoteAddress,headers:{host:'127.0.0.1:30100',authorization:'Bearer '+keys[scope],...(id?{'idempotency-key':id}:{}),...(document?{'content-type':'application/json'}:{})},body:document?Buffer.from(JSON.stringify(document)):undefined});
 const api=gateway();
 const bind=(uuid,i)=>{
  const link=call(api,'POST','/v1/lobby/players/'+uuid+'/link','lobby',null,'issue_fixture_00000'+i);
  assert.equal(link.status,201);
  const redeemed=call(api,'POST','/v1/accounts/link','identity',{schema:1,code:link.body.code,accountId:String(12345678901234567n+BigInt(i))},'redeem_fixture_00000'+i);
  assert.equal(redeemed.status,200);assert.equal(redeemed.body.uuid,uuid);
 };
 const book=()=>queue.book({code,host,players:[host,second,third],paid:true,version:'1.8.9',map:'vallee',durationMs:7200000});
 const child={
  async prepare(w){const plan={lease:w.lease,config};repo.prepareConfig(w.lease,config);log.push('prepare');return plan;},
  async start(plan){log.push('spawn-fake');return {pid:123,lease:plan.lease};},
  async observe(plan,receipt){return log.includes('plugin-proof')?{kind:'READY',lease:receipt.lease}:{kind:'STARTING',lease:plan.lease};},
  async checkpoint(plan){return {kind:'CHECKPOINTED',lease:plan.lease,id:'world1'};},
  async stop(plan,receipt){log.push('stop-fake');return {kind:'STOPPED',lease:receipt.lease};},
  async archive(plan,stopped){assert.equal(stopped.kind,'STOPPED');log.push('archive');return {kind:'ARCHIVED',lease:plan.lease};},
  async clean(plan){log.push('clean');return {kind:'CLEANED',lease:plan.lease};},
 };
 const worker=new RecipeWorker(queue,child);
 return {db,queue,repo,api,gateway,bind,book,worker,log,call,child,setFault(v){failed=v;},jump(n){time+=n;}};
}
const slot='fk-1';
const playerPath=(id)=>'/v1/proxy/slots/fk-1/players/'+id;

test('two linked teammates + host, enqueue, attested ready, authorized start and cleanup',async()=>{
 const s=setup();
 try{
  s.bind(host,1);s.bind(second,2);
  assert.throws(s.book,/linked/);s.bind(third,3);
  assert.equal(s.book().phase,'QUEUED');
  assert.equal(s.call(s.api,'GET','/v1/lobby/players/'+host,'lobby').body.game.queuePosition,1);
  assert.equal(s.call(s.api,'GET',playerPath(host),'proxy').body.allowed,false);
  const l=s.queue.tryAssign();
  await s.worker.pump(slot);await s.worker.pump(slot);
  const game=s.gateway(l.generation);
  const opaque={gameCode:code,sequence:1};
  const notify=()=>s.call(game,'POST','/v1/games/'+code+'/ready','game',opaque,code+':ready:1');
  s.setFault(true);assert.equal(notify().status,503);assert.equal(s.repo.events(code).length,0);
  s.setFault(false);assert.equal(notify().status,204);assert.equal(notify().status,204);assert.equal(s.repo.events(code).length,1);
  assert.equal(s.queue.game(code).phase,'STARTING');
  await s.worker.pump(slot);s.log.push('plugin-proof');await s.worker.pump(slot);
  assert.equal(s.queue.game(code).phase,'READY');
  const golden=JSON.parse(readFileSync(new URL('../fixtures/lobby-proxy-ready.json',import.meta.url),'utf8'));
  assert.deepEqual(s.call(s.api,'GET',playerPath(host),'proxy').body,golden.proxyGrant);
  assert.deepEqual(s.call(s.api,'GET','/v1/lobby/players/'+host,'lobby').body,golden.lobby);
  assert.deepEqual(s.call(s.api,'GET','/v1/proxy/status','proxy').body,golden.proxyStatus);
  assert.equal(s.call(s.api,'GET',playerPath(unknown),'proxy').body.allowed,false);
  assert.equal(s.call(s.api,'GET',playerPath(host),'lobby').status,403);
  s.queue.join(l,host);s.queue.start(l,host);
  assert.equal(s.queue.pendingBilling()[0].kind,'DEBIT');
  s.queue.finish(l,host);assert.equal(s.call(s.api,'GET',playerPath(host),'proxy').body.allowed,false);
  await s.worker.pump(slot);await s.worker.pump(slot);
  assert.equal(s.queue.lease(slot),null);assert.equal(s.queue.game(code).phase,'ENDED');
  assert.equal(s.call(s.api,'GET','/v1/proxy/status','proxy').body.freeSlots,2);
  assert.equal(notify().status,403);
  assert.deepEqual(s.log,['prepare','spawn-fake','plugin-proof','stop-fake','archive','clean']);
 }finally{s.db.close();}
});

test('host grace expiry prevents late route and releases slot with no ticket',async()=>{
 const s=setup();
 try{
  [host,second,third].forEach((x,i)=>s.bind(x,i));
  s.book();const l=s.queue.tryAssign();
  await s.worker.pump(slot);await s.worker.pump(slot);s.log.push('plugin-proof');await s.worker.pump(slot);
  s.jump(599999);assert.equal(s.call(s.api,'GET',playerPath(host),'proxy').body.allowed,true);
  s.jump(1);assert.equal(s.call(s.api,'GET',playerPath(host),'proxy').body.allowed,false);
  assert.deepEqual(s.queue.pendingBilling(),[]);
  await s.worker.pump(slot);await s.worker.pump(slot);
  assert.equal(s.queue.game(code).phase,'EXPIRED');
  assert.equal(s.queue.lease(l.slot),null);
  assert.deepEqual(s.queue.pendingBilling(),[]);
 }finally{s.db.close();}
});


test('verified running child loss triggers fenced recovery and second pump observes fresh lease',async()=>{
 const s=setup();
 try{
  [host,second,third].forEach((x,i)=>s.bind(x,i));
  s.book();const old=s.queue.tryAssign();
  await s.worker.pump(slot);await s.worker.pump(slot);s.log.push('plugin-proof');await s.worker.pump(slot);
  s.queue.join(old,host);s.queue.start(old,host);s.queue.recordCheckpoint(old,'snapshot_good');
  s.child.observe=async(_plan,receipt)=>receipt.lease.generation===old.generation
      ?{kind:'CRASH',lease:receipt.lease,verified:true}:{kind:'READY',lease:receipt.lease};
  s.child.recover=async(w)=>{
   assert.equal(w.checkpoint,'snapshot_good');
   return {plan:{lease:w.lease},receipt:{pid:124,lease:w.lease}};
  };
  assert.equal(await s.worker.pump(slot),'CRASH');
  assert.equal(s.queue.game(code).phase,'RECOVERING');
  assert.equal(await s.worker.pump(slot),'RECOVERING');
  assert.ok(s.queue.lease(slot).generation>old.generation);
  assert.equal(await s.worker.pump(slot),'READY');
  assert.equal(s.queue.game(code).phase,'READY');
  assert.throws(()=>s.queue.join(old,host),/stale/);
 }finally{s.db.close();}
});



test('cancellation before preparation frees only through explicit no-effect proofs',async()=>{
 const s=setup();
 try{
  [host,second,third].forEach((x,i)=>s.bind(x,i));
  s.book();const l=s.queue.tryAssign();s.queue.cancel(code,host);
  await assert.rejects(()=>s.worker.pump(slot),/no-effect/);
  assert.equal(s.queue.lease(slot).generation,l.generation);
  s.child.archiveUnstarted=async(w)=>({kind:'ARCHIVED',lease:w.lease,verified:true});
  s.child.cleanUnstarted=async(w)=>({kind:'CLEANED',lease:w.lease,verified:true});
  assert.equal(await s.worker.pump(slot),'ARCHIVED');
  assert.equal(await s.worker.pump(slot),'CLEANED');
  assert.equal(s.queue.lease(slot),null);assert.equal(s.queue.game(code).phase,'CANCELLED');
 }finally{s.db.close();}
});

test('cancellation during prepare retains the late plan, then proves absence before cleanup',async()=>{
 const s=setup();
 try{
  [host,second,third].forEach((x,i)=>s.bind(x,i));
  s.book();const l=s.queue.tryAssign();
  const doPrepare=s.child.prepare;
  s.child.prepare=async(w)=>{
   const p=await doPrepare(w); s.queue.cancel(code,host);return p;
  };
  await assert.rejects(()=>s.worker.pump(slot),/stale/);
  assert.equal(s.queue.game(code).phase,'ARCHIVING');
  s.child.proveAbsent=async p=>({kind:'STOPPED',lease:p.lease,verified:true});
  assert.equal(await s.worker.pump(slot),'ARCHIVED');
  assert.equal(await s.worker.pump(slot),'CLEANED');
  assert.equal(s.queue.lease(slot),null);
  assert.deepEqual(s.log,['prepare','archive','clean']);
  assert.deepEqual(s.queue.pendingBilling(),[]);
 }finally{s.db.close();}
});

test('cancellation just after spawn never grants a route and stops the exact late receipt',async()=>{
 const s=setup();
 try{
  [host,second,third].forEach((x,i)=>s.bind(x,i));
  s.book();const l=s.queue.tryAssign();await s.worker.pump(slot);
  const old=s.child.start;
  s.child.start=async p=>{const r=await old(p);s.queue.cancel(code,host);return r;};
  await assert.rejects(()=>s.worker.pump(slot),/stale/);
  assert.equal(s.queue.route(host),null);
  assert.equal(await s.worker.pump(slot),'ARCHIVED');
  assert.equal(await s.worker.pump(slot),'CLEANED');
  assert.deepEqual(s.log,['prepare','spawn-fake','stop-fake','archive','clean']);
 }finally{s.db.close();}
});



test('unproven live identity suspends the route without signaling, stopping or freeing the slot',async()=>{
 const s=setup();
 try{
  [host,second,third].forEach((x,i)=>s.bind(x,i));
  s.book();const l=s.queue.tryAssign();
  await s.worker.pump(slot);await s.worker.pump(slot);s.log.push('plugin-proof');await s.worker.pump(slot);
  s.queue.join(l,host);s.queue.start(l,host);assert.ok(s.queue.route(host));
  const healthy=s.child.observe;
  s.child.observe=async()=>{throw Error('process identity probe unavailable');};
  await assert.rejects(()=>s.worker.pump(slot),/unavailable/);
  assert.equal(s.queue.route(host),null);assert.equal(s.queue.game(code).phase,'RUNNING');
  assert.equal(s.queue.lease(slot).generation,l.generation);
  assert.ok(!s.log.includes('stop-fake'));
  s.child.observe=healthy;
  await s.worker.pump(slot);assert.ok(s.queue.route(host));
 }finally{s.db.close();}
});



test('uncommitted child receipt is retained for safe stop but never re-observed or respawned',async()=>{
 const s=setup();
 try{
  [host,second,third].forEach((x,i)=>s.bind(x,i));
  s.book();const l=s.queue.tryAssign();await s.worker.pump(slot);
  const old=s.child.start;
  s.child.start=async p=>({kind:'QUARANTINED',lease:p.lease,receipt:await old(p)});
  await assert.rejects(()=>s.worker.pump(slot),/quarantined/);
  await assert.rejects(()=>s.worker.pump(slot),/quarantined/);
  assert.equal(s.queue.route(host),null);assert.equal(s.queue.game(code).phase,'STARTING');
  s.queue.cancel(code,host);
  assert.equal(await s.worker.pump(slot),'ARCHIVED');
  assert.equal(await s.worker.pump(slot),'CLEANED');
  assert.deepEqual(s.log,['prepare','spawn-fake','stop-fake','archive','clean']);
  assert.equal(s.queue.lease(l.slot),null);
 }finally{s.db.close();}
});

