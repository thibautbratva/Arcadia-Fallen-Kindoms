function same(a,b){
 return !!a && !!b && a.slot===b.slot&&a.code===b.code&&a.generation===b.generation;
}
function requireValue(ok,label){if(!ok)throw Error(label);}

/** Recette orchestrateur, ports injectés. Un worker par domaine et un pump à la fois par slot. */
export class RecipeWorker {
 #q;#port;#active=new Set();#children=new Map();
 constructor(queue,port){this.#q=queue;this.#port=port;}
 async #watch(slot){
  const lease=this.#q.lease(slot),child=this.#children.get(slot),g=lease&&this.#q.game(lease.code);
  if(!g||!['READY','RUNNING'].includes(g.phase)||!child?.receipt||!same(lease,child.plan.lease))return null;
  const live=()=>same(this.#q.lease(slot),lease)&&['READY','RUNNING'].includes(this.#q.game(lease.code)?.phase);
  let result;
  try {result=await this.#port.observe(child.plan,child.receipt);}
  catch(e){if(live())this.#q.setRouteHealth(lease,false);throw e;}
  requireValue(live(),'stale live observation');
  this.#q.setRouteHealth(lease,same(result?.lease,lease)&&result.kind==='READY');
  requireValue(same(result?.lease,lease),'stale live observation');
  if(result.kind==='CRASH'&&result.verified===true){
   child.exited=true;this.#q.crash(lease);return 'CRASH';
  }
  requireValue(result.kind==='READY'||result.kind==='STARTING','live ownership or heartbeat unproven');
  return result.kind;
 }
 async reconcile(slot){
  requireValue(!this.#active.has(slot)&&!this.#children.has(slot),'slot is already being processed or reconciled');
  this.#active.add(slot);
  const l=this.#q.lease(slot), phase=l&&this.#q.game(l.code)?.phase;
  try{
   requireValue(l&&['STARTING','READY','RUNNING','CLEANING'].includes(phase),'unsupported reconciliation phase');
   const r=await this.#port.reconcile(l,phase);
   requireValue(same(l,this.#q.lease(slot))&&phase===this.#q.game(l.code)?.phase&&same(r?.plan?.lease,l),'stale reconciliation');
   requireValue(r.kind===(phase==='CLEANING'?'REHYDRATED':'ADOPTED'),'missing reconciliation proof');
   this.#children.set(slot,{plan:r.plan,receipt:r.receipt,stopped:r.stopped});
   if(phase==='READY'||phase==='RUNNING')this.#q.setRouteHealth(l,true);
   return r.kind;
  }catch(e){
   if(['READY','RUNNING'].includes(phase)&&same(l,this.#q.lease(slot))&&phase===this.#q.game(l.code)?.phase)
    this.#q.setRouteHealth(l,false);
   throw e;
  }finally{this.#active.delete(slot);}
 }
 async pump(slot){
  requireValue(!this.#active.has(slot),'slot is already being processed');
  this.#active.add(slot);
  try{
   this.#q.tick();
   const w=this.#q.work(slot);
   if(!w)return this.#watch(slot);
   const l=w.lease, state=this.#children.get(slot);
   const still=()=>{
    const now=this.#q.work(slot);
    requireValue(same(now?.lease,l)&&now?.action===w.action,'stale work');
   };
   const proof=(record,kind)=>{
    still();requireValue(record?.kind===kind&&same(record.lease,l),'missing '+kind+' proof');
    return record;
   };
   if(w.action==='PREPARE'){
    requireValue(!state,'old process requires reconciliation');
    const plan=await this.#port.prepare(w);
    requireValue(same(plan?.lease,l),'prepared plan has wrong lease');
    this.#children.set(slot,{plan});
    still();this.#q.prepared(l);
    return 'PREPARED';
   }
   if(w.action==='RECOVER'){
    // A generation rotation needs prior exit evidence and a trusted checkpoint.
    const recovering=!same(state?.plan?.lease,l);
    if(recovering){
     requireValue(state?.exited===true,'prior process exit unproven');
     requireValue(w.checkpoint&&typeof this.#port.recover==='function','recovery port or checkpoint unavailable');
     const {plan,receipt}=await this.#port.recover(w);
     still();requireValue(same(plan?.lease,l)&&same(receipt?.lease,l),'recovered target has wrong lease');
     if(receipt.kind==='QUARANTINED'){
      this.#children.set(slot,{plan,uncertain:true,receipt:same(receipt.receipt?.lease,l)?receipt.receipt:undefined});
      throw Error('recovery outcome quarantined');
     }
     this.#children.set(slot,{plan,receipt});
     return 'RECOVERING';
    }
   }
   const child=this.#children.get(slot);
   if(!child&&(w.action==='ARCHIVE'||w.action==='CLEAN')){
    const effect=w.action==='ARCHIVE'?this.#port.archiveUnstarted:this.#port.cleanUnstarted;
    requireValue(typeof effect==='function','missing no-effect proof for unstarted slot');
    const result=await effect.call(this.#port,w);
    requireValue(result?.verified===true,'missing no-effect proof for unstarted slot');
    if(w.action==='ARCHIVE'){proof(result,'ARCHIVED');this.#q.archived(l);}
    else {proof(result,'CLEANED');this.#q.cleaned(l);}
    return result.kind;
   }
   requireValue(child&&same(child.plan.lease,l),'the worker has no matching staged lease');
   if(w.action==='START'||w.action==='RECOVER'){
    requireValue(!child.uncertain,'launch outcome quarantined');
    if(!child.receipt){
     still();
     let receipt;
     try {receipt=await this.#port.start(child.plan);} catch (e) {child.uncertain=true;throw e;}
     if(receipt?.kind==='QUARANTINED'){
      child.uncertain=true;
      if(same(receipt.receipt?.lease,l))child.receipt=receipt.receipt;
      throw Error('launch outcome quarantined');
     }
     // Keep the receipt even if the remaining state no longer authorizes advancing.
     requireValue(same(receipt?.lease,l),'spawned process has wrong lease');
     child.receipt=receipt;
     still();
     return 'STARTING';
    }
    const result=await this.#port.observe(child.plan,child.receipt);
    still();requireValue(same(result?.lease,l),'observation has wrong lease');
    if(result.kind==='READY'){
     if(w.action==='RECOVER')this.#q.recovered(l);else this.#q.ready(l);
    }else if(result.kind==='CRASH'&&result.verified===true){
     child.exited=true;this.#q.crash(l);
    }else if(result.kind!=='STARTING'){
     throw Error('process quarantined or ready proof unavailable');
    }
    return result.kind;
   }
   if(w.action==='CHECKPOINT'){
    const saved=proof(await this.#port.checkpoint(child.plan,child.receipt),'CHECKPOINTED');
    this.#q.checkpointed(l,saved.id);return saved.kind;
   }
   if(w.action==='ARCHIVE'){
    if(!child.stopped) {
     const stop=child.receipt?await this.#port.stop(child.plan,child.receipt)
                            :await this.#port.proveAbsent?.(child.plan);
     child.stopped=proof(stop,'STOPPED');
    }
    proof(await this.#port.archive(child.plan,child.stopped),'ARCHIVED');
    this.#q.archived(l);return 'ARCHIVED';
   }
   if(w.action==='CLEAN'){
    requireValue(child.stopped,'cleaning requires stop proof');
    proof(await this.#port.clean(child.plan,child.stopped),'CLEANED');
    this.#q.cleaned(l);this.#children.delete(slot);return 'CLEANED';
   }
   throw Error('unsupported work');
  }finally{this.#active.delete(slot);}
 }
}
