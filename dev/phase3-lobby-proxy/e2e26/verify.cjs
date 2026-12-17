'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase();
const join=path.join;
const id=process.argv[2];assert.ok(/^fk-test-[a-zA-Z0-9]{6}$/.test(id));
const base=join(__dirname,'work',id);
const text=fs.readFileSync(join(base,'proof.json'),'utf8');
assert.doesNotMatch(text,/SYNTHETIC_|Bearer|forwarding\.secret|\/fk lier/);
const p=JSON.parse(text);assert.equal(p.fixture,id);assert.equal(p.health,204);assert.equal(p.version,'26.3');
assert.equal(p.protocols[2],777);assert.equal(p.configPasses.length,3);assert.ok(p.configPasses.every(x=>Number.isSafeInteger(x)&&x>=3));assert.equal(p.menuInventory,'Rejoindre ma partie');
const stage=p.timeline.map(t=>t.phase??t.command);
assert.deepEqual(stage,['listen','READY','READY','RUNNING','ARCHIVING','CLEANING','ENDED']);
for(const t of p.timeline){
  assert.equal(t.slot,'fk-1');assert.equal(t.generation,1);assert.equal(t.gameCode,'FKCONTROL26');
  assert.equal(!!t.free,t.phase==='ENDED');
}
assert.deepEqual(p.timeline.at(-1).events.map(e=>e.kind+':'+e.sequence),['ready:1','started:2','stats:3','ended:4']);
assert.equal(p.timeline[0].host,'127.0.0.1');assert.equal(p.timeline[0].port,30100);
for(const k of ['directDenied','guestDenied','wrongVersionDenied','nonHostDenied','afterFinishDenied','worldTeleportsByConsole','allRecipeChildrenExited','portsReleased'])assert.equal(p[k],true,k);
assert.deepEqual(p.allAdmitted,['ArcFKBot7','ArcFKBot8','ArcFKBot26']);assert.deepEqual(p.allReturned,p.allAdmitted);
for(const n of p.allAdmitted) {
   const records=p.proxyLog.filter(s=>s.includes(n+' -> ')).map(s=>s.includes('-> lobby')?'lobby':'fk-1');
   assert.deepEqual(records.slice(-3),['lobby','fk-1','lobby']);
}
const logs=p.slotLog.join('\n');
assert.match(logs,/FK_ATTESTED_HOST 0776e368-b007-3ab1-888b-98f96cb43697 START/);
assert.match(logs,/FK_EVENT state=RUNNING/);assert.match(logs,/reason=CAPTURE winner=red/);
for(const event of ['READY 1','STARTED 2','STATS 3','ENDED 4'])assert.ok(logs.includes('FK_HTTP_ACK '+event));
const archive=join(base,'archive-FKCONTROL26-g1'),sums=join(archive,'SHA256.json');assert.equal(hash(sums),p.archive.manifest);
const files=JSON.parse(fs.readFileSync(sums,'utf8'));assert.equal(Object.keys(files).length,p.archive.files);
assert.ok(files['world/level.dat']);
for(const [f,digest] of Object.entries(files)){
  assert.ok(path.resolve(archive,f).startsWith(archive+path.sep));
  assert.equal(hash(join(archive,f)),digest);
}
assert.equal(fs.existsSync(join(base,'panda')),false);
for(const [jar,folder] of [['slot','retired-panda-g1/plugins/ArcadiaFK.jar'],['lobby','paper/plugins/ArcadiaLobby.jar'],['proxy','velocity/plugins/ArcadiaProxy-LoopbackFixture.jar']])assert.equal(hash(join(base,folder)),p.hashes[jar]);
console.log('PASS offline 26.3 proof '+id+' / 3 synthetic members routed in & out, 4 HTTP events, 3 frozen jars, archive '+p.archive.files+' files.');
