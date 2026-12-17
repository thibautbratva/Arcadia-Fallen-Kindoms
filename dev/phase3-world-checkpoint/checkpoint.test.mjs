import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {makeManifest,restore} from './checkpoint.mjs';
async function fixture(t){
 const base=await fs.mkdtemp(path.join(os.tmpdir(),'fk-world-fixture-'));
 t.after(()=>fs.rm(base,{recursive:true,force:true}));
 const source=path.join(base,'source'), destination=path.join(base,'target');
 await fs.mkdir(path.join(source,'world','region'),{recursive:true});
 const file=path.join(source,'world','region','r.0.0.mca');
 await fs.writeFile(file,'synthetic chunk');
 const identity='FK_7_generation_2', {sha256}=await makeManifest(source,identity);
 return {base,source,destination,file,expect:{identity,sha256}};
}
test('hash round trip and source preservation',async t=>{
 const x=await fixture(t); assert.deepEqual(await restore(x.source,x.destination,x.expect),{verified:true,sha256:x.expect.sha256});
 assert.equal((await makeManifest(x.source,x.expect.identity)).sha256,x.expect.sha256);
 assert.equal((await makeManifest(x.destination,x.expect.identity)).sha256,x.expect.sha256);
 await assert.rejects(restore(x.source,x.destination,x.expect),{code:'EEXIST'});
});
for(const k of ['tampered','missing','identity','untrusted-hash'])test(k,async t=>{
 const x=await fixture(t);
 if(k==='tampered')await fs.writeFile(x.file,'edited');
 if(k==='missing')await fs.unlink(x.file);
 if(k==='identity')x.expect.identity='OTHER';
 if(k==='untrusted-hash')x.expect.sha256='a'.repeat(64);
 await assert.rejects(restore(x.source,x.destination,x.expect),/source manifest mismatch/);
 await assert.rejects(fs.stat(x.destination),{code:'ENOENT'});
});
test('junction and destination containment',async t=>{
 const x=await fixture(t);
 await assert.rejects(restore(x.source,path.join(x.source,'inside'),x.expect),/overlaps/);
 const outside=path.join(x.base,'outside');await fs.mkdir(outside);
 const link=path.join(x.base,'link');await fs.symlink(outside,link,'junction');
 await assert.rejects(restore(x.source,path.join(link,'escape'),x.expect),/escaped/);
 await fs.symlink(outside,path.join(x.source,'junction'),'junction');
 await assert.rejects(makeManifest(x.source,x.expect.identity),/unsafe file type|escaped/);
 assert.deepEqual(await fs.readdir(outside),[]);
});
