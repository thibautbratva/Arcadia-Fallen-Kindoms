
import * as fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {ArcadiaSlotPort} from '../phase3-integration/src/supervisor-port.mjs';
import {makeManifest,restore} from '../phase3-world-checkpoint/checkpoint.mjs';
import {RestoreClaims} from '../phase3-restore-claims/claims.mjs';

const must=(v,m)=>{if(!v)throw Error(m);};
const same=(a,b)=>a?.slot===b?.slot&&a?.code===b?.code&&a?.generation===b?.generation;
const version=v=>v==='1.8.9'||v==='1.7.10';
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const code=v=>typeof v==='string'&&/^[A-Z0-9]{4,16}$/.test(v);
const seg=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const sha=b=>createHash('sha256').update(b).digest('hex');
const pending='a'.repeat(64);
const eqPath=(a,b)=>path.normalize(a).toLowerCase()===path.normalize(b).toLowerCase();
const leases=l=>[l.slot,l.code,l.generation].join(':');
const matches=(a,b)=>a&&b&&a.pid===b.pid&&a.bornAt===b.bornAt&&a.nonce===b.nonce;
const inside=(root,p)=>{const s=path.relative(root,p);return s&&!s.startsWith('..')&&!path.isAbsolute(s);};
async function opt(p){try{return await fs.lstat(p);}catch(e){if(e.code!=='ENOENT')throw e;return null;}}
async function localDir(p){
 const stat=await fs.lstat(p);must(stat.isDirectory()&&!stat.isSymbolicLink()&&eqPath(await fs.realpath(p),p),'directory escaped');return p;
}
async function small(p,max=262145){
 const stat=await fs.lstat(p);
 must(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size>0&&stat.size<max&&eqPath(await fs.realpath(p),p),'invalid file');
 return fs.readFile(p);
}
async function fileDigest(p){
 const stat=await fs.lstat(p);
 must(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1&&stat.size>0&&stat.size<64*1024*1024&&eqPath(await fs.realpath(p),p),'invalid candidate file');
 const h=createHash('sha256');
 for await(const b of createReadStream(p))h.update(b);
 return h.digest('hex');
}
async function write(p,bytes){
 const h=await fs.open(p,'wx',0o600);try{await h.writeFile(bytes);await h.sync();}finally{await h.close();}
}
function pauseDoc(bytes,receipt, digest){
 const env=JSON.parse(bytes.toString('utf8')), s=env.state;
 must(env.schema===1&&s&&env.sha256===sha(JSON.stringify(s))&&
      s.gameCode===receipt.gameCode&&s.checkpointId===receipt.id&&s.generation===receipt.generation&&
      s.status==='PAUSED'&&s.worldManifestSha256===digest&&Number.isInteger(s.elapsedSeconds)&&s.elapsedSeconds>=0,
      'invalid native pause record');
 return s;
}
async function sealJava(java,jar,config,src,out,receipt,cwd){
 // The candidate CLI takes only canonical local paths plus the verified world digest, never credentials.
 const env={...process.env};for(const k of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(k))delete env[k];
 await new Promise((ok,no)=>{
   const p=spawn(java,['-Xmx192m','-cp',jar,'shop.arcadialife.fk.platform.LegacySeal',config,src,out,receipt.id,String(receipt.generation),receipt.sha256],
    {cwd,env,windowsHide:true,shell:false,stdio:'ignore'});
   const timer=setTimeout(()=>p.kill(),30000);
   p.once('error',e=>{clearTimeout(timer);no(e);});
   p.once('exit',(c,s)=>{clearTimeout(timer);c===0&&s===null?ok():no(Error('native seal did not complete'));});
 });
}

/**
 * Supply ArcadiaSlotPort's normal dependencies and a trusted, retained-child adapter.
 * child.console(process, command) must return the actual PID+birth timestamp+nonce and one exact Java ACK line.
 * child.gracefulExit(process) must return that same identity plus code/signal/forced/shutdownLogged evidence.
 * This module binds no network ports, emits no auth bypass, and leaves original deploy files untouched.
 */
