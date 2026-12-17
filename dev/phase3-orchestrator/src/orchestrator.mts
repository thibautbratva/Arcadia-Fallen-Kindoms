export const SLOTS = ['fk-1','fk-2'] as const;
export type Slot = typeof SLOTS[number];
export type Version = '1.7.10' | '1.8.9' | '26.3';
type EndPhase = 'PAUSED'|'ENDED'|'CANCELLED'|'EXPIRED'|'FAILED';
export type Phase = EndPhase | 'QUEUED'|'PREPARING'|'STARTING'|'READY'|'RUNNING'|'RECOVERING'|'CHECKPOINTING'|'ARCHIVING'|'CLEANING';
export type Booking = { code:string; host:string; players:readonly string[]; paid:boolean; version:Version; map:string; durationMs:number };
export type Lease = { code:string; slot:Slot; generation:number };
export type Route = { code:string; slot:Slot; phase:'READY'|'RUNNING'; version:Version };
export type WorkAction = 'PREPARE'|'START'|'RECOVER'|'CHECKPOINT'|'ARCHIVE'|'CLEAN';
export type Work = {lease:Lease;action:WorkAction;version:Version;map:string;checkpoint:string|null};
export type BillingIntent = {id:string; kind:'DEBIT'|'REFUND'; code:string; host:string; acked:boolean};
export type Game = Omit<Booking,'players'> & {
  players:string[]; phase:Phase; slot:Slot|null; order:number; phaseAt:number;
  connected:string[]; emptySince:number|null; runAt:number|null; usedMs:number; checkpoint:string|null;
  recoveries:number; recoveryTimes?:number[]; endPhase:EndPhase|null;
  charged:boolean; routeSuspended?:boolean;
};
type Allocation = {code:string|null; generation:number};
export type State = {schema:1; time:number; freeLimit:number; order:number; games:Record<string,Game>;
  slots:Record<Slot,Allocation>; cooldown:Record<string,number>; billing:BillingIntent[] };
