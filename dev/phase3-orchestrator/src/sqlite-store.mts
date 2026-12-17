import {initialState} from './orchestrator.mts';
import type {State, Store} from './orchestrator.mts';

/** Small structural port for node:sqlite or better-sqlite3 Database objects. */
export interface SqliteConnection {
  exec(sql:string):unknown;
  prepare(sql:string):{
    get():unknown;
    run(...bindings:(string|number)[]):unknown;
  };
}

const MAX_STATE_LENGTH=16*1024*1024;
type Row = {schema_version:number;doc:string};
function decode(input:unknown):State {
  if(typeof input!=='object'||input===null)throw new Error('missing orchestrator state');
  const r=input as Partial<Row>;
  if(r.schema_version!==1)throw new Error('unsupported state version');
  if(typeof r.doc!=='string'||r.doc.length>MAX_STATE_LENGTH)throw new Error('invalid state encoding');
  const s=JSON.parse(r.doc) as State;
  if(!s||s.schema!==1||!Number.isSafeInteger(s.time)||s.time<0||!Number.isSafeInteger(s.order)||s.order<0
      ||!Number.isInteger(s.freeLimit)||s.freeLimit<0||s.freeLimit>2||!s.games||!s.cooldown||!s.slots||!Array.isArray(s.billing))
    throw new Error('damaged orchestrator state');
  // Detect accidental disagreement before reusing a slot. The DB is a private local file,
  // not a transport format for untrusted input.
  for(const slot of ['fk-1','fk-2'] as const) {
    const d=s.slots[slot];
    if(!d||!Number.isSafeInteger(d.generation)||d.generation<0||
       (d.code!==null&&(typeof d.code!=='string'||s.games[d.code]?.slot!==slot)))
      throw new Error('damaged orchestrator slots');
  }
  for(const [id,g] of Object.entries(s.games)){
    if(!g||id!==g.code||!Array.isArray(g.players)||!Array.isArray(g.connected)||
        (g.slot!==null&&s.slots[g.slot]?.code!==id))
      throw new Error('damaged orchestrator game');
    if (!Number.isSafeInteger(g.recoveries) || g.recoveries < 0 ||
        (g.recoveryTimes !== undefined && (!Array.isArray(g.recoveryTimes) ||
         g.recoveryTimes.length > Math.min(100,g.recoveries) ||
         g.recoveryTimes.some((at,i,list)=>!Number.isSafeInteger(at) || at<0 || at>s.time || (i>0 && at<list[i-1])))))
      throw new Error('damaged recovery history');
  }
  return s;
}
export class SqliteStore implements Store {
  private db:SqliteConnection;
  private active=false;
  /** Must be a dedicated connection; caller owns its lifecycle and filesystem rights. */
  constructor(db:SqliteConnection, defaultFreeLimit=1) {
    this.db=db;
    db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
    db.exec('CREATE TABLE IF NOT EXISTS fk_orchestrator_state (singleton INTEGER PRIMARY KEY CHECK (singleton=1), schema_version INTEGER NOT NULL, doc TEXT NOT NULL)');
    db.prepare('INSERT OR IGNORE INTO fk_orchestrator_state VALUES (1, 1, ?)').run(JSON.stringify(initialState(defaultFreeLimit)));
    this.read();
  }
  read():State {
    return decode(this.db.prepare('SELECT schema_version,doc FROM fk_orchestrator_state WHERE singleton=1').get());
  }
  update<T>(fn:(state:State)=>T):T {
    if(this.active)throw new Error('nested transaction');
    this.db.exec('BEGIN IMMEDIATE');
    this.active=true;
    try {
      const current=this.read(), result=structuredClone(fn(current));
      const doc=JSON.stringify(current);
      decode({schema_version:1,doc});
      this.db.prepare('UPDATE fk_orchestrator_state SET doc=? WHERE singleton=1 AND schema_version=1').run(doc);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    } finally { this.active=false; }
  }
}
