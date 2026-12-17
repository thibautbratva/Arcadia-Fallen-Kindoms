import * as assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,mkdir,mkdtemp,writeFile,symlink,link,access} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {createPlan,validateGame,slotProperties} from '../src/plan.mjs';
import {stage,assertStaged,markForCleanup} from '../src/stage.mjs';
import {observe,recoveryDecision,checkpointLease,SlotSupervisor} from '../src/supervisor.mjs';

const user=i=>'10000000-0000-4000-8000-00000000000'+i;
function game(version='1.8.9'){
 return {schema:1,gameCode:'FK7KQ2',version,mode17:version==='1.7.10',host:user(1),paid:false,
 map:{id:'vallee',world:'world',borderRadius:500},rules:{daySeconds:1200,maxSeconds:7200,pvpDay:2,netherDay:3,assaultDay:4,endDay:5,captureSeconds:90,vehicleBuffer:2,allowTnt:true},
 teams:[{id:'red',name:'Rouges',color:'RED',base:{x:-150,y:72,z:40,radius:16},members:[user(1),user(2)]},{id:'blue',name:'Bleus',color:'BLUE',base:{x:150,y:69,z:40,radius:16},members:[user(3)]}],
 api:{url:'http://127.0.0.1:30100',token:'SYNTHETIC_TEST_ONLY_1234567890123456789'}};
}
const lease={slot:'fk-1',code:'FK7KQ2',generation:3};
const java8='C:\\Fixture\\Java8\\bin\\java.exe';
const nonce='12222222222222222222222222222222';
const executableRoot='C:\\MinecraftFK\\dev\\fixture';
const plan=(version='1.8.9',extra={})=>createPlan({root:executableRoot,lease,game:game(version),freeMiB:7000,java8Path:java8,nonce,...extra});
const now=1000;
const proc=p=>({pid:42,bornAt:500,nonce:p.nonce,exe:p.command.exe,cwd:p.destination,port:p.port,bind:p.bind});
const heartbeat=p=>({lease:p.lease,nonce:p.nonce,version:p.game.version,pid:42,at:900,ready:true,authenticated:true});
const status=p=>({port:p.port,host:p.bind,ok:true,ownerPid:42,protocol:p.nativeProtocol});
const receipt=p=>({lease:p.lease,process:proc(p),startedAt:500,committed:true});

