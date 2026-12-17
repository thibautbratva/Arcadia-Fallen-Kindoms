'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const nameRE=/^[A-Za-z0-9_]{3,16}$/;
const uuidRE=/^[0-9a-f]{8}-[0-9a-f]{4}-[34][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const keys=(obj,expected)=>assert.deepEqual(Object.keys(obj).sort(),[...expected].sort());
const read=(dir,n)=>{const p=path.join(dir,n),s=fs.lstatSync(p);assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.size<=(n.endsWith('.jar')?50331648:10485760));return p;};
function verify(arg,action,explicit){
 assert.match(arg??'',/^human-stage-[A-Za-z0-9]{6}$/);
 const stage=path.join(__dirname,arg);
 assert.equal(fs.realpathSync(stage).toLowerCase(),stage.toLowerCase());
 const rosterFile=read(stage,'mixed-roster.csv'),gameFile=read(stage,'game-roster.json');
 const ref=JSON.parse(fs.readFileSync(read(stage,'receipt.json'),'utf8'));
 assert.equal(ref.scope,'offline preparation only');assert.equal(ref.playable,false);
 const rows=fs.readFileSync(rosterFile,'utf8').trim().split(/\r?\n/).map(x=>x.split(','));
 const map=new Map(),names=new Set();
 assert.ok(rows.length>=3&&rows.length<=8);
 for(const row of rows){const [name,role,id]=row;assert.ok(row.length===3&&nameRE.test(name)&&['official','guest'].includes(role)&&uuidRE.test(id)&&!map.has(id)&&!names.has(name.toLowerCase()));names.add(name.toLowerCase());map.set(id,{name,role,id});}
 const game=JSON.parse(fs.readFileSync(gameFile,'utf8'));keys(game,['host','players','whitelist']);
 assert.equal(map.get(game.host)?.role,'official');
 assert.ok(rows.some(x=>x[1]==='guest'));
 assert.equal(game.players.length,map.size);assert.equal(game.whitelist.length,map.size);
 assert.deepEqual(new Set(game.players.map(x=>x.uuid)),new Set(map.keys()));
 for(const p of game.players){keys(p,['uuid','team']);assert.ok(['red','blue'].includes(p.team));}
 assert.deepEqual(new Set(game.whitelist.map(x=>x.uuid)),new Set(map.keys()));
 for(const p of game.whitelist){keys(p,['uuid','name']);assert.equal(p.name,map.get(p.uuid)?.name);}
 const reds=game.players.filter(x=>x.team==='red').length;assert.ok(reds>0&&reds<map.size&&Math.abs(reds-(map.size-reds))<=1);
 const assets={
  'ArcadiaProxy-Mixed-QA-r3.jar':'70fce492338112cf1a610ff0f06465b3f4e15627c76e6dc51c09af57146c24ec',
  'LibreLoginNext-0.26.6.jar':'22ebfca115a4f928b4761b2551c1601d59b5d886d8db20583d85b1d535a2694f'
 };
 for(const [f,digest] of Object.entries(assets))assert.equal(sha(read(__dirname,f)),digest);
 const checks={roster:sha(rosterFile),game:sha(gameFile),auth:null,eula:null,approval:false};
 let auth,eula;
 if(fs.existsSync(path.join(stage,'user-data.db'))){auth=read(stage,'user-data.db');checks.auth=sha(auth);}
 if(fs.existsSync(path.join(stage,'eula.txt'))){eula=read(stage,'eula.txt');assert.ok(/^eula=true$/m.test(fs.readFileSync(eula,'utf8').replaceAll('\r','')));checks.eula=sha(eula);}
 for(const file of ['user-data.db-wal','user-data.db-shm','used.json'])assert.ok(!fs.existsSync(path.join(stage,file)),'Staged profile not cold or already used.');
 if(action==='--start-local'){
  const approved=JSON.parse(fs.readFileSync(read(stage,'local-launch-approval.json'),'utf8'));
  keys(approved,['roster','game','auth','eula','scope','preEnrolled','minutes']);
  assert.ok(auth&&eula&&explicit==='--confirm-local-only'&&approved.scope==='loopback-human-only'&&approved.preEnrolled===true);
  for(const field of ['roster','game','auth','eula'])assert.equal(approved[field],checks[field]);
  assert.ok(Number.isInteger(approved.minutes)&&approved.minutes>=5&&approved.minutes<=60);
  checks.approval=true;
  return {stage,rows,game,checks,auth,eula,minutes:approved.minutes};
 }
 console.log(JSON.stringify({profile:arg,checks,playerCount:map.size,configuredListen:'127.0.0.1:36340 only',canLaunch:false,reason:'Requires reviewed approved hashes, no public route, explicit --start-local plus --confirm-local-only'},null,2));
 return null;
}
module.exports={verify};


