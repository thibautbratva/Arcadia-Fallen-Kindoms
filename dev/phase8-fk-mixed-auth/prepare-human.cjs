'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root='C:/MinecraftFK';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const nameRE=/^[A-Za-z0-9_]{3,16}$/;
const uuidRE=/^[0-9a-f]{8}-[0-9a-f]{4}-[34][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const guess=/^(?:test|dummy|placeholder|your_?|prenom|pseudo|joueur|replace|example|sample|staff1|guestother|arcguest8qa47)/i;
const guestUuid=name=>{const b=crypto.createHash('md5').update('OfflinePlayer:'+name).digest();b[6]=(b[6]&15)|48;b[8]=(b[8]&63)|128;return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');};
const keys=(obj,expected)=>assert.deepEqual(Object.keys(obj).sort(),[...expected].sort(),'Unexpected/missing field (never include credentials)');
function validate(x){
 keys(x,['schema','scope','host','players']);assert.equal(x.schema,1);assert.equal(x.scope,'lisiere-private-mixed');
 assert.ok(typeof x.host==='string'&&nameRE.test(x.host)&&!guess.test(x.host),'Invalid host');
 assert.ok(Array.isArray(x.players)&&x.players.length>=3&&x.players.length<=8,'Need 3?8 participants');
 const names=new Set(),ids=new Set();let official=0,guests=0,red=0,blue=0,host;
 const rows=x.players.map(p=>{
  const premium=p.type==='official';
  keys(p,premium?['name','type','team','officialUuid','verifiedSessionProfile']:['name','type','team','preEnrollmentConfirmed']);
  assert.ok(['official','guest'].includes(p.type)&&['red','blue'].includes(p.team),'Invalid type or team');
  assert.ok(nameRE.test(p.name)&&!guess.test(p.name),'Invalid or example nickname');
  const label=p.name.toLowerCase();assert.ok(!names.has(label),'Duplicate name');names.add(label);
  if(p.team==='red')red++;else blue++;
  let uuid;
  if(premium){assert.equal(p.verifiedSessionProfile,true,'Official identity lookup not confirmed');assert.ok(uuidRE.test(p.officialUuid)&&p.officialUuid[14]==='4','Official UUID not canonical');uuid=p.officialUuid;official++;}
  else{assert.equal(p.preEnrollmentConfirmed,true,'Guest pre-enrollment not confirmed');uuid=guestUuid(p.name);guests++;}
  assert.ok(!ids.has(uuid),'Duplicate UUID');ids.add(uuid);
  const row={...p,uuid};
  if(label===x.host.toLowerCase()){assert.ok(premium,'Host must be official');host=row;}
  return row;
 });
 assert.ok(host&&official>=1&&guests>=1,'Official host and at least one guest are required');
 assert.ok(red&&blue&&Math.abs(red-blue)<=1,'Teams unbalanced');
 return {rows,host,groups:{official,guests,red,blue}};
}
function selfTest(){
 // These objects are only in-memory validation fixtures, never used to provision or launch.
 const name=()=> 'AA'+crypto.randomBytes(5).toString('hex');
 const o=()=>({name:name(),type:'official',team:'red',officialUuid:crypto.randomUUID(),verifiedSessionProfile:true});
 const g=team=>({name:name(),type:'guest',team,preEnrollmentConfirmed:true});
 const h=o();const valid={schema:1,scope:'lisiere-private-mixed',host:h.name,players:[h,g('red'),g('blue')]};
 const v=validate(valid);assert.equal(v.groups.guests,2);
 const checks=[a=>a.players[0].verifiedSessionProfile=false,a=>a.players[1].preEnrollmentConfirmed=false,a=>a.host=a.players[1].name,a=>a.players[1].name=a.players[0].name.toLowerCase(),a=>a.players[2].name='Placeholder',a=>a.players[2].team='red',a=>a.players[1].password='irrelevant',a=>a.players[0].officialUuid=guestUuid(a.players[1].name),a=>a.players.pop()];
 for(const c of checks){const x=structuredClone(valid);c(x);assert.throws(()=>validate(x));}
 console.log('PASS 10 dry-run roster checks (no file written and no listener).');
}
const cmd=process.argv[2];if(cmd==='--self-test'&&process.argv.length===3){selfTest();process.exit(0);}
assert.ok(['--check','--prepare-offline'].includes(cmd)&&process.argv.length===4,'Use --self-test, --check path.json or --prepare-offline path.json; no start mode');
const file=process.argv[3];assert.ok(fs.statSync(file).size<=8192,'Roster too large');
const raw=fs.readFileSync(file),checked=validate(JSON.parse(raw));
const stage=path.join(root,'dev/phase4-lisiere-candidate-stage/stage-QUSdjs');
const files=[
 ['ArcadiaProxy-Mixed-QA-r3.jar',path.join(__dirname,'ArcadiaProxy-Mixed-QA-r3.jar'),'70fce492338112cf1a610ff0f06465b3f4e15627c76e6dc51c09af57146c24ec'],
 ['LibreLoginNext-0.26.6.jar',path.join(__dirname,'LibreLoginNext-0.26.6.jar'),'22ebfca115a4f928b4761b2551c1601d59b5d886d8db20583d85b1d535a2694f'],
 ['ArcadiaFK.jar',path.join(stage,'backend/plugins/ArcadiaFK.jar'),'0be60ca3991cbe24e61dc92fd8ba1d5abdb4d522eb3dc781d88920fa73bbda44'],
 ['ArcadiaGuard.jar',path.join(stage,'backend/plugins/ArcadiaGuard.jar'),'c517627cd8d796c53ad26cae2e4d14da419d8f9fae2f40fd9022a0b5ad68c728'],
 ['FKSpawn.jar',path.join(stage,'backend/plugins/FKSpawn.jar'),'15057d203c1822a44b80965b472cc8f789e76f9af3c0b178d2aaeee076fff39d']
];
const assets=files.map(([label,src,digest])=>{const actual=sha(fs.readFileSync(src));assert.equal(actual,digest,'Artifact mismatch: '+label);return {label,sha256:actual};});
const receipt={scope:'offline preparation only',playable:false,productionTouched:false,rosterHash:sha(raw),groups:checked.groups,assets,proxy:'127.0.0.1:36340',match:'127.0.0.1:30001',service:'127.0.0.1:30100'};
if(cmd==='--prepare-offline'){
 const out=fs.mkdtempSync(path.join(__dirname,'human-stage-'));
 const wr=(n,t)=>fs.writeFileSync(path.join(out,n),t,{flag:'wx'});
 wr('mixed-roster.csv',checked.rows.map(p=>[p.name,p.type,p.uuid].join(',')).join('\n')+'\n');
 wr('game-roster.json',JSON.stringify({host:checked.host.uuid,players:checked.rows.map(p=>({uuid:p.uuid,team:p.team})),whitelist:checked.rows.map(p=>({name:p.name,uuid:p.uuid}))},null,2)+'\n');
 wr('receipt.json',JSON.stringify(receipt,null,2)+'\n');
 receipt.stage=path.basename(out);
}
console.log(JSON.stringify(receipt,null,2));
