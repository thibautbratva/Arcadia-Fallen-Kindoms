import {randomInt} from 'node:crypto';
const alphabet='23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const stages={QUEUED:'QUEUED',PREPARING:'PREPARING',STARTING:'PREPARING',RECOVERING:'PREPARING',READY:'READY',RUNNING:'RUNNING',CHECKPOINTING:'ARCHIVING',ARCHIVING:'ARCHIVING',CLEANING:'ARCHIVING',PAUSED:'PAUSED'};
const eventPhases=new Set(['STARTING','READY','RUNNING','CHECKPOINTING','ARCHIVING']);
const later=(phase)=>['ENDED','FAILED','CANCELLED','EXPIRED'].includes(phase);
const idPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const teamPattern=/^[a-z][a-z0-9_-]{0,15}$/;
const requireValue=(condition,msg)=>{if(!condition)throw Error(msg);};

const schema=`
CREATE TABLE IF NOT EXISTS recipe_links(uuid TEXT PRIMARY KEY, account TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS recipe_codes(code TEXT PRIMARY KEY, uuid TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS recipe_rate(key TEXT PRIMARY KEY, at INTEGER NOT NULL, hits INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS recipe_config(game TEXT NOT NULL,generation INTEGER NOT NULL,roster TEXT NOT NULL,max_seconds INTEGER NOT NULL,PRIMARY KEY(game,generation));
CREATE TABLE IF NOT EXISTS recipe_events(game TEXT NOT NULL,generation INTEGER NOT NULL,kind TEXT NOT NULL,sequence INTEGER NOT NULL, document TEXT NOT NULL,PRIMARY KEY(game,kind,sequence));
CREATE TABLE IF NOT EXISTS recipe_receipts(id TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recipe_high(stream TEXT PRIMARY KEY, sequence INTEGER NOT NULL);
`;

