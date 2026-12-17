import path from 'node:path';
import {realpath,lstat,readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createPlan,equalLease} from '../../phase3-slot-supervisor/src/plan.mjs';
import {stage,assertStaged,markForCleanup} from '../../phase3-slot-supervisor/src/stage.mjs';
import {SlotSupervisor,observe,checkpointLease as certificate} from '../../phase3-slot-supervisor/src/supervisor.mjs';

const must=(v,message)=>{if(!v)throw Error(message);};

/** Adapter for a fixture root below build/recipe-*. Does not implement spawning any executable. */
export class ArcadiaSlotPort {
 #o;#db;#super;#sealed=new WeakMap();
 constructor(options){
  this.#o=options;this.#db=options.db;
  const {child,clock}=options;
  must(child&&typeof clock==='function','missing isolated child adapter');
  this.#db.exec(`CREATE TABLE IF NOT EXISTS recipe_child_claim (
   slot TEXT NOT NULL, game TEXT NOT NULL, generation INTEGER NOT NULL, nonce TEXT NOT NULL,
   receipt TEXT, PRIMARY KEY(slot,game,generation));
  CREATE TABLE IF NOT EXISTS recipe_stage_intent(slot TEXT NOT NULL,game TEXT NOT NULL,generation INTEGER NOT NULL,
   nonce TEXT NOT NULL,destination TEXT NOT NULL,sealed INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(slot,game,generation));
  CREATE TABLE IF NOT EXISTS recipe_stage_proof(
   slot TEXT NOT NULL,game TEXT NOT NULL,generation INTEGER NOT NULL,proof TEXT NOT NULL,
   PRIMARY KEY(slot,game,generation));`);
  this.#super=new SlotSupervisor({
   clock,verifyStage:assertStaged,ownsLease:l=>this.#owns(l),
   claimStart:(l,n)=>this.#claim(l,n),
   recordReceipt:r=>this.#record(r),readReceipt:l=>this.#read(l),
   spawn:(args,meta)=>child.spawn(args,meta),inspect:p=>child.inspect(p),
   stop:id=>child.stop(id),waitExit:(id,ms)=>child.waitExit(id,ms),
   kill:typeof child.kill==='function'?(id)=>child.kill(id):undefined,
  });
 }
 #owns(l){return equalLease(l,this.#o.queue.lease(l.slot));}
 #submit(fn){
  this.#db.exec('BEGIN IMMEDIATE');
  try{const r=fn();this.#db.exec('COMMIT');return r;}
  catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 #claim(l,nonce){
  this.#o.queue.tick();
  return this.#submit(()=>{
   const w=this.#o.queue.work(l.slot);
   if(!equalLease(w?.lease,l)||!['START','RECOVER'].includes(w.action))return false;
   return this.#db.prepare('INSERT OR IGNORE INTO recipe_child_claim VALUES(?,?,?,?,NULL)').run(l.slot,l.code,l.generation,nonce).changes===1;
  });
 }
 #record(r){
  const l=r.lease;
  return this.#submit(()=>{
   // Keep the receipt of a real, claimed process even if the lease advanced during spawn.
   return this.#db.prepare('UPDATE recipe_child_claim SET receipt=? WHERE slot=? AND game=? AND generation=? AND nonce=? AND receipt IS NULL')
    .run(JSON.stringify(r),l.slot,l.code,l.generation,r.process.nonce).changes===1;
  });
 }
 #claimed(l){
  return this.#db.prepare('SELECT receipt FROM recipe_child_claim WHERE slot=? AND game=? AND generation=?').get(l.slot,l.code,l.generation);
 }
 #read(l){
  const found=this.#claimed(l);
  return found?.receipt?JSON.parse(found.receipt):null;
 }
 #intent(l){
  return this.#db.prepare('SELECT nonce,sealed,destination FROM recipe_stage_intent WHERE slot=? AND game=? AND generation=?').get(l.slot,l.code,l.generation);
 }
 #workOwns(l,action){
  const w=this.#o.queue.work(l.slot);return equalLease(w?.lease,l)&&w.action===action;
 }
 async #proveUnstarted(w){
  const l=w.lease, root=await this.#fixtureRoot(), staged=path.join(root,'slot-work',l.slot,l.code+'-g'+l.generation);
  try{await lstat(staged);throw Error('slot has filesystem effects');}
  catch(e){if(e.code!=='ENOENT')throw e;}
  return this.#submit(()=>{
   must(this.#workOwns(l,w.action)&&!this.#intent(l)&&!this.#claimed(l),'unstarted slot absence unproven');
   return {lease:l,verified:true};
  });
 }
 async archiveUnstarted(w){return {kind:'ARCHIVED',...await this.#proveUnstarted(w)};}
 async cleanUnstarted(w){return {kind:'CLEANED',...await this.#proveUnstarted(w)};}
 async proveAbsent(plan){
  return this.#submit(()=>{
   const l=plan.lease, intent=this.#intent(l);
   must(this.#workOwns(l,'ARCHIVE')&&intent?.nonce===plan.nonce&&intent.sealed===1&&!this.#claimed(l),'process absence unproven');
   return {kind:'STOPPED',lease:l,verified:true,nonce:plan.nonce};
  });
 }
 async #fixtureRoot(){
  const target=path.resolve(this.#o.root), allowed=path.resolve(import.meta.dirname,'..','build');
  const resolved=await realpath(target), parent=await realpath(allowed);
  const a=path.relative(allowed,target), b=path.relative(parent,resolved);
  must(/^recipe-[A-Za-z0-9_-]+$/.test(a)&&a===b,'slot recipe root must be a dedicated fixture directory');
  return resolved;
 }
 async prepare(w){
  must(this.#owns(w.lease),'stale slot task');
  const o=this.#o, root=await this.#fixtureRoot(), doc=await o.configFor(w);
  const plan=createPlan({root,lease:w.lease,game:doc,freeMiB:o.freeMiB,
    java8Path:o.java8Path,nonce:randomBytes(16).toString('hex'),profiles:await o.profilesFor(w)});
  must(this.#owns(w.lease),'stale slot task');
  // No config is exported from this sealed plan or subsequently logged.
  o.repo.prepareConfig(w.lease,doc);
  this.#submit(()=>{
   must(this.#workOwns(w.lease,w.action),'stale staging action');
   must(this.#db.prepare('INSERT OR IGNORE INTO recipe_stage_intent(slot,game,generation,nonce,destination) VALUES(?,?,?,?,?)')
      .run(w.lease.slot,w.lease.code,w.lease.generation,plan.nonce,plan.destination).changes===1,'staging already claimed');
  });
  const proof=await stage(plan);
  this.#submit(()=>{
   must(this.#db.prepare('UPDATE recipe_stage_intent SET sealed=1 WHERE slot=? AND game=? AND generation=? AND nonce=?')
    .run(w.lease.slot,w.lease.code,w.lease.generation,plan.nonce).changes===1,'staging intent missing');
   this.#db.prepare('INSERT INTO recipe_stage_proof VALUES(?,?,?,?)')
    .run(w.lease.slot,w.lease.code,w.lease.generation,JSON.stringify(proof));
  });
  this.#sealed.set(plan,proof);
  if(w.checkpoint!==null&&this.#workOwns(w.lease,w.action)){
   const info=await o.inspectCheckpoint?.(w.checkpoint);
   const lineage=certificate(plan,info);
   must(lineage.id===w.checkpoint,'wrong checkpoint id');
   must(this.#owns(w.lease),'stale slot task');
   must(await o.restoreCheckpoint?.(plan,lineage)===true,'checkpoint restore unproven');
  }
  return plan;
 }
 async reconcile(l,phase){
  const o=this.#o, intent=this.#intent(l);
  must(this.#owns(l)&&intent?.sealed===1,'durable staging intent missing');
  const w=o.queue.work(l.slot)??{lease:l,version:o.queue.game(l.code).version,map:o.queue.game(l.code).map,checkpoint:o.queue.game(l.code).checkpoint};
  const plan=createPlan({root:await this.#fixtureRoot(),lease:l,game:await o.configFor(w),freeMiB:o.freeMiB,
    java8Path:o.java8Path,nonce:intent.nonce,profiles:await o.profilesFor(w)});
  must(plan.destination===intent.destination,'staging destination mismatch');
  const stored=this.#db.prepare('SELECT proof FROM recipe_stage_proof WHERE slot=? AND game=? AND generation=?').get(l.slot,l.code,l.generation);
  must(stored?.proof,'durable staging seal missing');
  const seal=JSON.parse(stored.proof);
  let source=true;
  try {await lstat(plan.destination);}
  catch(e){if(e.code!=='ENOENT'||phase!=='CLEANING')throw e;source=false;}
  if(source) await assertStaged(plan,seal);
  else {
   // A previous CLEAN may have completed the rename but not committed queue.cleaned.
   const q=plan.quarantine, eq=(a,b)=>path.normalize(a).toLowerCase()===path.normalize(b).toLowerCase();
   must((await lstat(q)).isDirectory()&&eq(await realpath(q),q),'invalid cleanup quarantine');
   const marker=async(name)=>{
    const f=path.join(q,name), st=await lstat(f);
    must(st.isFile()&&st.nlink===1&&st.size<4096&&eq(await realpath(f),f),'invalid cleanup marker');
    return JSON.parse(await readFile(f,'utf8'));
   };
   const id=await marker('.slot-lock.json'), disk=await marker('.slot-ready.json');
   must(seal.kind==='PREPARED'&&seal.cwd===plan.destination&&equalLease(seal.lease,l)&&seal.nonce===plan.nonce&&
    equalLease(id.lease,l)&&id.nonce===plan.nonce&&equalLease(disk.lease,l)&&disk.nonce===plan.nonce&&
    disk.cwd===plan.destination&&disk.gameDigest===seal.gameDigest&&JSON.stringify(disk.digests)===JSON.stringify(seal.digests),
    'cleanup quarantine identity mismatch');
  }
  this.#sealed.set(plan,seal);
  const receipt=this.#read(l);
  must(receipt&&receipt.kind==='STARTING'&&receipt.committed===false&&equalLease(receipt.lease,l)&&receipt.process?.nonce===plan.nonce&&
   receipt.process.cwd===plan.destination&&Number.isSafeInteger(receipt.process.pid)&&receipt.process.pid>0,'durable process receipt missing or invalid');
  if(phase==='CLEANING'){
   const proof=observe(plan,{...receipt,committed:true},{now:o.clock(),process:await o.child.inspect(receipt.process.pid)});
   must(proof.kind==='CRASH'&&this.#owns(l),'cleanup process absence not proven');
   return {kind:'REHYDRATED',plan,receipt,stopped:{kind:'STOPPED',lease:l,verified:true,nonce:plan.nonce}};
  }
  const adopted=await this.#super.adopt(plan,receipt,{status:await o.child.status(plan),heartbeat:await o.child.heartbeat(plan)});
  must(adopted.kind==='ADOPTED'&&this.#owns(l),'process adoption not proven');
  return {kind:'ADOPTED',plan,receipt:adopted.receipt};
 }
 async start(plan){
  return this.#super.start(plan,this.#sealed.get(plan));
 }
 async recover(w){const plan=await this.prepare(w);return {plan,receipt:await this.start(plan)};}
 async observe(plan,receipt){
  const {child,clock}=this.#o;
  const current=await child.inspect(receipt.process.pid);
  const found=observe(plan,receipt,{now:clock(),process:current,
     ...(current===null?{}:{status:await child.status(plan),heartbeat:await child.heartbeat(plan)})});
  if(found.kind!=='CRASH')return found;
  const stop=await this.#super.stop(plan,receipt);
  return {...found,verified:stop.kind==='STOPPED'&&stop.verified===true};
 }
 stop(plan,receipt){return this.#super.stop(plan,receipt);}
 async archive(plan,stopped){
  must(this.#owns(plan.lease)&&stopped?.verified===true&&equalLease(stopped.lease,plan.lease),'no archive without stopped ownership');
  const result=await this.#o.archive?.(plan,stopped);
  must(result?.verified===true,'archive integrity unconfirmed');
  return result;
 }
 async checkpoint(plan,receipt){
  must(this.#owns(plan.lease),'stale checkpoint');
  const result=await this.#o.checkpoint?.(plan,receipt);
  must(result?.verified===true,'checkpoint integrity unconfirmed');
  return result;
 }
 async clean(plan,stop){
  must(this.#owns(plan.lease),'stale cleanup');
  const result=await markForCleanup(plan,stop);
  must(result.kind==='QUARANTINED_FILES','quarantine not confirmed');
  return {kind:'CLEANED',lease:result.lease};
 }
}
