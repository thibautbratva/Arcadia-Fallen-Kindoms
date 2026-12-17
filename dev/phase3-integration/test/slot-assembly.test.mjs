import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, mkdir, writeFile, readFile, access} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {ArcadiaSlotPort} from '../src/supervisor-port.mjs';
import {SqliteRecipeRepository} from '../src/repository.mjs';
import {RecipeWorker} from '../src/worker.mjs';
import {SqliteStore} from '../../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../../phase3-orchestrator/src/orchestrator.mts';

test('actual stage and supervisor with inert Node child, real local copy/quarantine and SQLite claims',async()=>{
 const build=join(import.meta.dirname,'..','build');
 await mkdir(build,{recursive:true});
 const root=await mkdtemp(join(build,'recipe-'));
 const db=new DatabaseSync(join(root,'fixture.db'));
 const players=[1,2,3].map(i=>'40000000-0000-4000-8000-00000000000'+i);
 const gameCode='FKCHILD4', host=players[0]; const now=1000000;let repo;
 const queue=new Orchestrator(new SqliteStore(db),()=>now,uuid=>repo.linked(uuid));
 repo=new SqliteRecipeRepository(db,{queue,modernProtocol:777});
 for(let i=0;i<players.length;i++)db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(players[i],(12345678901234567n+BigInt(i)).toString());
 const game={schema:1,gameCode,host,version:'1.8.9',mode17:false,paid:false,
  map:{id:'vallee',world:'world',borderRadius:500},rules:{daySeconds:1200,maxSeconds:7200,pvpDay:2,netherDay:3,assaultDay:4,endDay:5,captureSeconds:90,vehicleBuffer:2,allowTnt:true},
  teams:[{id:'red',name:'Rouges',color:'RED',base:{x:-150,y:72,z:40,radius:16},members:players.slice(0,2)},{id:'blue',name:'Bleus',color:'BLUE',base:{x:150,y:69,z:40,radius:16},members:players.slice(2)}],
  api:{url:'http://127.0.0.1:30100',token:'SYNTHETIC_GAME_ONLY_TEST_TOKEN_1234567890'}};
 for(const [rel,value] of [
  ['templates/fk-base/1.8.9/server.jar','NOT a Java jar'],
  ['templates/fk-base/1.8.9/plugins/ArcadiaFK.jar','inert fixture'],
  ['templates/fk-base/1.8.9/plugins/ArcadiaGuard.jar','inert fixture'],
  ['templates/fk-base/1.8.9/eula.txt','eula=true\n'],
  ['templates/fk-base/1.8.9/spigot.yml','settings:\n  bungeecord: true\n'],
  ['templates/maps/1.8.9/vallee/level.dat','world fixture'],
  ['templates/maps/1.8.9/vallee/region/r.0.0.mca','chunk fixture'],
 ]){
  const dst=join(root,rel);await mkdir(dirname(dst),{recursive:true});await writeFile(dst,value);
 }
 let node, processId, exit, ready=false, archived=false, launches=0, stops=0, archives=0;
 const makePort=()=>new ArcadiaSlotPort({db,queue,repo,root,clock:()=>now,java8Path:'C:\\Fixture\\bin\\java.exe',freeMiB:7000,
  configFor:()=>game,profilesFor:()=>players.map((uuid,i)=>({uuid,name:'Fixture'+i})),
  child:{
   async spawn(cmd,about){
    launches++;
    assert.equal(cmd.shell,false);
    // Launch ONLY an inert JavaScript child: no game, no listening socket.
    node=spawn(process.execPath,['-e','process.on("message",m=>{if(m==="stop")process.exit(0)})'],{stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});
    await once(node,'spawn');exit=once(node,'exit');
    processId={pid:node.pid,bornAt:now,nonce:about.nonce,exe:cmd.exe,cwd:cmd.cwd,port:about.port,bind:about.host};
    return processId;
   },
   async inspect(pid){assert.equal(pid,node.pid);return node.exitCode===null?processId:null;},
   async status(plan){return {ok:true,host:plan.bind,port:plan.port,ownerPid:node.pid,protocol:47};},
   async heartbeat(plan){return ready?{lease:plan.lease,nonce:plan.nonce,version:'1.8.9',pid:node.pid,at:now,ready:true,authenticated:true}:null;},
   async stop(id){stops++;assert.equal(id.pid,node.pid);node.send('stop');return true;},
   async waitExit(){const outcome=await Promise.race([exit,new Promise(r=>setTimeout(()=>r(null),3000).unref())]);return !!outcome&&outcome[0]===0;},
  },
  archive:async(plan,stop)=>{
   assert.equal(stop.verified,true);assert.equal(node.exitCode,0);
   assert.equal(await readFile(join(plan.destination,'world','level.dat'),'utf8'),'world fixture');
   archives++;archived=true;return {kind:'ARCHIVED',lease:plan.lease,verified:true};
  },
 });
 try{
  queue.book({code:gameCode,host,players,paid:false,version:'1.8.9',map:'vallee',durationMs:7200000});
  const l=queue.tryAssign();
  let w=new RecipeWorker(queue,makePort());
  assert.equal(await w.pump(l.slot),'PREPARED');
  assert.equal(await w.pump(l.slot),'STARTING');
  await w.pump(l.slot);assert.equal(queue.route(host),null);
  // A new orchestrator worker and a new supervisor (empty process maps).
  w=new RecipeWorker(queue,makePort());
  await assert.rejects(w.reconcile(l.slot),/adoption/);
  assert.equal(launches,1);
  ready=true;assert.equal(await w.reconcile(l.slot),'ADOPTED');
  assert.equal(await w.pump(l.slot),'READY');
  queue.join(l,host);queue.start(l,host);assert.ok(queue.route(host));
  w=new RecipeWorker(queue,makePort());
  assert.equal(await w.reconcile(l.slot),'ADOPTED');assert.ok(queue.route(host));
  queue.finish(l,host);
  assert.equal(await w.pump(l.slot),'ARCHIVED');
  w=new RecipeWorker(queue,makePort());
  assert.equal(await w.reconcile(l.slot),'REHYDRATED');
  assert.equal(await w.pump(l.slot),'CLEANED');
  assert.ok(archived);assert.equal(queue.lease(l.slot),null);
  assert.deepEqual({launches,stops,archives},{launches:1,stops:1,archives:1});
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recipe_child_claim').get().n,1);
  assert.equal(await readFile(join(root,'templates/fk-base/1.8.9/server.jar'),'utf8'),'NOT a Java jar');
  await assert.rejects(access(join(root,'slot-work','fk-1',gameCode+'-g'+l.generation)));
 }finally{
  if(node&&node.exitCode===null){node.kill();await exit?.catch(()=>{});}
  db.close();
 }
});