/** Local SQLite recipe only: synthetic identities, no secret, network or live ticket. */
export class SqliteRecipeRepository {
 #db; #queue; #modern; #afterEvent; #depth=false;
 constructor(db,{queue,modernProtocol,afterEvent}={}){
  requireValue(queue&&Number.isInteger(modernProtocol)&&modernProtocol>0&&modernProtocol<=2147483647,'invalid projection config');
  this.#db=db;this.#queue=queue;this.#modern=modernProtocol;this.#afterEvent=afterEvent;
  db.exec(schema);
 }
 #get(sql,...args){return this.#db.prepare(sql).get(...args);}
 #run(sql,...args){return this.#db.prepare(sql).run(...args);}
 linked(uuid){return !!this.#get('SELECT uuid FROM recipe_links WHERE uuid=?',uuid);}
 events(code){
  return this.#db.prepare('SELECT generation,kind,document FROM recipe_events WHERE game=? ORDER BY rowid').all(code)
    .map(r=>({gameCode:code,generation:r.generation,event:r.kind,document:JSON.parse(r.document)}));
 }
 prepareConfig(l,doc){
  return this.#atomic('BEGIN IMMEDIATE',()=>{
   const q=this.#queue, lease=q.lease(l.slot), g=q.game(l.code);
   requireValue(lease?.code===l.code&&lease.generation===l.generation&&g&&['PREPARING','RECOVERING'].includes(g.phase),'stale slot configuration');
   requireValue(doc?.gameCode===g.code&&doc.version===g.version&&doc.host===g.host&&doc.paid===g.paid&&doc.map?.id===g.map&&doc.rules?.maxSeconds===Math.ceil(g.durationMs/1000),'unmatched game configuration');
   const actual = Object.create(null);
   requireValue(Array.isArray(doc.teams)&&doc.teams.length>=2&&doc.teams.length<=4,'invalid teams');
   for(const t of doc.teams){
    requireValue(teamPattern.test(t.id)&&Array.isArray(t.members)&&t.members.length>=1,'invalid team');
    for(const id of t.members){requireValue(idPattern.test(id)&&!Object.hasOwn(actual,id),'invalid roster');actual[id]=t.id;}
   }
   requireValue(Object.keys(actual).length===g.players.length&&g.players.every(x=>Object.hasOwn(actual,x)),'configuration roster mismatch');
   const data=JSON.stringify(Object.fromEntries(g.players.toSorted().map(x=>[x,actual[x]])));
   const old=this.#get('SELECT roster,max_seconds FROM recipe_config WHERE game=? AND generation=?',g.code,l.generation);
   if(old){requireValue(old.roster===data&&old.max_seconds===doc.rules.maxSeconds,'lease configuration already sealed');return;}
   this.#run('INSERT INTO recipe_config VALUES(?,?,?,?)',g.code,l.generation,data,doc.rules.maxSeconds);
  });
 }
 read(fn){return this.#atomic('BEGIN',()=>fn(this.#view(false)));}
 transact(fn){return this.#atomic('BEGIN IMMEDIATE',()=>fn(this.#view(true)));}
 #atomic(begin,fn){
  requireValue(!this.#depth,'nested recipe transaction');
  this.#db.exec(begin);this.#depth=true;
  try {
   const result=fn();requireValue(!result||typeof result.then!=='function','synchronous repository required');
   const copied=structuredClone(result);
   this.#db.exec('COMMIT');return copied;
  }catch(e){this.#db.exec('ROLLBACK');throw e;}finally{this.#depth=false;}
 }
 #config(game,generation){
  const row=this.#get('SELECT roster,max_seconds FROM recipe_config WHERE game=? AND generation=?',game,generation);
  return row?{roster:JSON.parse(row.roster),maxSeconds:row.max_seconds}:null;
 }
 #issued({uuid,actor,now,ttlSeconds}){
  if(this.linked(uuid))return {kind:'conflict'};
  const key='issue/'+actor+'/'+uuid, row=this.#get('SELECT at FROM recipe_rate WHERE key=?',key);
  if(row&&now<row.at+60)return {kind:'limited',retryAfter:row.at+60-now};
  this.#run('DELETE FROM recipe_codes WHERE expires<=? OR uuid=?',now,uuid);
  let code;
  for(let tries=0;tries<8;tries++){
   const attempt=Array.from({length:10},()=>alphabet[randomInt(alphabet.length)]).join('');
   if(!this.#get('SELECT code FROM recipe_codes WHERE code=?',attempt)){code=attempt;break;}
  }
  requireValue(code,'code space unavailable');
  this.#run('INSERT INTO recipe_codes VALUES(?,?,?)',code,uuid,now+ttlSeconds);
  this.#run('INSERT INTO recipe_rate VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET at=excluded.at,hits=1',key,now);
  return {kind:'ok',code,expiresAt:now+ttlSeconds};
 }
 #redeemed({accountId,code,actor,now}){
  const gate='redeem/'+actor+'/'+accountId, row=this.#get('SELECT at,hits FROM recipe_rate WHERE key=?',gate);
  const recent=row&&now<row.at+60;
  if(recent&&row.hits>=5)return {kind:'limited',retryAfter:row.at+60-now};
  const started=recent?row.at:now, hits=recent?row.hits+1:1;
  this.#run('INSERT INTO recipe_rate VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET at=excluded.at,hits=excluded.hits',gate,started,hits);
  const selected=this.#get('SELECT uuid,expires FROM recipe_codes WHERE code=?',code);
  if(!selected||selected.expires<=now||this.linked(selected.uuid)||this.#get('SELECT uuid FROM recipe_links WHERE account=?',accountId))
    return {kind:'conflict'};
  this.#run('INSERT INTO recipe_links VALUES(?,?)',selected.uuid,accountId);
  this.#run('DELETE FROM recipe_codes WHERE code=?',code);
  return {kind:'ok',uuid:selected.uuid};
 }
 #view(writable){
  const q=this.#queue, self=this;
  const write=()=>requireValue(writable,'read-only projection');
  const current=(game,generation)=>{
   if(!game?.slot)return null;
   const l=q.lease(game.slot);
   return l?.code===game.code&&l.generation===generation?l:null;
  };
  return {
   lobbyView(uuid){
    if(!self.linked(uuid))return null;
    const s=q.snapshot(), list=Object.values(s.games);
    const game=list.find(g=>!later(g.phase)&&g.phase!=='PAUSED'&&g.players.includes(uuid))
         ?? list.find(g=>g.phase==='PAUSED'&&g.players.includes(uuid));
    if(!game)return {linked:true,game:null};
    const queued=list.filter(g=>g.phase==='QUEUED').sort((a,b)=>Number(b.paid)-Number(a.paid)||a.order-b.order);
    const l=game.slot?q.lease(game.slot):null, cfg=l&&current(game,l.generation)?self.#config(game.code,l.generation):null;
    return {linked:true,game:{gameCode:game.code,version:game.version,stage:stages[game.phase],slot:game.slot,
      queuePosition:game.phase==='QUEUED'&&queued.length<=10000?queued.indexOf(game)+1:null,team:cfg?.roster[uuid]??null}};
   },
   proxyStatus(){
    const s=q.snapshot();return {freeSlots:Object.values(s.slots).filter(x=>x.code===null).length,queueSize:Object.values(s.games).filter(g=>g.phase==='QUEUED').length};
   },
   proxyView(slot,uuid){
    const route=q.route(uuid);if(!route||route.slot!==slot)return null;
    return {allowed:true,stage:route.phase,version:route.version,protocol:(route.version==='1.7.10'?5:route.version==='1.8.9'?47:self.#modern)};
   },
   gameLease(code,generation){
    const g=q.game(code);
    return current(g,generation)&&eventPhases.has(g.phase)?self.#config(code,generation):null;
   },
   acceptGameEvent({gameCode,generation,event,document}){
    write();
    requireValue(this.gameLease(gameCode,generation),'stale game notification');
    self.#run('INSERT INTO recipe_events VALUES(?,?,?,?,?)',gameCode,generation,event,document.sequence,JSON.stringify(document));
    self.#afterEvent?.();
   },
   highWater(stream){return self.#get('SELECT sequence FROM recipe_high WHERE stream=?',stream)?.sequence??-1;},
   setHighWater(stream,sequence){
    write();
    self.#run('INSERT INTO recipe_high VALUES(?,?) ON CONFLICT(stream) DO UPDATE SET sequence=excluded.sequence',stream,sequence);
   },
   getReceipt(id){const row=self.#get('SELECT value FROM recipe_receipts WHERE id=?',id);return row?JSON.parse(row.value):null;},
   putReceipt(id,receipt){write();self.#run('INSERT INTO recipe_receipts VALUES(?,?)',id,JSON.stringify(receipt));},
   issueLink(data){write();return self.#issued(data);},
   redeemLink(data){write();return self.#redeemed(data);},
  };
 }
}
