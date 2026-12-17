import path from 'node:path';
import {assertPlan,equalLease,need} from './plan.mjs';

const w=path.win32;
const at=v=>Number.isSafeInteger(v)&&v>=0;
const eqPath=(a,b)=>typeof a==='string'&&typeof b==='string'&&w.isAbsolute(a)&&w.isAbsolute(b)
 &&w.normalize(a).toLowerCase()===w.normalize(b).toLowerCase();
const result=(p,kind,detail={})=>Object.freeze({kind,lease:p.lease,...detail});
function planOwns(p,q){
 return !!q&&Number.isSafeInteger(q.pid)&&q.pid>0&&at(q.bornAt)&&q.nonce===p.nonce
  &&eqPath(q.exe,p.command.exe)&&eqPath(q.cwd,p.destination)&&q.port===p.port&&q.bind===p.bind;
}
function sameProcess(p,a,b){
 return planOwns(p,a)&&planOwns(p,b)&&a.pid===b.pid&&a.bornAt===b.bornAt;
}
function validReceipt(p,r){
 return !!r&&equalLease(p.lease,r.lease)&&planOwns(p,r.process)
  &&at(r.startedAt)&&r.process.bornAt<=r.startedAt;
}
function requireReceipt(p,r){assertPlan(p);need(validReceipt(p,r),'Invalid ownership receipt');}
function sameReceipt(p,a,b){
 return validReceipt(p,a)&&validReceipt(p,b)&&sameProcess(p,a.process,b.process)&&a.startedAt===b.startedAt;
}
function committedReceipt(p,r){
 return result(p,'STARTING',{process:Object.freeze({...r.process}),startedAt:r.startedAt,committed:true});
}
function freshLivingProof(p,r,d){
 const h=d.heartbeat,s=d.status;
 return s?.ok===true&&s.host===p.bind&&s.port===p.port&&s.ownerPid===r.process.pid&&s.protocol===p.nativeProtocol
  &&h?.ready===true&&h.authenticated===true&&equalLease(h.lease,p.lease)&&h.nonce===p.nonce
  &&h.pid===r.process.pid&&h.version===p.game.version&&at(h.at)&&h.at>=r.startedAt&&h.at<=d.now&&d.now-h.at<=30000;
}
/** Requires authoritative process identity, status AND authenticated plugin heartbeat. */
export function observe(p,receipt,{now,process,status,heartbeat}={}){
 requireReceipt(p,receipt);need(at(now)&&now>=receipt.startedAt,'Invalid observation clock');
 if(receipt.committed!==true)return result(p,'QUARANTINED',{reason:'durable-receipt-unconfirmed'});
 if(process===null)return result(p,'CRASH',{reason:'owned-child-exited'});
 if(!sameProcess(p,receipt.process,process))return result(p,'QUARANTINED',{reason:'process-identity-not-proven'});
 if(freshLivingProof(p,receipt,{now,process,status,heartbeat}))return result(p,'READY');
 if(now-receipt.startedAt>=p.readyTimeoutMs)return result(p,'TIMEOUT',{reason:'readiness-proof-missing'});
 return result(p,'STARTING');
}
/** Includes the current crash; third incident in a rolling 30 min period is terminal. */
export function recoveryDecision({now,crashes,checkpoint,ownsExit}={}){
 need(at(now)&&Array.isArray(crashes)&&crashes.every(x=>at(x)&&x<=now),'Invalid crash history');
 if(ownsExit!==true)return {kind:'QUARANTINED',reason:'unverified-process-exit'};
 const count=1+crashes.filter(t=>now-t<30*60000).length;
 if(count>=3)return {kind:'LOST',count,reason:'crash-limit'};
 if(typeof checkpoint!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(checkpoint))return {kind:'LOST',count,reason:'no-verified-checkpoint-pointer'};
 return {kind:'RETRY',checkpoint,count,requiresNewLease:true};
}
/** Checks metadata for a new generation; restoring the save itself is a caller-owned port. */
export function checkpointLease(p,archived){
 assertPlan(p);
 need(archived?.verified===true&&typeof archived.id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(archived.id)
  &&archived.gameCode===p.lease.code&&archived.version===p.game.version&&archived.map===p.game.map.id
  &&typeof archived.sha256==='string'&&/^[a-f0-9]{64}$/.test(archived.sha256)
  &&at(archived.generation)&&archived.generation>0&&archived.generation<p.lease.generation,'Unverified or incompatible checkpoint');
 return Object.freeze({lease:p.lease,id:archived.id,sha256:archived.sha256});
}

