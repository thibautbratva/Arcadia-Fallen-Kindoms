
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {join as j, dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {Orchestrator} from '../phase3-orchestrator/src/orchestrator.mts';
import {SqliteStore} from '../phase3-orchestrator/src/sqlite-store.mts';
import {SqliteRecipeRepository} from '../phase3-integration/src/repository.mjs';
import {RecipeWorker} from '../phase3-integration/src/worker.mjs';
import {createLegacyResumePort} from './legacy-port.mjs';

const home=import.meta.dirname, stageBuild=j(home,'..','phase3-integration','build');
const proof=j(home,'worker-proof-axAGqS','1.8.9-original'), jar=j(home,'build-worker','ArcadiaFK-Legacy-Resume-worker-candidate.jar');
const java8='C:\\Program Files\\Java\\jre1.8.0_503\\bin\\java.exe';
const hash=x=>createHash('sha256').update(x).digest('hex');
const now=()=>1000000;
const stopOutcome=async id=>({...id,code:0,signal:null,forced:false,shutdownLogged:true});
async function fixture(t,{forced=false}={}){
 await fs.mkdir(stageBuild,{recursive:true});
 const root=await fs.mkdtemp(j(stageBuild,'recipe-legacy-port-')), tmp=j(root,'slot-history');
 await fs.mkdir(tmp);const db=new DatabaseSync(j(root,'supervisor.sqlite'));
 t.after(()=>db.close());
 const g=JSON.parse(await fs.readFile(j(proof,'game.json'),'utf8'));
 const rows=JSON.parse(await fs.readFile(j(proof,'whitelist.json'),'utf8'));
 const players=rows.map(r=>r.uuid), gcode=g.gameCode;
 let q,repo; q=new Orchestrator(new SqliteStore(db),now,id=>repo.linked(id)); repo=new SqliteRecipeRepository(db,{queue:q,modernProtocol:777});
 for(let i=0;i<players.length;i++)db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(players[i],(12345678901234567n+BigInt(i)).toString());
 for(const [rel,value] of [
  ['templates/fk-base/1.8.9/server.jar','INERT test asset: no socket'],
  ['templates/fk-base/1.8.9/plugins/ArcadiaFK.jar',await fs.readFile(jar)],
  ['templates/fk-base/1.8.9/plugins/ArcadiaGuard.jar','INERT guard file for adapter-path checking'],
  ['templates/fk-base/1.8.9/eula.txt','eula=true\n'],
  ['templates/fk-base/1.8.9/spigot.yml','settings:\n  bungeecord: true\n'],
  ['templates/maps/1.8.9/vallee/level.dat','pristine map'],
  ['templates/maps/1.8.9/vallee/region/r.0.0.mca','pristine chunk'],
 ]){
  const dst=j(root,rel);await fs.mkdir(dirname(dst),{recursive:true});await fs.writeFile(dst,value);
 }
 const oldArtifacts=(await fs.readdir(j(proof,'checkpoint'))).filter(x=>x.endsWith('.pause.json'));
 assert.equal(oldArtifacts.length,1);
 const original=JSON.parse(await fs.readFile(j(proof,'checkpoint',oldArtifacts[0]),'utf8'));
 let spawned=[], live=null;
 const child={
  async spawn(cmd,about){
   assert.equal(cmd.shell,false);assert.equal(about.host,'127.0.0.1');
   const id={pid:20000+spawned.length,bornAt:now(),nonce:about.nonce,exe:cmd.exe,cwd:cmd.cwd,port:about.port,bind:about.host};
   spawned.push({cmd,about,id});live=id;
   if(spawned.length===1){
    for(const n of ['world','world_nether','world_the_end']){
      await fs.mkdir(j(cmd.cwd,n),{recursive:true});
      await fs.writeFile(j(cmd.cwd,n,'level.dat'),'after-runtime '+n);
    }
    await fs.mkdir(j(cmd.cwd,'world','playerdata'));await fs.writeFile(j(cmd.cwd,'world','playerdata',g.host+'.dat'),'fixture inventory state');
   }else{
    for(const n of ['world','world_nether','world_the_end']) assert.equal(await fs.readFile(j(cmd.cwd,n,'level.dat'),'utf8'),'after-runtime '+n);
    assert.equal(await fs.readFile(j(cmd.cwd,'world','playerdata',g.host+'.dat'),'utf8'),'fixture inventory state');
   }
   return id;
  },
  async inspect(pid){return live?.pid===pid?live:null;},
  async status(plan){return {ok:true,host:plan.bind,port:plan.port,ownerPid:live.pid,protocol:47};},
  async heartbeat(plan){return {lease:plan.lease,nonce:plan.nonce,version:'1.8.9',pid:live.pid,at:now(),ready:true,authenticated:true};},
  async stop(id){assert.deepEqual(id,live);live=null;return true;},
  async waitExit(){return true;},
  async gracefulExit(id){return forced?{...await stopOutcome(id),forced:true}:stopOutcome(id);},
  async console(id,command){
   assert.deepEqual(id,live);const [ctl,action,nonce,ck]=command.split(' ');
   assert.equal(ctl,'fkctl');assert.equal(action,'pause');assert.equal(nonce,id.nonce);
   const state={...original.state,checkpointId:ck};const bytes={schema:1,sha256:hash(JSON.stringify(state)),state};
   await fs.writeFile(j(id.cwd,'checkpoint',gcode+'-'+ck+'.pause.json'),JSON.stringify(bytes),{flag:'wx'});
   return {...id,line:'FK_CHECKPOINT_PAUSED id='+ck+' generation='+state.generation+' elapsed='+state.elapsedSeconds};
  },
 };
 const port=await createLegacyResumePort({db,queue:q,repo,root,clock:now,java8Path:java8,freeMiB:7000,
  configFor:()=>g,profilesFor:()=>rows,child,legacyCandidateSha256:await hash(await fs.readFile(jar))});
 t.after(()=>port.closeLegacyResumePort()); const w=new RecipeWorker(q,port);
 q.book({code:gcode,host:g.host,players,paid:true,version:'1.8.9',map:'vallee',durationMs:g.rules.maxSeconds*1000});
 const first=q.tryAssign();for(const key of ['PREPARED','STARTING','READY'])assert.equal(await w.pump(first.slot),key);
 q.join(first,g.host);q.start(first,g.host);q.pause(first,g.host);
 return {root,db,q,w,first,spawned,g,port,tmp};
}

test('normal ArcadiaSlotPort wiring: guarded initial/restore flags, immutable worlds, fresh durable claim',async t=>{
 const h=await fixture(t);const {q,w,first,g,spawned,tmp}=h;
 assert.ok(spawned[0].cmd.args.includes('-Darcadia.checkpoint.newGame=true'));
 assert.ok(spawned[0].cmd.args.includes('-Darcadia.slot.enable=true'));
 for(const key of ['CHECKPOINTED','ARCHIVED','CLEANED'])assert.equal(await w.pump(first.slot),key);
 assert.equal(q.game(first.code).phase,'PAUSED');const id=q.game(first.code).checkpoint;
 const archive=j(h.root,'legacy-checkpoints',id);const receipts=JSON.parse(await fs.readFile(j(archive,'receipt.json'),'utf8'));
 assert.equal(receipts.generation,first.generation);assert.equal(receipts.version,'1.8.9');
 q.resume(first.code,g.host);const next=q.tryAssign();assert.equal(next.generation,first.generation+1);
 for(const key of ['PREPARED','STARTING','READY'])assert.equal(await w.pump(next.slot),key);
 assert.equal(spawned.length,2);
 assert.ok(spawned[1].cmd.args.find(x=>x.startsWith('-Darcadia.restore.markerSha256=')));
 assert.ok(!spawned[1].cmd.args.includes('-Darcadia.checkpoint.newGame=true'));
 assert.equal(q.game(first.code).phase,'READY');
 const proof=await h.port.inspectLegacyCheckpoint(id);
 assert.equal(proof.sha256,receipts.sha256);
});

test('forced child termination cannot publish or advance pause',async t=>{
 const h=await fixture(t,{forced:true});const {first,q,w}=h;
 await assert.rejects(w.pump(first.slot),/graceful exit proof/);
 assert.equal(q.game(first.code).phase,'CHECKPOINTING');
 const files=await fs.readdir(j(h.root,'legacy-checkpoints'));
 assert.ok(!files.some(s=>/^[a-f0-9-]{36}$/.test(s)));
});