test('pinned three JVM profiles and loopback; memory and stale lease fail fast',()=>{
 for(const [version,major,xmx,protocol] of [['1.7.10',25,2560,47],['1.8.9',8,2560,47],['26.3',25,4096,777]]){
  const p=plan(version);
  assert.equal(p.javaMajor,major);assert.equal(p.xmxMiB,xmx);assert.equal(p.nativeProtocol,protocol);
  assert.equal(p.port,30001);assert.equal(p.bind,'127.0.0.1');
  assert.equal(p.command.args.filter(a=>a.startsWith('-Xmx')).join(),'-Xmx'+xmx+'m');
  assert.equal(p.command.args.includes('-Darcadia.generationNonce='+nonce),true);
  assert.match(slotProperties(p),/^enable-rcon=false$/m);
  assert.match(slotProperties(p),/^white-list=true$/m);
  const p2=plan(version,{lease:{...lease,slot:'fk-2'}});
  assert.equal(p2.port,30002);
  assert.throws(()=>plan(version,{freeMiB:xmx+1535}),/memory/);
 }
 assert.throws(()=>plan('1.8.9',{nonce:'weak'}),/nonce/);
 assert.throws(()=>plan('1.8.9',{java8Path:'java'}),/java8/);
 assert.throws(()=>plan('1.8.9',{lease:{slot:'fk-3',code:lease.code,generation:3}}));
 assert.throws(()=>plan('1.8.9',{lease:{...lease,code:'OTHER1'}}),/lease/);
});
test('schema and safe targets reject external API, token leak, bad identifiers and roster',()=>{
 const g=game();assert.equal(validateGame(g).map.id,'vallee');
 for(const mutate of [x=>x.api.url='http://localhost:30100',x=>x.map.world='../secret',x=>x.map.world='CON',
 x=>x.api.token='do not reveal me',x=>x.host=user(4),x=>x.teams[1].members.push(user(1)),x=>x.mode17=true,
 x=>x.teams[1].base=x.teams[0].base,x=>x.rules.netherDay=1,x=>x.extra='foo']){
  const bad=game();mutate(bad);
  assert.throws(()=>validateGame(bad),e=>!e.message.includes('do not reveal me'));
 }
});
async function fixture(patch={}){
 const root=await mkdtemp(join(import.meta.dirname,'..','work','fixture-'));
 const p=plan('1.8.9',{root,profiles:[1,2,3].map(i=>({uuid:user(i),name:'MockJava'+i})),...patch});
 for(const [f,v] of [['server.jar','jar fixture'],['plugins/ArcadiaFK.jar','plugin fixture'],['plugins/ArcadiaGuard.jar','guard fixture'],['eula.txt','eula=true\n'],['spigot.yml','settings:\n  bungeecord: true\n']]){
  const target=join(p.template,f);await mkdir(dirname(target),{recursive:true});await writeFile(target,v);
 }
 for(const [f,v] of [['level.dat','world fixture'],['region/r.0.0.mca','chunk fixture'],['playerdata/user.dat','must not copy'],['session.lock','must not copy']]){
  const target=join(p.mapSource,f);await mkdir(dirname(target),{recursive:true});await writeFile(target,v);
 }
 return p;
}
test('stage copies only validated roots, seals config and never replaces an existing slot generation',async()=>{
 const p=await fixture(); const staged=await stage(p);
 assert.equal(staged.lease.generation,3);
 assert.equal(await assertStaged(p,staged),true);
 assert.equal(await readFile(join(p.destination,'world','region','r.0.0.mca'),'utf8'),'chunk fixture');
 await assert.rejects(access(join(p.destination,'world','playerdata','user.dat')));
 await assert.rejects(access(join(p.destination,'world','session.lock')));
 const config=JSON.parse(await readFile(join(p.destination,'game.json'),'utf8')); assert.equal(config.version,'1.8.9');
 assert.match(await readFile(join(p.destination,'server.properties'),'utf8'),/^server-ip=127\.0\.0\.1$/m);
 await assert.rejects(stage(p),/exist/i);
 assert.equal(await readFile(join(p.mapSource,'level.dat'),'utf8'),'world fixture');
 const stopped={kind:'STOPPED',lease:p.lease,nonce:p.nonce,verified:true};
 await assert.rejects(markForCleanup(p,{...stopped,nonce:'bad'}),/stopped/);
 const kept=await markForCleanup(p,stopped); assert.match(kept.path,/quarantine/);
 assert.equal(await readFile(join(kept.path,'game.json'),'utf8').then(JSON.parse).then(x=>x.gameCode),lease.code);
 assert.equal(await readFile(join(p.template,'server.jar'),'utf8'),'jar fixture');
});
test('rejects pre-baked configs, link & unapproved EULA, never reads or replaces outside world',async()=>{
 const p=await fixture();
 await writeFile(join(p.template,'game.json'),'do not accept');
 await assert.rejects(stage(p),/template/);
 const e=await fixture();
 await writeFile(join(e.template,'eula.txt'),'eula=false');
 await assert.rejects(stage(e),/EULA/);
 const j=await fixture(); const linkPath=join(j.mapSource,'region','link.mca');
 try{await symlink(join(j.mapSource,'level.dat'),linkPath,'file');}
 catch(e){if(!['EPERM','EACCES'].includes(e.code))throw e;await link(join(j.mapSource,'level.dat'),linkPath);}
 await assert.rejects(stage(j),/link/);
});
test('only paired plugin proof + status + exact identity yields READY, no instant timeout on fake heartbeat',()=>{
 const p=plan(),r=receipt(p);
 assert.equal(observe(p,r,{now,process:proc(p),status:status(p)}).kind,'STARTING');
 assert.equal(observe(p,r,{now,process:proc(p),status:status(p),heartbeat:heartbeat(p)}).kind,'READY');
 assert.equal(observe(p,r,{now,process:proc(p),status:status(p),heartbeat:{...heartbeat(p),authenticated:false}}).kind,'STARTING');
 assert.equal(observe(p,r,{now,process:proc(p),status:{...status(p),ownerPid:99},heartbeat:heartbeat(p)}).kind,'STARTING');
 assert.equal(observe(p,r,{now,process:{...proc(p),bornAt:501},status:status(p),heartbeat:heartbeat(p)}).kind,'QUARANTINED');
 assert.equal(observe(p,r,{now:500+p.readyTimeoutMs,process:proc(p)}).kind,'TIMEOUT');
 assert.equal(observe(p,r,{now,process:null}).kind,'CRASH');
});
test('stop consults exact identity before signals or fallback; adoption fails closed',async()=>{
 const p=plan(); let signals=[],checks=0;
 const matching=proc(p),wrong={...matching,bornAt:501};
 const fake={
  clock:()=>now, ownsLease:async()=>true, readReceipt:async()=>receipt(p),inspect:async()=> (++checks===1?matching:wrong),
  stop:async id=>{signals.push(['stop',id.pid]);return true;}, waitExit:async()=>false,
  kill:async id=>{signals.push(['kill',id.pid]);return true;},
 };
 const sup=new SlotSupervisor(fake);
 const g=await sup.stop(p,receipt(p));
 assert.equal(g.kind,'QUARANTINED');assert.deepEqual(signals,[['stop',42]]);
 checks=0;fake.inspect=async()=>matching;
 assert.equal((await sup.adopt(p,receipt(p),{status:status(p),heartbeat:heartbeat(p)})).kind,'ADOPTED');
 assert.equal((await sup.adopt(p,receipt(p),{status:status(p)})).kind,'QUARANTINED');
 assert.equal(recoveryDecision({now,crashes:[10,20],checkpoint:'x',ownsExit:true}).kind,'LOST');
 assert.equal(recoveryDecision({now,crashes:[],checkpoint:'x',ownsExit:true}).kind,'RETRY');
 assert.equal(recoveryDecision({now,crashes:[],checkpoint:'x',ownsExit:false}).kind,'QUARANTINED');
 assert.equal(recoveryDecision({now,crashes:[],checkpoint:null,ownsExit:true}).kind,'LOST');
});