export class SlotSupervisor {
 #io;
 #active=new Set();
 #receipts=new Map();
 constructor(io){need(io&&typeof io.clock==='function','Supervisor clock required');this.#io=io;}
 async #one(p,run){
  assertPlan(p);
  need(!this.#active.has(p.lease.slot),'Slot effect already in flight');
  this.#active.add(p.lease.slot);
  try{return await run();}finally{this.#active.delete(p.lease.slot);}
 }
 async #owns(p){return typeof this.#io.ownsLease==='function'&&await this.#io.ownsLease(p.lease)===true;}
 async #durable(p,receipt){
  if(typeof this.#io.readReceipt!=='function')return false;
  try{return sameReceipt(p,receipt,await this.#io.readReceipt(p.lease));}
  catch{return false;}
 }
 #retains(p,item){return !!item&&equalLease(item.lease,p.lease)&&item.nonce===p.nonce;}
 #matchesLocal(p,item,receipt){return this.#retains(p,item)&&sameReceipt(p,item.receipt,receipt);}
 #remember(p,receipt,committed){this.#receipts.set(p.lease.slot,{lease:p.lease,nonce:p.nonce,receipt,committed});}
 async start(p,sealedProof){
  return this.#one(p,async ()=>{
   if(!await this.#owns(p))return result(p,'QUARANTINED',{reason:'stale-lease'});
   const previous=this.#receipts.get(p.lease.slot);
   if(previous){
    if(!this.#retains(p,previous))return result(p,'QUARANTINED',{reason:'prior-generation-still-owned'});
    if(previous.committed===true&&validReceipt(p,previous.receipt))return previous.receipt;
    return result(p,'QUARANTINED',{receipt:previous.receipt,reason:'receipt-or-lease-unconfirmed'});
   }
   need(typeof this.#io.verifyStage==='function'&&typeof this.#io.spawn==='function'
    &&typeof this.#io.claimStart==='function'&&typeof this.#io.recordReceipt==='function','Missing durable launch adapter');
   need(sealedProof?.kind==='PREPARED'&&sealedProof.nonce===p.nonce&&equalLease(p.lease,sealedProof.lease),'Unsealed stage');
   need(await this.#io.verifyStage(p,sealedProof)===true,'Unverified stage');
   if(!await this.#owns(p))return result(p,'QUARANTINED',{reason:'stale-lease'});
   // The port atomically checks lease and records pending launch before spawning.
   try{
    if(await this.#io.claimStart(p.lease,p.nonce)!==true)return result(p,'QUARANTINED',{reason:'launch-already-claimed'});
   }catch{
    this.#remember(p,null,false);
    return result(p,'QUARANTINED',{reason:'launch-claim-unconfirmed'});
   }
   this.#remember(p,null,false);
   if(!await this.#owns(p))return result(p,'QUARANTINED',{reason:'stale-lease-before-spawn'});
   let child;
   try{child=await this.#io.spawn(p.command,{lease:p.lease,nonce:p.nonce,host:p.bind,port:p.port});}
   catch{return result(p,'QUARANTINED',{reason:'spawn-outcome-unconfirmed'});}
   if(!planOwns(p,child))return result(p,'QUARANTINED',{reason:'child-identity-unconfirmed'});
   const startedAt=this.#io.clock();
   if(!at(startedAt)||startedAt<child.bornAt)return result(p,'QUARANTINED',{reason:'child-clock-unconfirmed'});
   const receipt=result(p,'STARTING',{process:Object.freeze({...child}),startedAt,committed:false});
   this.#remember(p,receipt,false);
   try{
    if(await this.#io.recordReceipt(receipt)!==true||!await this.#owns(p)){
      return result(p,'QUARANTINED',{receipt,reason:'receipt-or-lease-unconfirmed'});
    }
   }catch{return result(p,'QUARANTINED',{receipt,reason:'receipt-or-lease-unconfirmed'});}
   const confirmed=committedReceipt(p,receipt);
   this.#remember(p,confirmed,true);
   return confirmed;
  });
 }
 async stop(p,receipt){
  return this.#one(p,async ()=>{
   requireReceipt(p,receipt);
   const quarantine=reason=>result(p,'QUARANTINED',{reason});
   const stopped=async()=>{
    if(!await this.#owns(p))return quarantine('stale-lease-after-exit');
    if(this.#matchesLocal(p,this.#receipts.get(p.lease.slot),receipt))this.#receipts.delete(p.lease.slot);
    return result(p,'STOPPED',{verified:true,nonce:p.nonce});
   };
   if(!await this.#owns(p))return quarantine('stale-lease');
   const retained=this.#receipts.get(p.lease.slot);
   if(retained&&(!this.#retains(p,retained)||(retained.receipt&&!this.#matchesLocal(p,retained,receipt)))){
    return quarantine('different-owned-receipt');
   }
   if(!this.#matchesLocal(p,retained,receipt)&&!await this.#durable(p,receipt))return quarantine('stop-receipt-not-proven');
   if(retained&&!retained.receipt)this.#remember(p,receipt,false);
   // inspect returns null only for proven absence. An error/undefined is not absence.
   const live=await this.#io.inspect(receipt.process.pid);
   if(live===null)return stopped();
   if(!sameProcess(p,receipt.process,live))return quarantine('process-identity-not-proven');
   if(!await this.#owns(p))return quarantine('stale-lease');
   // Adapter must signal a retained handle/start identity atomically, not a naked PID.
   if(await this.#io.stop(live)!==true)return quarantine('graceful-stop-unconfirmed');
   if(await this.#io.waitExit(live,10000)===true)return stopped();
   const after=await this.#io.inspect(receipt.process.pid);
   if(after===null)return stopped();
   if(!sameProcess(p,receipt.process,after))return quarantine('process-identity-changed');
   if(!await this.#owns(p))return quarantine('stale-lease');
   if(typeof this.#io.kill!=='function'||await this.#io.kill(after)!==true)return quarantine('owned-process-still-alive');
   return await this.#io.waitExit(after,4000)===true?stopped():quarantine('owned-process-still-alive');
  });
 }
 async adopt(p,receipt,{status,heartbeat}={}){
  return this.#one(p,async ()=>{
   requireReceipt(p,receipt);
   if(!await this.#owns(p))return result(p,'QUARANTINED',{reason:'stale-lease'});
   const retained=this.#receipts.get(p.lease.slot);
   if(retained&&(!this.#retains(p,retained)||(retained.receipt&&!this.#matchesLocal(p,retained,receipt)))){
    return result(p,'QUARANTINED',{reason:'different-owned-receipt'});
   }
   if(!await this.#durable(p,receipt))return result(p,'QUARANTINED',{reason:'durable-receipt-unconfirmed'});
   const confirmed=committedReceipt(p,receipt);
   const d=observe(p,confirmed,{now:this.#io.clock(),process:await this.#io.inspect(receipt.process.pid),status,heartbeat});
   if(d.kind!=='READY'||!await this.#owns(p))return result(p,'QUARANTINED',{reason:'adoption-not-proven'});
   this.#remember(p,confirmed,true);
   return result(p,'ADOPTED',{receipt:confirmed});
  });
 }
}
