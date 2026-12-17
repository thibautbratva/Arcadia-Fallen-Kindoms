import fs from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
const {join,dirname}=path, hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const ensure=(ok,why)=>{if(!ok)throw Error(why)};
const sample=['database.sqlite','archives/pause/g5.json','archives/world/region.bin'];
function verifyDb(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try {
  ensure(db.prepare('PRAGMA integrity_check').all().every(x=>x.integrity_check==='ok'),'SQLite integrity_check failed');
  return db.prepare('select id, payload from fk_data order by id').all();
 }finally{db.close();}
}
async function regular(root,name){
 let p=root; const parts=name.split('/');
 for(const [i,part] of parts.entries()){
  p=join(p,part); const s=await fs.lstat(p);
  ensure(!s.isSymbolicLink()&&(i===parts.length-1?s.isFile():s.isDirectory()),'unexpected file type '+name);
 }
 return p;
}
async function manifest(root) {
 const entries={};
 for(const name of sample){const bytes=await fs.readFile(await regular(root,name));entries[name]={size:bytes.length,sha256:hash(bytes)};}
 return JSON.stringify({schema:1,files:entries})+'\n';
}
async function writeCopy(src,dst,name){
 const out=join(dst,name);await fs.mkdir(dirname(out),{recursive:true});
 await fs.copyFile(await regular(src,name),out,(await import('node:fs')).constants.COPYFILE_EXCL);
}
async function restore(src,dst,expected){
 const mr=await fs.readFile(await regular(src,'manifest.json'),'utf8');
 ensure(hash(mr)===expected,'untrusted manifest');
 ensure(await manifest(src)===mr,'archive checksum mismatch');
 verifyDb(join(src,'database.sqlite'));
 await fs.mkdir(dst);
 for(const name of sample) await writeCopy(src,dst,name);
 ensure(await manifest(dst)===mr,'postcopy mismatch');
 return verifyDb(join(dst,'database.sqlite'));
}
const DAY=86400000;
function dryRetention(rows,now){
 return rows.filter(x=>['backup','pause'].includes(x.kind)&&Number.isSafeInteger(x.finished)&&!x.pinned&&
 now-x.finished>=(x.kind==='backup'?7:30)*DAY).map(x=>x.id);
}
assert.deepEqual(process.argv.slice(2),['--synthetic-rehearsal']);
const root=await fs.mkdtemp(join(import.meta.dirname,'fixture-'));
const live=join(root,'live'), snapshot=join(root,'backup'), dest=join(root,'restored');
await fs.mkdir(live);await fs.mkdir(snapshot);
for(const [name,value] of [[sample[1],'{"generation":5,"ticks":3600}\n'],[sample[2],Buffer.from([2,4,8,16,32])]]){
 await fs.mkdir(dirname(join(live,name)),{recursive:true});await fs.writeFile(join(live,name),value);
}
const liveDb=join(live,'database.sqlite'), writer=new DatabaseSync(liveDb);
let walBytes;
try{
 writer.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; CREATE TABLE fk_data(id INTEGER PRIMARY KEY,payload TEXT NOT NULL); PRAGMA wal_checkpoint(TRUNCATE);');
 const before=await fs.readFile(liveDb);
 writer.exec("BEGIN; INSERT INTO fk_data VALUES(1,'committed-only-in-WAL'); COMMIT;");
 const after=await fs.readFile(liveDb);
 assert.deepEqual(before,after);
 walBytes=(await fs.stat(liveDb+'-wal')).size;assert.ok(walBytes>32);
 writer.prepare('VACUUM INTO ?').run(join(snapshot,'database.sqlite'));
 for(const name of sample.slice(1)) await writeCopy(live,snapshot,name);
 const mr=await manifest(snapshot);await fs.writeFile(join(snapshot,'manifest.json'),mr,{flag:'wx'});
 const digest=hash(mr), restored=await restore(snapshot,dest,digest);
 assert.equal(restored.length,1);assert.equal(restored[0].payload,'committed-only-in-WAL');
 assert.deepEqual(await fs.readFile(join(dest,sample[2])),await fs.readFile(join(live,sample[2])));
 const bad=join(root,'wrong-digest'), corrupt=join(root,'corrupt'), refused=join(root,'refused');
 await assert.rejects(restore(snapshot,bad,'0'.repeat(64)),/untrusted manifest/);
 await fs.cp(snapshot,corrupt,{recursive:true});await fs.appendFile(join(corrupt,sample[2]),'bad');
 await assert.rejects(restore(corrupt,refused,digest),/archive checksum mismatch/);
 await assert.rejects(fs.stat(refused),{code:'ENOENT'});
 await assert.rejects(restore(snapshot,dest,digest),{code:'EEXIST'});
 const day=100*DAY, candidates=dryRetention([
 {id:'backup-fresh',kind:'backup',finished:day-7*DAY+1},
 {id:'backup-expired',kind:'backup',finished:day-7*DAY},
 {id:'pause-fresh',kind:'pause',finished:day-30*DAY+1},
 {id:'pause-expired',kind:'pause',finished:day-30*DAY},
 {id:'pause-pinned',kind:'pause',finished:0,pinned:true},
 {id:'invalid',kind:'other',finished:0}],day);
 assert.deepEqual(candidates,['backup-expired','pause-expired']);
 const proof={scope:'synthetic only; no Minecraft, production data, or deletion',snapshotManifestSha256:digest,
 walBytes,dbMainUnchangedBeforeSnapshot:true,walPayloadRecovered:true,sqliteIntegrity:'ok',malformedDigestRefused:true,
 corruptedArchiveRefusedBeforeDestination:true,noOverwrite:true,retention:{backupDays:7,pauseDays:30,dryRun:true,candidates}};
 await fs.writeFile(join(root,'receipt.json'),JSON.stringify(proof,null,2),{flag:'wx'});console.log(JSON.stringify({root,...proof}));
} finally {writer.close();}
