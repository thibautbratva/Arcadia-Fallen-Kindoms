import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,mkdir,writeFile,readFile,access} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {ArcadiaSlotPort} from '../src/supervisor-port.mjs';
import {SqliteRecipeRepository} from '../src/repository.mjs';
import {RecipeWorker} from '../src/worker.mjs';
import {SqliteStore} from '../../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../../phase3-orchestrator/src/orchestrator.mts';

test('one crashed child never stops or archives the other slot',async()=>{
 const build=join(import.meta.dirname,'..','build');
 await mkdir(build,{recursive:true});
 const root=await mkdtemp(join(build,'recipe-'));
 const db=new DatabaseSync(join(root,'fixture.db')), now=1000000, children=new Map(), slots=new Map(), archives=[];
 let repo;
 const q=new Orchestrator(new SqliteStore(db),()=>now,uuid=>repo.linked(uuid));
 repo=new SqliteRecipeRepository(db,{queue:q,modernProtocol:777}); q.setFreeLimit(2);
 const makePlayers=offset=>[1,2,3].map(i=>'70000000-0000-4000-8000-00000000000'+(offset+i));
 const games=new Map(['FKDUALA1','FKDUALB1'].map((gameCode,j)=>{
  const players=makePlayers(j*3),host=players[0];
  players.forEach((uuid,i)=>db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(uuid,(12345678901234567n+BigInt(j*3+i)).toString()));
  return [gameCode,{players,host,doc:{schema:1,gameCode,host,version:'1.8.9',mode17:false,paid:false,
   map:{id:'vallee',world:'world',borderRadius:500},rules:{daySeconds:1200,maxSeconds:7200,pvpDay:2,netherDay:3,assaultDay:4,endDay:5,captureSeconds:90,vehicleBuffer:2,allowTnt:true},
   teams:[{id:'red',name:'Rouges',color:'RED',base:{x:-150,y:72,z:40,radius:16},members:players.slice(0,2)},{id:'blue',name:'Bleus',color:'BLUE',base:{x:150,y:69,z:40,radius:16},members:players.slice(2)}],
   api:{url:'http://127.0.0.1:30100',token:'SYNTHETIC_GAME_ONLY_TEST_TOKEN_1234567890'}}}];
 }));
 try{
 for(const [rel,value] of [
 ['fk-base/1.8.9/server.jar','NOT a Java jar'],['fk-base/1.8.9/plugins/ArcadiaFK.jar','fixture'],['fk-base/1.8.9/plugins/ArcadiaGuard.jar','fixture'],['fk-base/1.8.9/eula.txt','eula=true\n'],['fk-base/1.8.9/spigot.yml','settings:\n  bungeecord: true\n'],['maps/1.8.9/vallee/level.dat','world fixture'],['maps/1.8.9/vallee/region/r.0.0.mca','chunk fixture']]){
  const dst=join(root,'templates',rel);await mkdir(dirname(dst),{recursive:true});await writeFile(dst,value);
 }
 const waitExit=async entry=>Promise.race([entry.end,new Promise((_,reject)=>setTimeout(()=>reject(Error('fixture exit timeout')),4000).unref())]);
 const makePort=()=>new ArcadiaSlotPort({db,queue:q,repo,root,clock:()=>now,java8Path:'C:\\Fixture\\bin\\java.exe',freeMiB:7000,
 configFor:w=>games.get(w.lease.code).doc,profilesFor:w=>games.get(w.lease.code).players.map((uuid,i)=>({uuid,name:'Fixture'+i})),
 child:{
  async spawn(cmd,about){
   assert.equal(cmd.shell,false);
   const p=spawn(process.execPath,['-e','process.on("message",m=>process.exit(m==="crash"?17:0))'],{stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});
   const end=once(p,'exit');await once(p,'spawn');
   const identity={pid:p.pid,bornAt:now,nonce:about.nonce,exe:cmd.exe,cwd:cmd.cwd,port:about.port,bind:about.host};
   const entry={p,end,identity,stops:0};children.set(p.pid,entry);slots.set(cmd.cwd,entry);return identity;
  },
  async inspect(pid){const e=children.get(pid);return e?.p.exitCode===null&&e.p.signalCode===null?e.identity:null;},
  async status(plan){return {ok:true,host:plan.bind,port:plan.port,ownerPid:slots.get(plan.destination).p.pid,protocol:47};},
  async heartbeat(plan){return {lease:plan.lease,nonce:plan.nonce,version:'1.8.9',pid:slots.get(plan.destination).p.pid,at:now,ready:true,authenticated:true};},
  async stop(id){const e=children.get(id.pid);e.stops++;e.p.send('stop');return true;},
  async waitExit(id){return (await waitExit(children.get(id.pid)))[0]===0;},
 },
 archive:async(plan,stop)=>{
  assert.equal(stop.verified,true); const marker=await readFile(join(plan.destination,'world','slot-marker'),'utf8');
  assert.equal(marker,plan.lease.code);archives.push(marker);return {kind:'ARCHIVED',lease:plan.lease,verified:true};
 }});
 let worker=new RecipeWorker(q,makePort()); const leases=[];
 for(const [code,{host,players}] of games){
  q.book({code,host,players,paid:false,version:'1.8.9',map:'vallee',durationMs:7200000});
  const l=q.tryAssign();assert.ok(l);leases.push(l);
  for(const phase of ['PREPARED','STARTING','READY'])assert.equal(await worker.pump(l.slot),phase);
  q.join(l,host);q.start(l,host);
  const entry=[...children.values()].at(-1);await writeFile(join(entry.identity.cwd,'world','slot-marker'),l.code);
 }
 const [a,b]=leases,[ca,cb]=children.values(), ha=games.get(a.code).host,hb=games.get(b.code).host;
 assert.notEqual(a.slot,b.slot);assert.notEqual(ca.p.pid,cb.p.pid);assert.ok(q.route(ha));const routeB=q.route(hb);assert.ok(routeB);
 ca.p.send('crash');assert.equal((await waitExit(ca))[0],17);assert.equal(await worker.pump(a.slot),'CRASH');
 assert.equal(q.route(ha),null);assert.deepEqual(q.lease(b.slot),b);assert.deepEqual(q.route(hb),routeB);
 assert.equal(cb.p.exitCode,null);assert.equal(cb.stops,0);assert.deepEqual(archives,[]);
 assert.equal(await worker.pump(a.slot),'ARCHIVED');assert.equal(await worker.pump(a.slot),'CLEANED');
 assert.equal(q.game(a.code).phase,'FAILED');assert.equal(q.lease(a.slot),null);
 assert.deepEqual(archives,[a.code]);assert.equal(ca.stops,0);assert.equal(await worker.pump(b.slot),'READY');
 assert.equal(q.game(b.code).phase,'RUNNING');assert.equal(cb.p.exitCode,null);assert.equal(cb.stops,0);
 assert.equal(await readFile(join(cb.identity.cwd,'world','slot-marker'),'utf8'),b.code);
 if(process.env.FK_TEST_WORKER_RESTART==='1'){
  worker=new RecipeWorker(q,makePort());
  assert.equal(typeof worker.reconcile,'function','durable worker reconciliation required');
  assert.equal(await worker.reconcile(b.slot),'ADOPTED');assert.deepEqual(q.route(hb),routeB);
 }
 q.finish(b,hb);assert.equal(await worker.pump(b.slot),'ARCHIVED');assert.equal(await worker.pump(b.slot),'CLEANED');
 assert.deepEqual(archives,[a.code,b.code]);assert.equal(cb.stops,1);assert.equal(children.size,2);
 assert.equal(q.game(b.code).phase,'ENDED');assert.equal(q.lease(b.slot),null);
 for(const entry of children.values())await assert.rejects(access(entry.identity.cwd));
 }finally{
  for(const e of children.values())if(e.p.exitCode===null&&e.p.signalCode===null){e.p.kill();await e.end.catch(()=>{});}
  db.close();
 }
});