test('unstarted cancellation is released by actual no-file/claim proof; a matching orphan blocks release',async()=>{
 const build=join(import.meta.dirname,'..','build');
 await mkdir(build,{recursive:true});
 const root=await mkdtemp(join(build,'recipe-')), db=new DatabaseSync(join(root,'fixture.db'));
 const players=[1,2,3].map(i=>'60000000-0000-4000-8000-00000000000'+i);
 const [host]=players;
 try{
  let repo;const now=()=>1000000;
  const q=new Orchestrator(new SqliteStore(db),now,id=>repo.linked(id),{freeCooldownMs:0});
  repo=new SqliteRecipeRepository(db,{queue:q,modernProtocol:777});
  for(let i=0;i<players.length;i++)db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(players[i],(16345678901234567n+BigInt(i)).toString());
  const port=new ArcadiaSlotPort({db,queue:q,repo,root,clock:now,child:{spawn(){throw Error('must never spawn');}}});
  const w=new RecipeWorker(q,port);
  const book=code=>q.book({code,host,players,paid:false,version:'1.8.9',map:'vallee',durationMs:7200000});
  book('FKABORT1');const a=q.tryAssign();q.cancel(a.code,host);
  assert.equal(await w.pump(a.slot),'ARCHIVED');assert.equal(await w.pump(a.slot),'CLEANED');
  assert.equal(q.lease(a.slot),null);
  book('FKABORT2');const b=q.tryAssign();q.cancel(b.code,host);
  const orphan=join(root,'slot-work',b.slot,b.code+'-g'+b.generation);
  await mkdir(orphan,{recursive:true});await writeFile(join(orphan,'unexpected'),'not owned');
  await assert.rejects(w.pump(b.slot),/filesystem effects/);assert.deepEqual(q.lease(b.slot),b);
  assert.equal(await readFile(join(orphan,'unexpected'),'utf8'),'not owned');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM recipe_child_claim').get().n,0);
 }finally{db.close();}
});

