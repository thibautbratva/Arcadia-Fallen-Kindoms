import {DatabaseSync} from 'node:sqlite';
import {randomBytes,timingSafeEqual} from 'node:crypto';
const game=/^[A-Z0-9]{4,16}$/, id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,hex=/^[a-f0-9]{64}$/,tokenPattern=/^[a-f0-9]{64}$/;
function need(ok,msg){if(!ok) throw Error(msg);}
function gen(n){return Number.isSafeInteger(n)&&n>0;}
function keys(o,k){return o&&typeof o==='object'&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));}
export class RestoreClaims {
 #db; #issue;
 constructor(file) {
  this.#db=new DatabaseSync(file);
  this.#db.exec(`PRAGMA busy_timeout=2500; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS trusted_checkpoint (
      game TEXT PRIMARY KEY, checkpoint TEXT NOT NULL, source INTEGER NOT NULL, sealed TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS restore_claim (
      game TEXT NOT NULL, checkpoint TEXT NOT NULL, source INTEGER NOT NULL, sealed TEXT NOT NULL,
      target INTEGER NOT NULL UNIQUE, slot TEXT NOT NULL, grant TEXT NOT NULL UNIQUE,
      state TEXT NOT NULL CHECK(state IN ('RESERVED','ACCEPTED','UNCERTAIN')),
      PRIMARY KEY(game,checkpoint), UNIQUE(game,source));
    CREATE UNIQUE INDEX IF NOT EXISTS reserved_slot ON restore_claim (slot) WHERE state IN ('RESERVED','UNCERTAIN');`);
  this.#issue=new Set();
 }
 #write(work) {
  this.#db.exec('BEGIN IMMEDIATE');
  try{const x=work();this.#db.exec('COMMIT');return x;}
  catch(e){this.#db.exec('ROLLBACK');throw e;}
 }
 // Called by trusted offline verifier/registry only; this DAO does not authenticate an archive.
 register(p){
  need(keys(p,['game','checkpoint','source','sealed'])&&game.test(p.game)&&id.test(p.checkpoint)&&gen(p.source)&&hex.test(p.sealed),'invalid lineage');
  return this.#write(()=>{
   const row=this.#db.prepare('SELECT * FROM trusted_checkpoint WHERE game=?').get(p.game);
   if(row&&row.checkpoint===p.checkpoint&&row.source===p.source&&row.sealed===p.sealed)return 'UNCHANGED';
   const last=this.#db.prepare('SELECT * FROM restore_claim WHERE game=? ORDER BY target DESC LIMIT 1').get(p.game);
   if(row){
    need(row.checkpoint!==p.checkpoint,'checkpoint identity conflict');
    need(last&&last.state==='ACCEPTED'&&last.target===p.source&&row.source<p.source,'lineage not advancing from accepted target');
   }
   this.#db.prepare(`INSERT INTO trusted_checkpoint VALUES(?,?,?,?)
     ON CONFLICT(game) DO UPDATE SET checkpoint=excluded.checkpoint, source=excluded.source, sealed=excluded.sealed`)
     .run(p.game,p.checkpoint,p.source,p.sealed);
   return 'REGISTERED';
  });
 }
 // Returns exactly one in-memory launch permit after durable commit. Never replays a permit.
 reserve(req){
  need(keys(req,['game','checkpoint','source','sealed','target','slot'])&&game.test(req.game)&&id.test(req.checkpoint)&&
    gen(req.source)&&gen(req.target)&&req.target>req.source&&hex.test(req.sealed)&&['fk-1','fk-2'].includes(req.slot),'invalid restore request');
  const permit=this.#write(()=>{
   const v=this.#db.prepare('SELECT * FROM trusted_checkpoint WHERE game=?').get(req.game);
   if(!(v&&v.checkpoint===req.checkpoint&&v.source===req.source&&v.sealed===req.sealed))return null;
   const overlap=this.#db.prepare(`SELECT 1 FROM restore_claim WHERE target>=? OR
     (game=? AND (checkpoint=? OR source=? OR target>=? OR state IN ('RESERVED','UNCERTAIN'))) OR
     (slot=? AND state IN ('RESERVED','UNCERTAIN'))`)
      .get(req.target,req.game,req.checkpoint,req.source,req.target,req.slot);
   if(overlap)return null;
   const raw=randomBytes(32).toString('hex');
   this.#db.prepare("INSERT INTO restore_claim VALUES(?,?,?,?,?,?,?,'RESERVED')")
     .run(req.game,req.checkpoint,req.source,req.sealed,req.target,req.slot,raw);
   return raw;
  });
  if(!permit)return null;
  this.#issue.add(permit);return Object.freeze({target:req.target,slot:req.slot,permit});
 }
 // Call once after launch decision. This process must own the grant; no adoption from DB.
 settle(claim,state){
  need(['ACCEPTED','UNCERTAIN'].includes(state)&&keys(claim,['target','slot','permit'])&&
   gen(claim.target)&&['fk-1','fk-2'].includes(claim.slot)&&tokenPattern.test(claim.permit)&&
   this.#issue.has(claim.permit),'unknown or invalid permit');
  const outcome=this.#write(()=>{
   const row=this.#db.prepare('SELECT grant,slot,state FROM restore_claim WHERE target=?').get(claim.target);
   need(row&&row.slot===claim.slot&&row.state==='RESERVED'&&timingSafeEqual(Buffer.from(row.grant),Buffer.from(claim.permit)),'claim no longer reserved');
   need(this.#db.prepare('UPDATE restore_claim SET state=? WHERE target=?').run(state,claim.target).changes===1,'state change unproven');
   return state;
  });
  this.#issue.delete(claim.permit);return outcome;
 }
 state(target){return this.#db.prepare('SELECT state FROM restore_claim WHERE target=?').get(target)?.state??null;}
 close(){this.#issue.clear();this.#db.close();}
}
