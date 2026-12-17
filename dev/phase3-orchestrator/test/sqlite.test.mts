import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,rmdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {SqliteStore} from '../src/sqlite-store.mts';
import {Orchestrator} from '../src/orchestrator.mts';

const ids=Array.from({length:6},(_,i)=>'20000000-0000-4000-8000-00000000000'+String(i+1));
const book=(code:string,offset:number)=>({code,host:ids[offset],players:ids.slice(offset,offset+3),paid:true,
  version:'1.8.9' as const,map:'vallee',durationMs:10_000});
test('durable committed state across two SQLite handles and an independent Node process',()=>{
 const scratch=mkdtempSync(resolve('build','db-'));
 const path=join(scratch,'queue.db');let a:DatabaseSync|undefined;let b:DatabaseSync|undefined;
 try {
   a=new DatabaseSync(path);b=new DatabaseSync(path);
   const one=new Orchestrator(new SqliteStore(a,1),()=>1000,()=>true),
     two=new Orchestrator(new SqliteStore(b,2),()=>1000,()=>true);
   one.book(book('GAME1',0));two.book(book('GAME2',3));
   const x=one.tryAssign()!, y=two.tryAssign()!;
   assert.deepEqual([x.slot,y.slot],['fk-1','fk-2']);assert.equal(one.snapshot().freeLimit,1);
   one.prepared(x);one.ready(x);one.join(x,ids[0]);one.start(x,ids[0]);
   assert.equal(two.pendingBilling().length,1);
   a.close();a=undefined;b.close();b=undefined;
   const source=`import {DatabaseSync} from 'node:sqlite';import {SqliteStore} from ${JSON.stringify(pathToFileURL(resolve('src','sqlite-store.mts')).href)};const db=new DatabaseSync(process.argv[1]);console.log(JSON.stringify(new SqliteStore(db).read()));db.close();`;
   const output=execFileSync(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',source,path],{encoding:'utf8',windowsHide:true});
   const state=JSON.parse(output);
   assert.equal(state.games.GAME1.phase,'RUNNING');assert.equal(state.slots['fk-2'].code,'GAME2');assert.equal(state.billing[0].id,'GAME1:debit');
 }finally{a?.close();b?.close();for(const suffix of ['', '-journal', '-wal', '-shm'])rmSync(path+suffix,{force:true});rmdirSync(scratch);}
});

test('exception rolls back and malformed stored metadata is refused',()=>{
 const db=new DatabaseSync(':memory:');
 try{
   const a=new SqliteStore(db);
   assert.throws(()=>a.update(s=>{s.freeLimit=2;throw new Error('transaction aborted');}),/transaction aborted/);
   assert.equal(a.read().freeLimit,1);
   db.prepare("UPDATE fk_orchestrator_state SET schema_version=2 WHERE singleton=1").run();
   assert.throws(()=>a.read(),/unsupported state version/);
 }finally{db.close();}
});

test('a malformed persisted recovery window is rejected',()=>{
 const db=new DatabaseSync(':memory:');
 try {
   const store=new SqliteStore(db);
   const q=new Orchestrator(store,()=>1000,()=>true);
   q.book(book('GAME1',0));
   const state=store.read();
   state.games.GAME1.recoveryTimes=[1001];
   db.prepare('UPDATE fk_orchestrator_state SET doc=? WHERE singleton=1').run(JSON.stringify(state));
   assert.throws(()=>store.read(),/damaged recovery history/);
 } finally {db.close();}
});
