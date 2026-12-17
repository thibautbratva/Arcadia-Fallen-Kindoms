import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {makeManifest,restore} from '../phase3-world-checkpoint/checkpoint.mjs';

const must=(v,m)=>{if(!v)throw Error(m);};
const same=(a,b)=>a?.slot===b?.slot&&a?.code===b?.code&&a?.generation===b?.generation;
const sha=b=>createHash('sha256').update(b).digest('hex');
const isSha=s=>/^[a-f0-9]{64}$/.test(s);
const validId=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const inRoot=(root,p)=>{const rel=path.relative(root,p);return rel&&!rel.startsWith('..')&&!path.isAbsolute(rel);};
async function exclusive(file,bytes){
 const h=await fs.open(file,'wx');
 try{await h.writeFile(bytes);await h.sync();}finally{await h.close();}
}
async function small(file){
 const stat=await fs.lstat(file);
 must(stat.isFile()&&stat.nlink===1&&stat.size>0&&stat.size<2*1024*1024&&await fs.realpath(file)===file,'invalid artifact file');
 return fs.readFile(file);
}
function pauseInfo(bytes,lease,id,digest){
 const envelope=JSON.parse(bytes.toString('utf8')),s=envelope.state;
 must(envelope.schema===1&&envelope.sha256===sha(JSON.stringify(s))&&s.status==='PAUSED'&&
   s.gameCode===lease.code&&s.generation===lease.generation&&s.checkpointId===id&&s.worldManifestSha256===digest,'invalid PauseStore binding');
}
export async function makeFixtureAdapter(root,base,hooks){
 root=path.resolve(root);
 const prefix=path.join(import.meta.dirname,'build');
 must(path.dirname(root)===prefix&&/^recipe-[\w-]+$/.test(path.basename(root))&&await fs.realpath(root)===root,'isolated fixture root required');
 const bundles=path.join(root,'bundles');try{await fs.mkdir(bundles);}catch(e){if(e.code!=='EEXIST')throw e;}must((await fs.lstat(bundles)).isDirectory()&&await fs.realpath(bundles)===bundles,'unsafe bundle directory');
 const stopped=new Map(), pending=new Map(), sealedFor=new Map(), active=new Set();
 const key=l=>[l.slot,l.code,l.generation].join(':');
 const current=(l,a)=>must(hooks.owns(l,a)===true,'stale work');
 const folder=id=>{must(validId(id),'checkpoint id');return path.join(bundles,id);};
 async function inspectCheckpoint(id){
  const dir=folder(id);
  must(await fs.realpath(dir)===dir,'invalid artifact root');
  const doc=JSON.parse((await small(path.join(dir,'receipt.json'))).toString('utf8'));
  must(doc.id===id&&doc.version==='26.3'&&isSha(doc.sha256)&&isSha(doc.pauseSha256)&&
    doc.identity===doc.gameCode+'_GENERATION_'+doc.generation,'invalid artifact receipt');
  const bytes=await small(path.join(dir,'pause.json'));
  must(sha(bytes)===doc.pauseSha256,'pause file changed');
  pauseInfo(bytes,{code:doc.gameCode,generation:doc.generation},id,doc.sha256);
  must((await makeManifest(path.join(dir,'world'),doc.identity)).sha256===doc.sha256,'world archive changed');
  return {...doc,verified:true};
 }
 async function restoreCheckpoint(plan,lineage){
  const l=plan.lease;current(l,'PREPARE_OR_RECOVER');
  must(same(l,lineage.lease),'restore lease mismatch');
  const doc=await inspectCheckpoint(lineage.id);
  must(doc.sha256===lineage.sha256&&doc.generation<l.generation&&doc.gameCode===l.code&&doc.version===plan.game.version&&doc.map===plan.game.map.id,'checkpoint lineage mismatch');
  const dst=path.resolve(hooks.worldPath(plan)), pauseDir=path.join(plan.destination,'checkpoint');
  must(inRoot(root,dst)&&inRoot(plan.destination,dst)&&inRoot(root,pauseDir),'unsafe restore target');
  // Existing stage seeds a pristine map. Never overwrite it in place.
  const staging=await fs.mkdtemp(path.join(plan.destination,'.world-restore-'));
  const ready=path.join(staging,'ready'), pristine=path.join(staging,'pristine');
  await restore(path.join(folder(doc.id),'world'),ready,{identity:doc.identity,sha256:doc.sha256});
  current(l,'PREPARE_OR_RECOVER');
  let original;
  try{original=await fs.lstat(dst);}catch(e){if(e.code!=='ENOENT')throw e;}
  if(original){
   must(original.isDirectory()&&!original.isSymbolicLink()&&await fs.realpath(dst)===dst,'unsafe staged map');
   await fs.rename(dst,pristine);
  }
  current(l,'PREPARE_OR_RECOVER');
  await fs.rename(ready,dst);
  must((await makeManifest(dst,doc.identity)).sha256===doc.sha256,'restored map changed');
  current(l,'PREPARE_OR_RECOVER');
  await fs.mkdir(pauseDir);
  const bytes=await small(path.join(folder(doc.id),'pause.json'));
  must(sha(bytes)===doc.pauseSha256,'pause file changed during copy');
  await exclusive(path.join(pauseDir,l.code+'-'+doc.id+'.pause.json'),bytes);
  // Marker is written last. Caller passes verified metadata to new Java binding; no process should start before this.
  await exclusive(path.join(pauseDir,'restore-receipt.json'),JSON.stringify({id:doc.id,gameCode:doc.gameCode,generation:doc.generation,version:doc.version,map:doc.map,identity:doc.identity,sha256:doc.sha256,pauseSha256:doc.pauseSha256,targetGeneration:l.generation,nonce:plan.nonce}));
  current(l,'PREPARE_OR_RECOVER');return true;
 }
 const wrapped={
  async checkpoint(plan,receipt){
   const l=plan.lease,k=key(l);current(l,'CHECKPOINT');
   must(plan.game.version==='26.3'&&!active.has(k),'unsupported or already active');
   active.add(k);
   try{
    let existing=sealedFor.get(k);
    if(existing){await inspectCheckpoint(existing);current(l,'CHECKPOINT');return {kind:'CHECKPOINTED',lease:l,id:existing,verified:true};}
    const checkpoint=pending.get(k)??await hooks.pauseJava(plan,receipt);
    must(checkpoint?.kind==='PAUSED'&&checkpoint.verified===true&&same(checkpoint.lease,l)&&validId(checkpoint.id),'missing logical pause proof');
    current(l,'CHECKPOINT');
    pending.set(k,checkpoint); const stop=stopped.get(k)??await hooks.stopJavaGracefully(plan,receipt);
    must(stop?.kind==='STOPPED'&&stop.verified===true&&stop.graceful===true&&same(stop.lease,l)&&stop.nonce===plan.nonce,'verified graceful stop required');
    stopped.set(k,stop);current(l,'CHECKPOINT');
    const source=path.resolve(hooks.worldPath(plan));must(inRoot(root,source)&&inRoot(plan.destination,source),'unsafe source world');
    const identity=l.code+'_GENERATION_'+l.generation,digest=(await makeManifest(source,identity)).sha256;
    const partial=await fs.mkdtemp(path.join(bundles,'unpublished-'));
    await restore(source,path.join(partial,'world'),{identity,sha256:digest});
    current(l,'CHECKPOINT');
    const bytes=await hooks.sealJava({plan,checkpoint,worldManifestSha256:digest});
    must(Buffer.isBuffer(bytes),'missing Java seal');pauseInfo(bytes,l,checkpoint.id,digest);
    const record={id:checkpoint.id,gameCode:l.code,generation:l.generation,version:plan.game.version,map:plan.game.map.id,identity,sha256:digest,pauseSha256:sha(bytes)};
    await exclusive(path.join(partial,'pause.json'),bytes);
    await exclusive(path.join(partial,'receipt.json'),JSON.stringify(record));
    current(l,'CHECKPOINT');
    await fs.rename(partial,folder(checkpoint.id));
    sealedFor.set(k,checkpoint.id);await inspectCheckpoint(checkpoint.id);current(l,'CHECKPOINT');
    return {kind:'CHECKPOINTED',lease:l,id:checkpoint.id,verified:true};
   }finally{active.delete(k);}
  },
  async stop(plan,receipt){
   const l=plan.lease,k=key(l);current(l,'ARCHIVE');
   if(stopped.has(k)){must(stopped.get(k).nonce===plan.nonce,'stop proof nonce mismatch');return stopped.get(k);}
   return base.stop(plan,receipt);
  }
 };
 return {inspectCheckpoint,restoreCheckpoint,port:new Proxy(base,{get(target,k){const v=k in wrapped?wrapped[k]:target[k];return typeof v==='function'?v.bind(k in wrapped?wrapped:target):v;}})};
}