test('cold launch requires seal/lease/durable claim, never double spawns',async()=>{
 const p=plan();let count=0,records=0,allowed=true;
 const claims=new Set(),r=proc(p);
 const fake={
  clock:()=>now,ownsLease:async()=>allowed,verifyStage:async()=>true,
  claimStart:async(l,n)=>{if(claims.has(n))return false;claims.add(n);return true;},
  spawn:async(cmd,ctx)=>{count++;assert.equal(cmd.shell,false);assert.equal(ctx.host,'127.0.0.1');assert.equal(ctx.port,30001);return r;},
  recordReceipt:async()=>{records++;return true;},
 };
 const sup=new SlotSupervisor(fake),sealed={kind:'PREPARED',lease:p.lease,nonce:p.nonce};
 await assert.rejects(sup.start(p,{...sealed,nonce:'wrong'}),/Unsealed/);
 assert.equal((await sup.start(p,sealed)).kind,'STARTING');
 assert.equal((await sup.start(p,sealed)).process.pid,42);
 assert.equal((await new SlotSupervisor(fake).start(p,sealed)).reason,'launch-already-claimed');
 allowed=false;
 assert.equal((await sup.start(p,sealed)).reason,'stale-lease');
 assert.equal(count,1);assert.equal(records,1);
});
test('stale logs and fresh status cannot repair tampered identity or trust in launch inputs',async()=>{
 const p=await fixture();const staged=await stage(p);
 assert.equal(JSON.stringify(p).includes('SYNTHETIC_TEST_ONLY'),false);
 await writeFile(join(p.destination,'server.properties'),'server-ip=0.0.0.0\n');
 await assert.rejects(assertStaged(p,staged),/launch inputs changed/);
 const earlier={code:p.lease.code,slot:p.lease.slot,generation:p.lease.generation-1};
 const r=receipt(p);
 assert.equal(observe(p,r,{now,process:proc(p),status:status(p),heartbeat:{...heartbeat(p),lease:earlier}}).kind,'STARTING');
 assert.equal(observe(p,r,{now,process:proc(p),status:{...status(p),protocol:5},heartbeat:heartbeat(p)}).kind,'STARTING');
 assert.equal(observe(p,r,{now:50000,process:proc(p),status:status(p),heartbeat:heartbeat(p)}).kind,'STARTING');
 const checkpoint={verified:true,id:'CP3',gameCode:p.lease.code,version:p.game.version,generation:2,map:p.game.map.id,sha256:'a'.repeat(64)};
 assert.equal(checkpointLease(p,checkpoint).id,'CP3');
 assert.throws(()=>checkpointLease(p,{...checkpoint,version:'1.7.10'}),/checkpoint/);
 assert.throws(()=>checkpointLease(p,{...checkpoint,generation:3}),/checkpoint/);
});