export interface Store {
  read():State;
  update<T>(fn:(state:State)=>T):T;
}
export type Options = {
  freeCooldownMs:number; hostGraceMs:number; emptyMs:number; setupMs:number; readyWaitMs:number;
  maxRecoveries:number; archivePauseMs:number; freeMaxMs:number; paidMaxMs:number;
};
const defaults:Options = {
  freeCooldownMs:3600_000,hostGraceMs:600_000,emptyMs:600_000,setupMs:600_000,readyWaitMs:1_800_000,
  maxRecoveries:2,archivePauseMs:30*86400_000,freeMaxMs:2*3600_000,paidMaxMs:6*3600_000,
};
export const initialState = (freeLimit=1):State => {
  integer(freeLimit,0,2,'free limit');
  return {schema:1,time:0,freeLimit,order:0,games:{},cooldown:{},billing:[],
    slots:{'fk-1':{code:null,generation:0},'fk-2':{code:null,generation:0}}};
};
function integer(n:unknown,min:number,max:number,name:string):asserts n is number {
  if(typeof n !== 'number' || !Number.isSafeInteger(n) || n<min || n>max) throw new RangeError(name);
}
function must(condition:unknown,message:string):asserts condition {
  if(!condition) throw new Error(message);
}
const ceiling=Number.MAX_SAFE_INTEGER;
const recoveryWindowMs=30*60_000;
const codeOK=(s:unknown):s is string=>typeof s==='string' && /^[A-Z0-9]{4,16}$/.test(s);
const playerOK=(s:unknown):s is string=>typeof s==='string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s);
const artifactOK=(s:unknown):s is string=>typeof s==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s);
const final = (p:Phase):p is EndPhase=>p==='ENDED'||p==='CANCELLED'||p==='EXPIRED'||p==='FAILED'||p==='PAUSED';
const blocked = (g:Game)=>!final(g.phase);
const pending = (s:State,g:Game,kind:BillingIntent['kind'])=>{
  const id=g.code+':'+kind.toLowerCase();
  if(!s.billing.some(x=>x.id===id)) s.billing.push({id,kind,code:g.code,host:g.host,acked:false});
};
export class MemoryStore implements Store {
  #state:State;
  #open=false;
  constructor(freeLimit=1) {this.#state=initialState(freeLimit);}
  read():State{return structuredClone(this.#state);}
  update<T>(fn:(draft:State)=>T):T {
    must(!this.#open,'nested transaction');
    this.#open=true;
    try{const draft=this.read(); const result=structuredClone(fn(draft)); this.#state=structuredClone(draft); return result;}
    finally{this.#open=false;}
  }
}
function leaseOf(s:State, slot:Slot):Lease|null {
  const x=s.slots[slot]; return x.code===null?null:{slot,code:x.code,generation:x.generation};
}
function nextGeneration(s:State):number {
  const prior=Math.max(s.slots['fk-1'].generation,s.slots['fk-2'].generation);
  const next=prior+1;integer(next,1,ceiling,'generation');return next;
}
function fromLease(s:State,l:Lease):Game {
  const x=s.slots[l.slot];
  must(x && codeOK(l.code) && x.code===l.code && x.generation===l.generation,'stale lease');
  const g=s.games[l.code];must(g && g.slot===l.slot,'slot inconsistency');return g;
}
function phase(g:Game,p:Phase,at:number) {g.phase=p;g.phaseAt=at;}
function only(g:Game,...states:Phase[]) {must(states.includes(g.phase),'invalid transition from '+g.phase);}
function clearPresence(g:Game) {g.connected=[];g.emptySince=null;}
function accountTime(s:State,g:Game) {
  if(g.runAt!==null) {
    g.usedMs=Math.min(g.durationMs,g.usedMs+(s.time-g.runAt));g.runAt=null;
  }
}
function archive(s:State,g:Game,end:EndPhase) {
  accountTime(s,g);g.endPhase=end;clearPresence(g);phase(g,'ARCHIVING',s.time);
}
function freeIndex(s:State) {
  return SLOTS.filter(x=>s.slots[x].code!==null && !s.games[s.slots[x].code!].paid).length;
}

export class Orchestrator {
  private readonly cfg:Options;
  private readonly store:Store;
  private readonly clock:()=>number;
  private readonly isLinked:(account:string)=>boolean;
  constructor(store:Store, clock:()=>number, isLinked:(account:string)=>boolean, opts:Partial<Options>={}) {
    this.store=store;this.clock=clock;this.isLinked=isLinked;
    this.cfg={...defaults,...opts};
    for(const k of Object.keys(this.cfg) as (keyof Options)[])
      integer(this.cfg[k],k==='maxRecoveries'||k==='freeCooldownMs'?0:1, k==='maxRecoveries'?100:365*86400_000,k);
    integer(this.cfg.freeMaxMs,1,2*3600_000,'free cap');integer(this.cfg.paidMaxMs,1,6*3600_000,'paid cap');
  }
  private mutate<T>(fn:(state:State)=>T):T {
    const now=this.clock();integer(now,0,ceiling,'clock');
    return this.store.update(s=>{
      s.time=Math.max(s.time,now);
      this.advance(s);
      return fn(s);
    });
  }
  private activeMembers(s:State, id:string, except?:string) {
    return Object.values(s.games).some(g=>g.code!==except && blocked(g) && g.players.includes(id));
  }
  private authorize(b:Booking) {
    return this.isLinked(b.host)===true && b.players.filter(x=>this.isLinked(x)===true).length>=3;
  }
  private get(s:State,code:string) {must(codeOK(code) && s.games[code],'unknown game');return s.games[code];}
  private phaseDeadline(g:Game, s:State) {return s.time-g.phaseAt;}
  private readyExpired(g:Game, now:number) {
    return now-g.phaseAt>=this.cfg.readyWaitMs ||
      (!g.connected.includes(g.host)&&now-g.phaseAt>=this.cfg.hostGraceMs);
  }
  private fail(s:State,g:Game) {
    if(g.charged && g.paid)pending(s,g,'REFUND');
    archive(s,g,'FAILED');
  }
  private advance(s:State) {
    for(const [id,at] of Object.entries(s.cooldown)) if(s.time-at>=this.cfg.freeCooldownMs) delete s.cooldown[id];
    for(const g of Object.values(s.games)) {
      if(g.phase==='PAUSED' && this.phaseDeadline(g,s)>=this.cfg.archivePauseMs) {
        g.checkpoint=null;phase(g,'EXPIRED',s.time);
      } else if (g.phase==='READY' && this.readyExpired(g,s.time)) {
        archive(s,g,g.charged&&g.checkpoint?'PAUSED':'EXPIRED');
      } else if((g.phase==='PREPARING'||g.phase==='STARTING'||g.phase==='RECOVERING'||g.phase==='CHECKPOINTING') && this.phaseDeadline(g,s)>=this.cfg.setupMs) {
        this.fail(s,g);
      } else if(g.phase==='RUNNING') {
        if(g.runAt!==null && g.usedMs+s.time-g.runAt>=g.durationMs)archive(s,g,'ENDED');
        else if(g.emptySince!==null && s.time-g.emptySince>=this.cfg.emptyMs) {
          if(g.paid){accountTime(s,g);phase(g,'CHECKPOINTING',s.time);}
          else archive(s,g,'ENDED');
        }
      }
    }
  }
  snapshot():State { return this.store.read(); }
  game(code:string):Game|undefined {return codeOK(code)?this.snapshot().games[code]:undefined;}
  lease(slot:Slot):Lease|null {return leaseOf(this.snapshot(),slot);}
  route(account:string):Route|null {
    if(!playerOK(account) || this.isLinked(account)!==true) return null;
    const snap=this.snapshot(), now=this.clock();
    if(!Number.isSafeInteger(now)||now<0)return null;
    const time=Math.max(snap.time,now);
    for(const g of Object.values(snap.games)) {
      if(g.routeSuspended===true)continue;
      if(g.phase==="READY"&&this.readyExpired(g,time)) continue;
      if(g.phase==="RUNNING"&&(g.runAt===null||g.usedMs+time-g.runAt>=g.durationMs||
        (g.emptySince!==null&&time-g.emptySince>=this.cfg.emptyMs))) continue;
      if((g.phase==='READY'||g.phase==='RUNNING')&&g.slot&&g.players.includes(account))
        return {code:g.code,slot:g.slot,phase:g.phase,version:g.version};
    }
    return null;
  }
  /** Not a job claim. The worker must revalidate its lease after each external effect. */
  work(slot:Slot):Work|null {
    const s=this.snapshot(), lease=leaseOf(s,slot);
    if(!lease)return null;
    const g=fromLease(s,lease);
    const jobs:Partial<Record<Phase,WorkAction>>={
      PREPARING:'PREPARE',STARTING:'START',RECOVERING:'RECOVER',
      CHECKPOINTING:'CHECKPOINT',ARCHIVING:'ARCHIVE',CLEANING:'CLEAN',
    };
    const action=jobs[g.phase];
    return action?{lease,action,version:g.version,map:g.map,checkpoint:g.checkpoint}:null;
  }
  setFreeLimit(limit:number) {integer(limit,0,2,'free limit');this.mutate(s=>{s.freeLimit=limit;});}
  book(b:Booking):Game {
    const {code,host,paid,version,map,durationMs}=b;
    must(codeOK(code)&&typeof paid==='boolean'&&artifactOK(map)&&(['1.7.10','1.8.9','26.3'] as const).includes(version),'booking');
    integer(durationMs,1,paid?this.cfg.paidMaxMs:this.cfg.freeMaxMs,'duration');
    must(Array.isArray(b.players)&&b.players.length>=3&&b.players.length<=(paid?16:8)
      &&b.players.every(playerOK)&&new Set(b.players).size===b.players.length&&b.players.includes(host),'invalid roster');
    const players=[...b.players];
    return this.mutate(s=>{
      must(!s.games[code],'duplicate game');must(this.authorize(b),'linked host and two linked players required');
      must(!players.some(id=>this.activeMembers(s,id)),'account already queued or active');
      if(!paid){must(!Object.hasOwn(s.cooldown,host),'free cooldown');s.cooldown[host]=s.time;}
      integer(s.order+1,1,ceiling,'queue order');
      const g:Game={code,host,paid,version,map,durationMs,players,slot:null,order:++s.order,phase:'QUEUED',phaseAt:s.time,
        connected:[],runAt:null,usedMs:0,checkpoint:null,charged:false,recoveries:0,recoveryTimes:[],emptySince:null,endPhase:null};
      s.games[code]=g;return g;
    });
  }
  tryAssign():Lease|null {
    return this.mutate(s=>{
      const slot=SLOTS.find(x=>s.slots[x].code===null);
      if(!slot)return null;
      const free=freeIndex(s)<s.freeLimit;
      const next=Object.values(s.games).filter(g=>g.phase==='QUEUED'&&(g.paid||free)&&this.authorize(g))
        .sort((a,b)=>Number(b.paid)-Number(a.paid)||a.order-b.order)[0];
      if(!next)return null;
      const a=s.slots[slot];a.generation=nextGeneration(s);a.code=next.code;
      next.slot=slot;phase(next,'PREPARING',s.time);return leaseOf(s,slot);
    });
  }
  tick(){this.mutate(()=>{});}
  prepared(l:Lease){this.mutate(s=>{const g=fromLease(s,l);only(g,'PREPARING');phase(g,'STARTING',s.time);});}
  ready(l:Lease){this.mutate(s=>{const g=fromLease(s,l);only(g,'STARTING');g.routeSuspended=false;phase(g,'READY',s.time);});}
  recovered(l:Lease){this.mutate(s=>{const g=fromLease(s,l);only(g,'RECOVERING');g.routeSuspended=false;phase(g,'READY',s.time);});}
  join(l:Lease,account:string){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'READY','RUNNING');
    must(g.players.includes(account)&&this.isLinked(account)===true,'account not in linked roster');
    if(!g.connected.includes(account))g.connected.push(account);g.emptySince=null;
  });}
  leave(l:Lease,account:string){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'READY','RUNNING');
    const at=g.connected.indexOf(account);
    if(at>=0)g.connected.splice(at,1);
    if(g.phase==='RUNNING'&&g.connected.length===0&&g.emptySince===null)g.emptySince=s.time;
  });}
  /** Verified server census, supplied by a single trusted worker. Never an app/user payload. */
  setRouteHealth(l:Lease, healthy:boolean) {
    must(typeof healthy==='boolean','invalid route health');
    this.mutate(s=>{const g=fromLease(s,l);only(g,'READY','RUNNING');g.routeSuspended=!healthy;});
  }
  syncPresence(l:Lease, accounts:readonly string[]) {
    must(Array.isArray(accounts)&&accounts.length<=256&&accounts.every(playerOK),'invalid server census');
    this.mutate(s=>{
      const g=fromLease(s,l);only(g,'READY','RUNNING');
      g.connected=[...new Set(accounts)].filter(a=>g.players.includes(a)&&this.isLinked(a)===true);
      g.emptySince=g.connected.length ? null : (g.phase==='RUNNING' ? (g.emptySince??s.time) : null);
    });
  }
  start(l:Lease,actor:string){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'READY');
    must(g.routeSuspended!==true&&g.host===actor&&g.connected.includes(actor)&&this.authorize(g),'linked host not connected or roster insufficient');
    if(g.paid&&!g.charged){pending(s,g,'DEBIT');g.charged=true;}
    g.runAt=s.time;g.emptySince=null;phase(g,'RUNNING',s.time);
  });}
  cancel(code:string,actor:string){this.mutate(s=>{
    const g=this.get(s,code);only(g,'QUEUED','PREPARING','STARTING','READY');must(g.host===actor,'host required');
    if(g.slot)archive(s,g,g.charged&&g.checkpoint?'PAUSED':'CANCELLED');
    else phase(g,g.charged&&g.checkpoint?'PAUSED':'CANCELLED',s.time);
  });}
  finish(l:Lease,actor:string){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'RUNNING');must(g.host===actor,'host required');archive(s,g,'ENDED');
  });}
  pause(l:Lease,actor:string){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'RUNNING');must(g.host===actor&&g.paid,'paid host required');
    accountTime(s,g);phase(g,'CHECKPOINTING',s.time);
  });}
  recordCheckpoint(l:Lease,id:string){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'RUNNING');must(artifactOK(id),'invalid checkpoint id');g.checkpoint=id;
  });}
  checkpointed(l:Lease,id:string){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'CHECKPOINTING');must(artifactOK(id),'invalid checkpoint id');g.checkpoint=id;archive(s,g,'PAUSED');
  });}
  resume(code:string,actor:string){this.mutate(s=>{
    const g=this.get(s,code);only(g,'PAUSED');must(g.paid&&g.host===actor&&g.checkpoint,'paid host and valid checkpoint required');
    must(this.authorize(g)&&!g.players.some(id=>this.activeMembers(s,id,code)),'linked account busy or roster insufficient');
    integer(s.order+1,1,ceiling,'queue order');g.order=++s.order;phase(g,'QUEUED',s.time);
  });}
  crash(l:Lease){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'PREPARING','STARTING','READY','RUNNING','RECOVERING','CHECKPOINTING');
    accountTime(s,g);clearPresence(g);
    // Older persisted rows have only a cumulative count: conservatively put
    // those incidents at the last recorded phase change, then age them normally.
    const history=g.recoveryTimes ?? Array(Math.min(g.recoveries,100)).fill(g.phaseAt) as number[];
    g.recoveryTimes=history.filter(at=>s.time-at<recoveryWindowMs);
    if(g.checkpoint && g.usedMs<g.durationMs && g.recoveryTimes.length<this.cfg.maxRecoveries) {
      const a=s.slots[l.slot];a.generation=nextGeneration(s);g.recoveries++;
      g.recoveryTimes.push(s.time);
      phase(g,'RECOVERING',s.time);
    } else this.fail(s,g);
  });}
  archived(l:Lease){this.mutate(s=>{const g=fromLease(s,l);only(g,'ARCHIVING');phase(g,'CLEANING',s.time);});}
  cleaned(l:Lease){this.mutate(s=>{
    const g=fromLease(s,l);only(g,'CLEANING');must(g.endPhase,'no terminal phase');
    s.slots[l.slot].code=null;g.slot=null;
    const end=g.endPhase;g.endPhase=null;phase(g,end,s.time);
  });}
  pendingBilling():BillingIntent[]{return this.snapshot().billing.filter(x=>!x.acked);}
  ackBilling(id:string){this.mutate(s=>{
    const x=s.billing.find(b=>b.id===id);must(x,'unknown billing intent');
    if(x.kind==='REFUND')must(s.billing.some(b=>b.code===x.code&&b.kind==='DEBIT'&&b.acked),'billing order');
    x.acked=true;
  });}
}
