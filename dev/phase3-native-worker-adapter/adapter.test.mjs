import test from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {Orchestrator,MemoryStore} from '../phase3-orchestrator/src/orchestrator.mts';
import {RecipeWorker} from '../phase3-integration/src/worker.mjs';
import {makeFixtureAdapter} from './adapter.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const slot='fk-1',code='FK7KQ2',id='de212aeb-b342-45ba-a40b-8b5a56fc9757';
const [host,a,b]=[1,2,3].map(n=>'10000000-0000-4000-8000-00000000000'+n);
test('worker pauses, proves stop, seals, archives, then restores new generation; reject false digests',async()=>{
 const build=path.join(import.meta.dirname,'build');await fs.mkdir(build,{recursive:true});
 const root=await fs.mkdtemp(path.join(build,'recipe-'));
 const queue=new Orchestrator(new MemoryStore(),()=>1000000,()=>true),trace=[];
 let adapted, forged=true, recovery, sealHash;
 const worldPath=plan=>path.join(plan.destination,'world');
 const base={
  async prepare(w){
   const plan={lease:w.lease,nonce:'fixture-'+w.lease.generation,destination:path.join(root,'slot-g'+w.lease.generation),game:{version:'26.3',map:{id:'vallee',world:'world'}}};
   await fs.mkdir(plan.destination);
   if(w.checkpoint){ await fs.mkdir(worldPath(plan)); await fs.writeFile(path.join(worldPath(plan),'level.dat'),'pristine generation');
    const doc=await adapted.inspectCheckpoint(w.checkpoint);
    await assert.rejects(adapted.restoreCheckpoint(plan,{lease:w.lease,id:doc.id,sha256:'f'.repeat(64)}),/lineage/);
    await adapted.restoreCheckpoint(plan,{lease:w.lease,id:doc.id,sha256:doc.sha256});
    recovery=plan;trace.push('restored');
   }else{
    await fs.mkdir(path.join(worldPath(plan),'players','data'),{recursive:true});
    await fs.writeFile(path.join(worldPath(plan),'level.dat'),'fixture terrain');
    await fs.writeFile(path.join(worldPath(plan),'players','data',host+'.dat'),'fixture inventory');
   }
   return plan;
  },
  async start(plan){trace.push('start');return {lease:plan.lease};},
  async observe(plan){return {kind:'READY',lease:plan.lease};},
  async stop(){throw Error('must not use ordinary forced-capable stop');},
  async archive(plan,stop){assert.equal(stop.graceful,true);trace.push('archived');return {kind:'ARCHIVED',lease:plan.lease};},
  async clean(plan){trace.push('cleaned');return {kind:'CLEANED',lease:plan.lease};},
 };
 adapted=await makeFixtureAdapter(root,base,{
  worldPath,owns(l,a){const w=queue.work(l.slot);return w?.lease?.code===l.code&&w.lease.generation===l.generation&&(w.action===a||a==='PREPARE_OR_RECOVER'&&['PREPARE','RECOVER'].includes(w.action));},
  async pauseJava(plan){trace.push('pause');return {kind:'PAUSED',verified:true,id,lease:plan.lease};},
  async stopJavaGracefully(plan){trace.push('stop');return {kind:'STOPPED',verified:true,graceful:true,lease:plan.lease,nonce:plan.nonce};},
  async sealJava({plan,worldManifestSha256}){
   trace.push('seal');const state={gameCode:code,generation:plan.lease.generation,checkpointId:id,status:'PAUSED',elapsedSeconds:3600,worldManifestSha256:forged?'0'.repeat(64):worldManifestSha256};
   const p={schema:1,sha256:sha(JSON.stringify(state)),state};const bytes=Buffer.from(JSON.stringify(p));sealHash=sha(bytes);return bytes;
  },
 });
 const worker=new RecipeWorker(queue,adapted.port);
 queue.book({code,host,players:[host,a,b],paid:true,version:'26.3',map:'vallee',durationMs:7200000}); assert.ok(queue.tryAssign());
 for(const result of ['PREPARED','STARTING','READY'])assert.equal(await worker.pump(slot),result);
 const initial=queue.lease(slot);queue.join(initial,host);queue.start(initial,host);queue.pause(initial,host);
 await assert.rejects(worker.pump(slot),/invalid PauseStore binding/);
 await assert.rejects(adapted.inspectCheckpoint(id),/ENOENT/);
 assert.equal(queue.game(code).phase,'CHECKPOINTING');forged=false;
 assert.equal(await worker.pump(slot),'CHECKPOINTED');
 const artifact=await adapted.inspectCheckpoint(id);assert.equal(artifact.pauseSha256,sealHash);
 assert.equal(await worker.pump(slot),'ARCHIVED');assert.equal(await worker.pump(slot),'CLEANED');
 assert.equal(queue.game(code).phase,'PAUSED');queue.resume(code,host);assert.ok(queue.tryAssign());
 for(const result of ['PREPARED','STARTING','READY'])assert.equal(await worker.pump(slot),result);
 assert.ok(recovery.lease.generation>initial.generation);
 assert.equal(await fs.readFile(path.join(worldPath(recovery),'players','data',host+'.dat'),'utf8'),'fixture inventory');
 const swap=(await fs.readdir(recovery.destination)).find(n=>n.startsWith('.world-restore-')); assert.equal(await fs.readFile(path.join(recovery.destination,swap,'pristine','level.dat'),'utf8'),'pristine generation'); const marker=JSON.parse(await fs.readFile(path.join(recovery.destination,'checkpoint','restore-receipt.json'),'utf8'));
 assert.equal(marker.sha256,artifact.sha256);assert.equal(marker.targetGeneration,recovery.lease.generation);
 assert.deepEqual(trace,['start','pause','stop','seal','seal','archived','cleaned','restored','start']);
 await fs.appendFile(path.join(root,'bundles',id,'world','level.dat'),' changed');
 await assert.rejects(adapted.inspectCheckpoint(id),/world archive changed/);
 console.log('FK_NORMAL_SEAM_PASS',root);
});