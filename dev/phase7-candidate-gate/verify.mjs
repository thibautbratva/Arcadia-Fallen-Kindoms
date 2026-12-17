import fs from 'node:fs/promises';import assert from 'node:assert/strict';import path from 'node:path';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
const base='C:\\MinecraftFK', d=(...p)=>path.join(base,'dev',...p);
assert.deepEqual(process.argv.slice(2),['--verify-only']);
const sha=b=>createHash('sha256').update(b).digest('hex');
async function bytes(p,h){const b=await fs.readFile(p);assert.equal(sha(b),h.toLowerCase(),p);return b;}
function entries(b){
 let end=b.length-22;while(end>=Math.max(0,b.length-65557)&&!(b.readUInt32LE(end)===0x06054b50&&end+22+b.readUInt16LE(end+20)===b.length))end--;
 assert.ok(end>=0&&b.readUInt32LE(end)===0x06054b50);
 const n=b.readUInt16LE(end+10),off=b.readUInt32LE(end+16),size=b.readUInt32LE(end+12);assert.equal(off+size,end);
 let p=off;const out=[];
 for(let i=0;i<n;i++){assert.equal(b.readUInt32LE(p),0x02014b50);const len=b.readUInt16LE(p+28);out.push(b.subarray(p+46,p+46+len).toString('utf8'));p+=46+len+b.readUInt16LE(p+30)+b.readUInt16LE(p+32);}
 assert.equal(p,end);assert.equal(new Set(out).size,n);return out;
}
const legacy='0be60ca3991cbe24e61dc92fd8ba1d5abdb4d522eb3dc781d88920fa73bbda44',modern='aa6d8d054bfcebe2eeb1225dd6fbcf53cd718fc41b9c5683e2ae9769999313e6';
for(const [kind,ids,jar,hash] of [
 ['panda',['build-aemy4h','build-Ky3blH'],'ArcadiaFK-Legacy-0.3.0-panda-candidate.1.jar',legacy],
 ['paper',['build-4F3K3F','build-qjg3nu'],'ArcadiaFK-Modern-0.3.0-paper-candidate.1.jar',modern]
]){
 for(const id of ids){const e=entries(await bytes(d('phase4-gameplay-'+kind+'-candidate',id,jar),hash));
 assert.ok(e.includes('plugin.yml')&&e.some(x=>x.endsWith('.class')));assert.ok(!e.some(x=>/(?:MatchEvents|Fixture|CheckpointQA|FKSpawn)/i.test(x)),e.join('\n'));}
 console.log('PASS '+kind+' two identical builds and no named QA fixture entries');
}
for(const [kind,id,hash,jar,players] of [
 ['panda','match17-3bB9cI','59F95F43A9A266CEC6CB1FE6FF0CBBDC28D28F4B7D5107718317AB717AF4C8EB',legacy,'translatedProtocol5Players'],
 ['panda','match-fEYlUh','88B42B2D7D1A7A31258ABAAC9823B81E9BAAE7AC335D2352622DB0D96DAA1EF2',legacy,'nativeProtocol47Players'],
 ['paper','match-DEiwox','786560447E604B34F3A572BF8F867F523E71711A0D677A7877EE11CE035E496A',modern,'clientResultCount']
]){
 const r=JSON.parse(await bytes(d('phase4-gameplay-'+kind+'-candidate',id,'receipt.json'),hash));
 assert.equal(r.jarSha256,jar);assert.equal(r[players],3);assert.equal(r.nonHostDenied,true);assert.equal(r.directBackendDenied??r.directNonForwardedRefused,true);assert.equal(r.hostAccepted??r.hostStarted,true);assert.equal(r.gracefulExits,true);assert.equal(r.portsReleased,true);
 if(kind==='panda'){assert.equal(r.victoryReceived,3);assert.match(r.result,/FINISHED.*CAPTURE winner=red/);}else{assert.equal(r.protocol,777);assert.equal(r.capture,'red');assert.ok(r.states.some(x=>x.includes('FINISHED')&&x.includes('winner=red')));}
 console.log('PASS '+id+' exact candidate, three synthetic clients, capture, guard and shutdown');
}
const execute=(dir,file,args)=>execFileSync(process.execPath,[d(dir,file),...args],{cwd:d(dir),encoding:'utf8',windowsHide:true});
const old=execute('phase7-local-release-inventory','verify.mjs',['--verify-local-evidence']);assert.match(old,/"evidenceVerified":true,"releaseAuthorized":false/);console.log('PASS previous offline release evidence and 26.3 restoration seal');
const staged=JSON.parse(execute('phase4-lisiere-candidate-stage','stage.mjs',['--verify','stage-QUSdjs']));assert.equal(staged.canLaunch,false);assert.equal(staged.safeMapFiles,5);assert.equal(staged.proxyOnlineAuth,true);console.log('PASS Lisiere isolated stage and launch refusal');
console.log(JSON.stringify({offlineEvidenceVerified:true,releaseAuthorized:false,distributionBuilt:false,humanMatchVerified:false,legacyDurableRestoreVerified:false}));


