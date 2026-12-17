import assert from 'node:assert/strict';
import {mkdtemp,writeFile} from 'node:fs/promises';import {join} from 'node:path';import {execFileSync} from 'node:child_process';
import {RestoreClaims} from './claims.mjs';
const request={game:'FKREAL1',checkpoint:'11111111-1111-4111-8111-111111111111',source:5,sealed:'a'.repeat(64),target:7,slot:'fk-1'};
const lineage=({game,checkpoint,source,sealed})=>({game,checkpoint,source,sealed});
const other={...request,game:'FKREAL2',checkpoint:'22222222-2222-4222-8222-222222222222',target:8,slot:'fk-2'};
if(process.argv[2]==='--child'){
 const db=new RestoreClaims(process.argv[3]);
 try{
  assert.equal(db.state(7),'RESERVED');assert.equal(db.reserve(request),null);
  assert.equal(db.reserve({...request,target:9,slot:'fk-2'}),null);
  assert.equal(db.reserve({...other,target:9,slot:'fk-1'}),null);
  const allow=db.reserve(other);assert.ok(allow);assert.equal(db.settle(allow,'ACCEPTED'),'ACCEPTED');
  assert.equal(db.reserve(other),null);
  console.log('PASS fresh-process refusal and independent slot');
 }finally{db.close();}
}else{
 assert.deepEqual(process.argv.slice(2),['--synthetic-rehearsal']);
 const dir=await mkdtemp(join(import.meta.dirname,'fixture-')),db=join(dir,'fixture.sqlite');
 const a=new RestoreClaims(db),b=new RestoreClaims(db);
 try{
  assert.equal(a.reserve(request),null);assert.equal(a.register(lineage(request)),'REGISTERED');
  assert.equal(b.register(lineage(request)),'UNCHANGED');assert.equal(b.reserve({...request,sealed:'c'.repeat(64)}),null);
  const permit=a.reserve(request);assert.ok(permit);assert.equal(b.reserve(request),null);
  assert.throws(()=>b.settle(permit,'ACCEPTED'),/invalid permit/);
  assert.equal(a.register(lineage(other)),'REGISTERED');
 }finally{a.close();b.close();}
 const independent=execFileSync(process.execPath,[join(import.meta.dirname,'test.mjs'),'--child',db],{encoding:'utf8',windowsHide:true}).trim();assert.match(independent,/PASS/);
 const c=new RestoreClaims(db);
 try{
  assert.throws(()=>c.register({...lineage(request),checkpoint:other.checkpoint,source:7}),/not advancing/);
  assert.equal(c.reserve({...other,target:7}),null);
  const next={...other,checkpoint:'33333333-3333-4333-8333-333333333333',source:8,target:10};
  assert.equal(c.register(lineage(next)),'REGISTERED');const claim=c.reserve(next);assert.ok(claim);
  assert.equal(c.settle(claim,'UNCERTAIN'),'UNCERTAIN');
  assert.equal(c.reserve({...next,target:11}),null);assert.equal(c.state(10),'UNCERTAIN');
  assert.throws(()=>c.register({...lineage(next),checkpoint:other.checkpoint,source:10}),/not advancing/);
 }finally{c.close();}
 const proof={independent,scope:'synthetic SQLite-only, no process launches except fresh Node reader',duplicateAcrossHandlesRefused:true,reservedAcrossRestartRefused:true,uncertainRefused:true,matchingNextLineageAccepted:true,slotIsolation:true};
 await writeFile(join(dir,'receipt.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify({dir,...proof}));
}