test('structured map catalog uses matching metadata and rejects a different release',async()=>{
 const p=await fixture(), world=join(p.mapSource,'world');
 await mkdir(join(world,'region'),{recursive:true});
 // Fixture catalog mode is a separate private template root; leave the direct fixture intact.
 const structured=plan('1.8.9',{root:p.root,lease:{...lease,generation:4},game:{...game(),map:{...game().map,id:'catalog'}},
  profiles:[1,2,3].map(i=>({uuid:user(i),name:'MockJava'+i}))});
 const catalogWorld=join(structured.mapSource,'world');
 await mkdir(catalogWorld,{recursive:true});
 await writeFile(join(catalogWorld,'level.dat'),'unique catalog world');
 const descriptor=join(structured.mapSource,'map.json');
 const metadata={schema:1,id:'catalog',world:'world',version:'1.8.9'};
 await writeFile(descriptor,JSON.stringify(metadata));
 await stage(structured);
 assert.equal(await readFile(join(structured.destination,'world','level.dat'),'utf8'),'unique catalog world');
 const other=plan('1.8.9',{root:p.root,lease:{...lease,generation:5},game:{...game(),map:{...game().map,id:'catalog'}},
  profiles:[1,2,3].map(i=>({uuid:user(i),name:'MockJava'+i}))});
 await writeFile(descriptor,JSON.stringify({...metadata,version:'1.7.10'}));
 await assert.rejects(stage(other),/Map manifest/);
});

test('unacknowledged receipt stays quarantined across retries until durable reconciliation',async()=>{
 for(const failure of ['false','throw']){
  const p=plan(),i=proc(p),sealed={kind:'PREPARED',lease:p.lease,nonce:p.nonce};
  let claims=0,spawns=0, durable=null;
  const sup=new SlotSupervisor({
   clock:()=>now,ownsLease:async()=>true,verifyStage:async()=>true,
   claimStart:async()=>++claims===1,
   spawn:async()=>{spawns++;return i;},
   recordReceipt:async()=>{if(failure==='throw')throw Error('fake write lost');return false;},
   readReceipt:async()=>durable,inspect:async()=>i,
  });
  const a=await sup.start(p,sealed);
  assert.equal(a.kind,'QUARANTINED');
  assert.equal((await sup.start(p,sealed)).kind,'QUARANTINED');
  assert.equal(observe(p,a.receipt,{now,process:i,status:status(p),heartbeat:{...heartbeat(p),at:now}}).kind,'QUARANTINED');
  assert.equal((await sup.adopt(p,a.receipt,{status:status(p),heartbeat:{...heartbeat(p),at:now}})).kind,'QUARANTINED');
  durable={...a.receipt};
  const adopted=await sup.adopt(p,a.receipt,{status:status(p),heartbeat:{...heartbeat(p),at:now}});
  assert.equal(adopted.kind,'ADOPTED');assert.equal(adopted.receipt.committed,true);
  assert.equal((await sup.start(p,sealed)).committed,true);
  assert.equal(spawns,1);assert.equal(claims,1);
 }
});
test('existing owned receipt rejects stop/adoption replacement even with the same PID and nonce',async()=>{
 const p=plan(),i=proc(p),sealed={kind:'PREPARED',lease:p.lease,nonce:p.nonce};let signal=0,durable=null;
 const sup=new SlotSupervisor({
  clock:()=>now,ownsLease:async()=>true,verifyStage:async()=>true,claimStart:async()=>true,
  spawn:async()=>i,recordReceipt:async(r)=>{durable=r;return true;},readReceipt:async()=>durable,
  inspect:async()=>durable.process,stop:async()=>{signal++;return true;},waitExit:async()=>true,
 });
 const current=await sup.start(p,sealed);
 const impostor={...current,process:{...current.process,bornAt:501}};
 durable=impostor;
 assert.equal((await sup.adopt(p,impostor,{status:status(p),heartbeat:{...heartbeat(p),at:now}})).kind,'QUARANTINED');
 assert.equal((await sup.stop(p,impostor)).kind,'QUARANTINED');
 assert.equal(signal,0);assert.equal((await sup.start(p,sealed)).process.bornAt,500);
});
test('CLEAN safely replays after a successful rename, but blocks old nonce or ambiguous pair',async()=>{
 const p=await fixture();await stage(p);
 const stop={kind:'STOPPED',lease:p.lease,nonce:p.nonce,verified:true};
 const quarantined=await markForCleanup(p,stop);
 assert.deepEqual(await markForCleanup(p,stop),quarantined);
 await mkdir(p.destination);
 await assert.rejects(markForCleanup(p,stop),/ambiguous/i);
 const other=await fixture();await stage(other);
 const proof={kind:'STOPPED',lease:other.lease,nonce:other.nonce,verified:true};
 const q=await markForCleanup(other,proof);
 await writeFile(join(q.path,'.slot-lock.json'),JSON.stringify({lease:other.lease,nonce:'different'}));
 await assert.rejects(markForCleanup(other,proof),/identity|generation/i);
});