export async function createLegacyResumePort(options){
 const {queue,child,legacyCandidateSha256:pin}=options;
 must(hex(pin)&&queue&&typeof child?.console==='function'&&typeof child.gracefulExit==='function','missing legacy dispatch binding');
 const root=await localDir(path.resolve(options.root)), bundle=path.join(root,'legacy-checkpoints');
 await fs.mkdir(bundle,{recursive:true});await localDir(bundle);
 const claimsFile=path.join(bundle,'restore-claims.sqlite');
 const priorDb=await opt(claimsFile);
 if(priorDb)must(priorDb.isFile()&&!priorDb.isSymbolicLink()&&priorDb.nlink===1&&eqPath(await fs.realpath(claimsFile),claimsFile),'invalid restore ledger');
 const claims=new RestoreClaims(claimsFile);
 const prepared=new Map(), stopped=new Map(), active=new Set(), launched=new Map();
 let port;
 const owns=(lease,actions)=>{
  must(same(queue.lease(lease.slot),lease),'stale legacy lease');
  if(actions){const w=queue.work(lease.slot);must(same(w?.lease,lease)&&actions.includes(w.action),'stale legacy action');}
 };
 const checkpointPath=plan=>path.join(plan.destination,'checkpoint');
 const plansJar=plan=>path.join(plan.destination,'plugins','ArcadiaFK.jar');
 const locate=s=>{must(id(s),'invalid checkpoint id');return path.join(bundle,s);};
 async function inspectLegacyCheckpoint(ck){
  const dir=await localDir(locate(ck));const doc=JSON.parse((await small(path.join(dir,'receipt.json'),8192)).toString('utf8'));
  must(doc.id===ck&&code(doc.gameCode)&&version(doc.version)&&seg(doc.map)&&seg(doc.world)&&hex(doc.sha256)&&hex(doc.pauseSha256)&&
     positive(doc.generation)&&doc.identity===doc.gameCode+'_GENERATION_'+doc.generation,'invalid legacy archive receipt');
  const bytes=await small(path.join(dir,'pause.json'));must(sha(bytes)===doc.pauseSha256,'pause artifact changed');
  pauseDoc(bytes,doc,doc.sha256);
  const manifest=await makeManifest(path.join(dir,'worlds'),doc.identity);
  must(manifest.sha256===doc.sha256,'world archive changed');
  const roots=JSON.parse(manifest.json).records.filter(e=>!e.path.includes('/')).map(e=>e.path).sort();
  must(JSON.stringify(roots)===JSON.stringify([doc.world,doc.world+'_nether',doc.world+'_the_end'].sort()),'world tree shape changed');
  return {...doc,verified:true};
 }
 async function restoreCheckpoint(plan,lineage){
  if(!version(plan.game.version))return options.restoreCheckpoint?.(plan,lineage);
  const l=plan.lease;owns(l,['PREPARE','RECOVER']);must(same(l,lineage.lease),'restore lease mismatch');
  must(plan.game.paid&&inside(root,plan.destination),'unsupported legacy plan');await localDir(plan.destination);
  const doc=await inspectLegacyCheckpoint(lineage.id);
  must(doc.sha256===lineage.sha256&&doc.generation<l.generation&&doc.gameCode===l.code&&doc.version===plan.game.version&&doc.map===plan.game.map.id&&doc.world===plan.game.map.world,'legacy checkpoint lineage mismatch');
  const move=await fs.mkdtemp(path.join(plan.destination,'legacy-restore-'));
  const ready=path.join(move,'ready'), old=path.join(move,'pristine');await fs.mkdir(old);
  await restore(path.join(locate(doc.id),'worlds'),ready,{identity:doc.identity,sha256:doc.sha256});
  const worlds=[doc.world,doc.world+'_nether',doc.world+'_the_end'];
  for(const name of worlds){
   owns(l,['PREPARE','RECOVER']);
   const target=path.join(plan.destination,name);
   if(await opt(target)){await localDir(target);await fs.rename(target,path.join(old,name));}
   await fs.rename(path.join(ready,name),target);
  }
  const cp=checkpointPath(plan);await fs.mkdir(cp);await localDir(cp);
  const bytes=await small(path.join(locate(doc.id),'pause.json'));must(sha(bytes)===doc.pauseSha256,'pause artifact changed during staging');
  await write(path.join(cp,l.code+'-'+doc.id+'.pause.json'),bytes);
  const {id:ck,gameCode,generation,version:ver,map,identity,sha256,pauseSha256}=doc;
  // Marker is written last. No launch permit is issued until staging and manifest validation finish.
  const marker={id:ck,gameCode,generation,version:ver,map,identity,sha256,pauseSha256,targetGeneration:l.generation,nonce:plan.nonce};
  const raw=JSON.stringify(marker);await write(path.join(cp,'restore-receipt.json'),raw);
  owns(l,['PREPARE','RECOVER']);
  prepared.set(leases(l),{plan,markerSha:sha(raw),doc});
  return true;
 }
 function modeOf(l){return queue.game(l.code)?.version;}
 const delegated=new Proxy(child,{get(target,key){const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
 const childDispatch=Object.create(null);
 for(const key of ['inspect','stop','waitExit','status','heartbeat','kill'])if(typeof child[key]==='function')childDispatch[key]=delegated[key];
 childDispatch.spawn=async(cmd,meta)=>{
  const l=meta.lease, ver=modeOf(l);
  must(!launched.has(leases(l)),'legacy dispatch already used');
  if(!version(ver))return child.spawn(cmd,meta);
  owns(l,['START','RECOVER']);
  must(meta.host==='127.0.0.1'&&[30001,30002].includes(meta.port)&&inside(root,cmd.cwd)&&cmd.shell===false&&
    cmd.args.filter(x=>x.startsWith('-Darcadia.generationNonce=')).length===1&&cmd.args.includes('-Darcadia.generationNonce='+meta.nonce),'unsupported legacy dispatch');
  await localDir(cmd.cwd);
  const jar=path.join(cmd.cwd,'plugins','ArcadiaFK.jar');must(await fileDigest(jar)===pin,'legacy candidate fingerprint mismatch');
  const flags=['-Darcadia.slot.enable=true','-Darcadia.slot.port='+meta.port];
  const game=queue.game(l.code), staged=prepared.get(leases(l));
  let claim;
  if(game.paid){
   flags.push('-Darcadia.checkpoint.enable=true','-Darcadia.checkpoint.generation='+l.generation,'-Darcadia.checkpoint.consumed=0');
   const cp=path.join(cmd.cwd,'checkpoint');
   if(game.checkpoint){
    must(staged?.doc.id===game.checkpoint&&meta.nonce===staged?.plan.nonce,'sealed restore staging unavailable');
    await localDir(cp);
    must(sha(await small(path.join(cp,'restore-receipt.json'),8192))===staged.markerSha,'restore marker changed before launch');
    const archive=await inspectLegacyCheckpoint(staged.doc.id);
    must(archive.sha256===staged.doc.sha256&&archive.pauseSha256===staged.doc.pauseSha256,'restore archive was changed');
    const envelope=await small(path.join(cp,l.code+'-'+archive.id+'.pause.json'));
    must(sha(envelope)===archive.pauseSha256,'native staged pause record changed');
    for(const n of [archive.world,archive.world+'_nether',archive.world+'_the_end']){
      const stagedWorld=await makeManifest(path.join(cmd.cwd,n),archive.identity);
      const archivedWorld=await makeManifest(path.join(locate(archive.id),'worlds',n),archive.identity);
      must(stagedWorld.sha256===archivedWorld.sha256,'legacy staged world changed before launch');
    }
    const lineage={game:l.code,checkpoint:archive.id,source:archive.generation,sealed:archive.pauseSha256};
    owns(l,['START','RECOVER']);
    claims.register(lineage);
    claim=claims.reserve({...lineage,target:l.generation,slot:l.slot});must(claim,'replayed legacy restore');
    flags.push('-Darcadia.restore.markerSha256='+staged.markerSha);
   }else{
    must(!staged&&!await opt(cp),'new game has checkpoint state');
    await fs.mkdir(cp);flags.push('-Darcadia.checkpoint.newGame=true');
   }
  }else must(!game.checkpoint&&!staged,'unentitled checkpoint');
  try{
   owns(l,['START','RECOVER']);
   const insertion=cmd.args.indexOf('-jar');must(insertion>=0,'invalid Java invocation');
   const args=[...cmd.args.slice(0,insertion),...flags,...cmd.args.slice(insertion)];
   const result=await child.spawn({...cmd,args},meta);
   if(claim)launched.set(leases(l),{claim,process:result,lease:l});
   return result;
  }catch(e){if(claim)claims.settle(claim,'UNCERTAIN');throw e;}
 };
 const app={
  ...options,child:childDispatch,
  async inspectCheckpoint(ck){
   const f=await opt(locate(ck));
   return f?inspectLegacyCheckpoint(ck):options.inspectCheckpoint?.(ck);
  },
  restoreCheckpoint,
  async checkpoint(plan,receipt){
   if(!version(plan.game.version))return options.checkpoint?.(plan,receipt);
   const l=plan.lease,k=leases(l);
   owns(l,['CHECKPOINT']);
   must(plan.game.paid&&receipt.committed===true&&same(receipt.lease,l)&&receipt.process?.nonce===plan.nonce&&
        eqPath(receipt.process.cwd,plan.destination)&&!active.has(k),'invalid legacy checkpoint owner');
   active.add(k);
   try{
    await localDir(plan.destination);
    const cp=await localDir(checkpointPath(plan));
    const intent=path.join(cp,'legacy-pause-request.json');
    if(!await opt(intent))await write(intent,JSON.stringify({id:randomUUID(),generation:l.generation,code:l.code,nonce:plan.nonce}));
    const request=JSON.parse((await small(intent,1024)).toString('utf8'));
    must(id(request.id)&&request.generation===l.generation&&request.code===l.code&&request.nonce===plan.nonce,'invalid pause request');
    const doc={id:request.id,gameCode:l.code,generation:l.generation,version:plan.game.version,map:plan.game.map.id,world:plan.game.map.world,identity:l.code+'_GENERATION_'+l.generation};
    const owned=await child.inspect(receipt.process.pid);
    must(matches(owned,receipt.process),'missing live retained child for pause');
    must(await fileDigest(plansJar(plan))===pin,'legacy candidate changed before checkpoint');
    owns(l,['CHECKPOINT']);
    const ack=await child.console(receipt.process,'fkctl pause '+plan.nonce+' '+request.id);
    const re=new RegExp('^FK_CHECKPOINT_PAUSED id='+request.id+' generation='+l.generation+' elapsed=(\\d+)$');
    const seen=typeof ack?.line==='string'?re.exec(ack.line):null;
    must(matches(ack,receipt.process)&&seen,'native pause not confirmed');
    const fname=l.code+'-'+doc.id+'.pause.json';
    const provisional=pauseDoc(await small(path.join(cp,fname)),doc,pending);
    must(provisional.elapsedSeconds===Number(seen[1]),'native pause time mismatch');
    owns(l,['CHECKPOINT']);
    const result=await port.stop(plan,receipt);
    const clean=await child.gracefulExit(receipt.process);
    must(result.kind==='STOPPED'&&result.verified===true&&matches(clean,receipt.process)&&clean.code===0&&clean.signal===null&&clean.forced===false&&clean.shutdownLogged===true,'graceful exit proof required for legacy pause');
    stopped.set(k,result);
    owns(l,['CHECKPOINT']);
    // Direct child of slot root: LegacySeal confirms its output does not overwrite staged checkpoint/source.
    const building=await fs.mkdtemp(path.join(path.dirname(plan.destination),'legacy-building-'));
    const provisionalTree=path.join(building,'worlds');await fs.mkdir(provisionalTree);
    for(const n of [doc.world,doc.world+'_nether',doc.world+'_the_end']){
     const native=path.join(plan.destination,n), m=await makeManifest(native,doc.identity);
     await restore(native,path.join(provisionalTree,n),{identity:doc.identity,sha256:m.sha256});
    }
    doc.sha256=(await makeManifest(provisionalTree,doc.identity)).sha256;
    await sealJava(options.java8Path,plansJar(plan),path.join(plan.destination,'game.json'),cp,building,doc,plan.destination);
    const sealed=await small(path.join(building,fname));
    pauseDoc(sealed,doc,doc.sha256);doc.pauseSha256=sha(sealed);
    const unpublished=await fs.mkdtemp(path.join(bundle,'legacy-unpublished-'));
    await restore(provisionalTree,path.join(unpublished,'worlds'),{identity:doc.identity,sha256:doc.sha256});
    await write(path.join(unpublished,'pause.json'),sealed);
    await write(path.join(unpublished,'receipt.json'),JSON.stringify(doc));
    owns(l,['CHECKPOINT']);must(!await opt(locate(doc.id)),'checkpoint already published');
    await fs.rename(unpublished,locate(doc.id));await inspectLegacyCheckpoint(doc.id);
    owns(l,['CHECKPOINT']);
    return {kind:'CHECKPOINTED',lease:l,id:doc.id,verified:true};
   }finally{active.delete(k);}
  },
  async archive(plan,result){
   if(!version(plan.game.version)||!stopped.has(leases(plan.lease)))return options.archive?.(plan,result);
   const l=plan.lease;owns(l,['ARCHIVE']);
   const pointer=queue.game(l.code)?.checkpoint;
   const archive=await inspectLegacyCheckpoint(pointer);
   must(archive.generation===l.generation&&archive.gameCode===l.code&&result.nonce===plan.nonce,'legacy archive stop mismatch');
   return {kind:'ARCHIVED',lease:l,verified:true};
  }
 };
 port=new ArcadiaSlotPort(app);
 const confirm=async(result,plan)=>{
  const k=leases(plan.lease), waiting=launched.get(k);
  if(!waiting)return result;
  if(result.kind==='READY'){
   owns(plan.lease);
   must(matches(waiting.process,await child.inspect(waiting.process.pid)),'restore ready process identity mismatch');
   claims.settle(waiting.claim,'ACCEPTED');launched.delete(k);
  }else if(['TIMEOUT','CRASH','QUARANTINED'].includes(result.kind)){
   claims.settle(waiting.claim,'UNCERTAIN');launched.delete(k);
  }
  return result;
 };
 return new Proxy(port,{get(target,key){
  if(key==='inspectLegacyCheckpoint')return inspectLegacyCheckpoint;
  if(key==='closeLegacyResumePort')return ()=>{
    must(!active.size,'legacy checkpoint still in flight');for(const waiting of launched.values())claims.settle(waiting.claim,'UNCERTAIN');launched.clear();claims.close();
  };
  if(key==='observe')return async(plan,receipt)=>confirm(await target.observe(plan,receipt),plan);
  if(key==='stop')return async(plan,receipt)=>{
    const prior=stopped.get(leases(plan.lease));
    if(prior){owns(plan.lease,['ARCHIVE']);must(prior.nonce===plan.nonce,'stop lease mismatch');return prior;}
    return target.stop(plan,receipt);
  };
  if(key==='clean')return async(plan,receipt)=>{
    const answer=await target.clean(plan,receipt);
    const k=leases(plan.lease);stopped.delete(k);prepared.delete(k);return answer;
  };
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }});
}

