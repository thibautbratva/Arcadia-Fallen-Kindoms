import fs from 'node:fs/promises';import path from 'node:path';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
const base='C:\\MinecraftFK',j=(...a)=>path.join(base,...a),d=(...a)=>j('dev',...a);
const sha=async p=>createHash('sha256').update(await fs.readFile(p)).digest('hex').toUpperCase();
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const eqhash=async(p,h)=>assert.equal(await sha(p),h,p);
const candidate=[
 ['production candidate, not deployed',d('phase3-lobby-proxy/build/ArcadiaLobby-0.3.0-dev.jar'),'3D04CE306D698CDB5FB15AA749D4FCFEA9C6ACBD700BD9DC86FBA3F990D72C9F'],
 ['production candidate, not deployed',d('phase3-lobby-proxy/build/ArcadiaProxy-0.3.0-dev.jar'),'7096F553DE09847DCBFBA0E3BF970BDF1AD6695F5CA929CF81CF75E6F353A257'],
 ['existing base component, not a new release',j('phase1/plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),'D4BC1FF4FF7A854BB3E0EE46B2EACECB06CCFC201492C60ACC6D928C05FCB2A3'],
 ['existing base component, not a new release',j('phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),'C517627CD8D796C53AD26CAE2E4D14DA419D8F9FAE2F40FD9022A0B5AD68C728'],
 ['offline gameplay QA only',d('phase2-product-build/build-7wq6d1/ArcadiaFK-Legacy-offline-QA.jar'),'E7CB083D96887A507774B6487C9D9E5B59169AA292105D9EE482A3221FAFB521'],
 ['offline gameplay QA only',d('phase2-product-build/build-7wq6d1/ArcadiaFK-Modern-offline-QA.jar'),'9833EDB81FE8D7CC0D414C2B04BDDD5A2E3D1D56A38ECD966E9B18EB408E7193'],
 ['worker fixture plugin only',d('phase3-worker-real-restore/build/recipe-34cEXF/ArcadiaFK-Checkpoint-QA.jar'),'C08A5EA5A4E8A6E4A0CBC2B5AD27B2594D129EC9C0CBED96B9C1EBA706BDC78D'],
];
assert.deepEqual(process.argv.slice(2),['--verify-local-evidence']);
for(const [kind,file,digest] of candidate){await eqhash(file,digest);console.log('PASS '+kind+' '+path.basename(file)+' '+digest);}
for(const [version,dir,id,digest] of [
 ['1.7.10','e2e17','fk-test-XG2Tdb','B800CCBA70AEAB07252491DBDB4E32DF0126A216FB2801E00D81E4566361B053'],
 ['1.8.9','e2e','fk-test-NvNiYL','46BF88DEC9FC69001744FAD5A94B3A060EF11CBAC8BFBF9A669047978297B0CE'],
 ['26.3','e2e26','fk-test-tUNwkd','C7A4CC959F82ECEAA7D6C4F00F41534585C1E4548A31A69C51833957295F6511']
]){
 const home=d('phase3-lobby-proxy',dir),file=path.join(home,'work',id,'proof.json');
 await eqhash(file,digest);assert.equal((await read(file)).version,version);
 const out=execFileSync(process.execPath,[path.join(home,'verify.cjs'),id],{cwd:home,encoding:'utf8',windowsHide:true});
 assert.match(out,/^PASS offline /);process.stdout.write(out);
}
const w=d('phase3-worker-real-restore/build/recipe-34cEXF'),receipt=path.join(w,'receipt.json');
await eqhash(receipt,'408855018C6D06B8F5715139E8E976962EFADAA6AE518DC3E113E729C453759C');
const r=await read(receipt);
assert.deepEqual(r.transitions,['PREPARED','STARTING','READY','CHECKPOINTED','ARCHIVED','CLEANED','PREPARED','STARTING','READY']);
assert.equal(r.phase,'RUNNING');assert.match(r.request,/^[a-f0-9-]{36}$/);
assert.match(r.pauseAck,/frozenTicks=45/);assert.match(r.restoredLog,/time=3602->3603 red=1 kills=1 deaths=1 seq=4->7 replay_refused=true/);
assert.match(r.reservedReplay,/^PASS.*RESERVED/);assert.match(r.acceptedReplay,/^PASS.*ACCEPTED/);
assert.equal(r.sourceInventory,r.restoredInventory);assert.match(r.restoredInventory,/count: 29/);assert.match(r.chest,/count: 37/);assert(r.markerPackets.every(x=>x>0));
assert.equal(r.gracefulExits,true);assert.equal(r.portsReleased,true);
const bundle=path.join(w,'bundles',r.request),br=await read(path.join(bundle,'receipt.json'));
assert.equal(br.id,r.request);assert.equal(br.version,'26.3');assert.equal(br.sha256,r.manifestSha);
await eqhash(path.join(bundle,'pause.json'),br.pauseSha256.toUpperCase());
const {makeManifest}=await import('../phase3-world-checkpoint/checkpoint.mjs');
assert.equal((await makeManifest(path.join(bundle,'world'),br.identity)).sha256,br.sha256);
console.log('PASS 26.3 durable worker evidence incl. sealed bundle/tree; no native legacy durable restore evidence');
await eqhash(d('phase3-restore-claims/fixture-FmeXbi/receipt.json'),'88099EB2BB08B6D562399AA633775CFB55479F6231CAB113C1F862CB5BDF0EDC');
await eqhash(d('phase7-backup-rehearsal/fixture-wnsWtn/receipt.json'),'443A2E5FB0AD1A9867DC31D2552BC78A7DD003C70FBF0079545B5270FAA4BEC8');
console.log(JSON.stringify({evidenceVerified:true,releaseAuthorized:false,scope:'read-only local evidence; no server launch, deployment or new gameplay test'}));
