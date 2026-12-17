'use strict';
// Proof recheck, no network and no modification to any receipt. All profiles are synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const read=f=>fs.readFileSync(f,'utf8');
const runs=new Set();
function check(p,dir,team){
  const legacy=p.version!=='26.3', compat=p.version==='1.7.10',n=team?3:2;
  const jar='ArcadiaFK-'+(legacy?'Legacy':'Modern')+'-QA-0.2.0-dev.jar';
  const digest=crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,jar))).digest('hex').toUpperCase();
  assert.equal(p.digest,digest);
  assert.ok(read(path.join(dir,'SHA256SUMS')).includes(digest+'  '+jar));
  assert.equal(p.hostAccepted,true);assert.equal(p.nonHostDenied,true);
  assert.equal(p[team?'allReceivedRedWin':'bothReceivedRedWin'],true);
  assert.equal(p.rows.length,n);assert.equal(p.scoreboard.length,n);
  const event=p.events.join('\n');
  assert.equal(event.includes('FK_COMPAT17_READY'),compat);
  assert.ok(event.includes('FK_SPECTATOR mode='+(compat?'ADVENTURE':'SPECTATOR')+' allowFlight=true'));
  assert.ok(event.includes('reason=CAPTURE winner=red'));
  let prev=-1;
  for(const tag of ['state=WAITING','day=1 phase=PREPARATION','day=2 phase=PVP','day=3 phase=NETHER','day=4 phase=ASSAULT','state=FINISHED day=5']){
    const i=event.indexOf(tag,prev+1); assert.ok(i>prev,'missing '+tag);prev=i;
  }
  for(const frame of p.rows) for(const key of ['Reste 00:','Equipes','Assaut','Bleus OUT','Rouges WIN'])
    assert.equal(frame[key],legacy?62:111,'wrong scoreboard packet '+key);
  for(const words of p.scoreboard) for(const word of ['Reste 00:32','Reste 00:19','Jour 1','Jour 5','Assaut','Rouges WIN','Bleus OUT'])
    assert.ok(words.includes(word),'missing scoreboard word '+word);
  if(team) {
    const chat=legacy?2:124;
    assert.deepEqual(p.privatePackets,[[chat],[],[chat]],'team-only delivery');
    assert.equal(p.tags.length,3);
    for(const tags of p.tags) {
      for(const tag of ['[R]','[B]'])assert.ok(tags[tag]?.includes(legacy?56:71),tag+' tab missing');
      for(const tag of ['[Rouges]','[Bleus]'])assert.ok(tags[tag]?.includes(legacy?62:111),tag+' identity missing');
    }
  }
  if(legacy){
    const text=read(path.join(dir,p.fixture+'-entities.txt'));
    assert.equal((text.match(/Object successfully summoned/g)||[]).length,2);
    assert.ok(text.includes('Found FKAuditCow'));
    assert.equal(text.includes('Found FKAuditRabbit'),!compat);
  }
}
for(const label of process.argv.length===2?['02-sidebar','03-equipes']:process.argv.slice(2)){
  assert.ok(['02-sidebar','03-equipes'].includes(label));
  const dir=path.join(__dirname,'proofs',label),team=label==='03-equipes',versions=[];
  for(const file of fs.readdirSync(dir).filter(x=>x.endsWith('.json'))){
    const p=JSON.parse(read(path.join(dir,file)));
    assert.equal(file,p.fixture+'.json');assert.ok(!runs.has(p.fixture));runs.add(p.fixture);
    check(p,dir,team);
    if(team) {
      const bad=structuredClone(p);
      bad.privatePackets[1]=bad.privatePackets[0];
      assert.throws(()=>check(bad,dir,team),/team-only delivery/);
    }
    const bad=structuredClone(p);bad.rows[0].Equipes=0;
    assert.throws(()=>check(bad,dir,team),/wrong scoreboard packet/);
    versions.push(p.version);
    console.log('PASS',label,p.fixture,p.rows.length+' clients',p.digest.slice(0,12));
  }
  assert.deepEqual(versions.sort(),['1.7.10','1.8.9','26.3']);
}
console.log('PASS',runs.size,'recorded matches, not a deployment');
