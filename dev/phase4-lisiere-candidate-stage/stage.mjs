import fs from 'node:fs/promises';import {constants} from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
const base='C:/MinecraftFK',j=path.join,dev=j(base,'dev'),home=import.meta.dirname,source=j(dev,'phase3-map-validation');
assert.equal((await fs.realpath(home)).toLowerCase(),j(dev,'phase4-lisiere-candidate-stage').toLowerCase());
const sha=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex').toUpperCase();
const expected=[
 ['ArcadiaFK gameplay candidate, exact clean tested JAR',j(dev,'phase4-gameplay-panda-candidate/build-aemy4h/ArcadiaFK-Legacy-0.3.0-panda-candidate.1.jar'),'backend/plugins/ArcadiaFK.jar','0BE60CA3991CBE24E61DC92FD8BA1D5ABDB4D522EB3DC781D88920FA73BBDA44'],
 ['ArcadiaGuard mandatory forwarding protection',j(base,'phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),'backend/plugins/ArcadiaGuard.jar','C517627CD8D796C53AD26CAE2E4D14DA419D8F9FAE2F40FD9022A0B5AD68C728'],
 ['FKSpawn Explore, map-specific first-join companion, NOT gameplay candidate',j(source,'FKSpawn-Explore.jar'),'backend/plugins/FKSpawn.jar','15057D203C1822A44B80965B472CC8F789E76F9AF3C0B178D2AAEEE076FFF39D'],
 ['local PandaSpigot distribution reference',j(base,'downloads/pandaspigot-227.jar'),null,'372F59E515AAF08FCDFA7501F600DEFC09B986DFA22C535D364F9AC3681D07FA'],
 ['local Velocity distribution reference',j(base,'downloads/velocity-4.4.1-1.jar'),null,'B42E65870C967E066C4EC464FCEBFA115658FACB676E0CCE6077116B094E0B78']
];
const manifestFile=j(source,'Lisiere.SHA256');assert.equal(await sha(manifestFile),'659B7147BAD1553988240AE1D63996902953C9A49FB944323E46D29D5B044FEF');
const paths=new Set(['level.dat','region/r.-1.-1.mca','region/r.-1.0.mca','region/r.0.-1.mca','region/r.0.0.mca']);
for(const line of (await fs.readFile(manifestFile,'utf8')).trim().split(/\r?\n/)){
 const m=line.match(/^([A-F0-9]{64})\s+lisiere\\(.+)$/);assert.ok(m);
 const local=m[2].replaceAll('\\','/');assert.ok(paths.delete(local),'unexpected or duplicate map input');
 expected.push(['frozen Lisiere map',j(source,'lisiere',local),'backend/lisiere/'+local,m[1]]);
}
assert.equal(paths.size,0);
for(const [,file,,hash] of expected){assert.equal((await fs.lstat(file)).isSymbolicLink(),false);assert.equal(await sha(file),hash,file);}
const plan={version:'1.8.9',protocol:47,playerAccess:'PROFILES_REQUIRED; online Velocity only, no offline UUID fallback',
 map:{id:'lisiere',world:'lisiere',seed:2339247,borderRadius:600,spawn:[0.5,70,0.5]},
 teams:[{id:'blue',name:'Bleus',color:'BLUE',base:{x:280,y:77,z:-280,radius:16}},
        {id:'green',name:'Verts',color:'GREEN',base:{x:280,y:90,z:280,radius:16}}],
 backend:{bind:'127.0.0.1',port:30001,onlineMode:false,whitelist:true,
   jvm:['-Darcadia.slot.enable=true','-Darcadia.slot.port=30001','-Darcadia.forwarding.file=<isolated freshly generated shared forwarding secret>']},
 proxy:{bind:'127.0.0.1',port:35920,onlineMode:true,forceKeyAuthentication:true,forwardingMode:'BUNGEEGUARD',target:'127.0.0.1:30001'},
 gameJson:'WITHHELD: require two authorized, rostered, online-verified Java username+UUID pairs and explicit launch scope',
 plannedMatch:{kind:'private direct map test for two (not full orchestration queue)',onlineAuthorizationRequired:true}};
const properties='server-ip=127.0.0.1\nserver-port=30001\nonline-mode=false\nwhite-list=true\nenforce-whitelist=true\nlevel-name=lisiere\nlevel-seed=2339247\nlevel-type=DEFAULT\nspawn-protection=16\nenable-query=false\nenable-rcon=false\nmax-players=2\n';
const spigot='settings:\n  bungeecord: true\n';
const old=(await fs.readFile(j(base,'phase1/servers/velocity/velocity.toml'),'utf8')).replace(/\r/g,'');
const proxy=old.replace('bind = "127.0.0.1:25565"','bind = "127.0.0.1:35920"').replace(/^lobby = .*\n|^fk-2 = .*\n/gm,'').replace('try = ["lobby"]','try = ["fk-1"]');
assert.match(proxy,/^bind = "127\.0\.0\.1:35920"$/m);assert.match(proxy,/^fk-1 = "127\.0\.0\.1:30001"$/m);
assert.match(proxy,/^try = \["fk-1"\]$/m);assert.match(proxy,/^online-mode = true$/m);assert.match(proxy,/^force-key-authentication = true$/m);
assert.match(proxy,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);assert.match(proxy,/^forwarding-secret-file = "forwarding.secret"$/m);
assert.doesNotMatch(proxy,/^lobby\s*=|^fk-2\s*=/m);
const artifacts=expected.map(([scope,file,staged,sha256])=>({scope,source:path.relative(base,file),staged,sha256}));
const planText=JSON.stringify(plan,null,2)+'\n', manifest=JSON.stringify(artifacts,null,2)+'\n';
const layout={'backend/server.properties':properties,'backend/spigot.yml':spigot,'backend/whitelist.json':'[]\n',
 'proxy/velocity.toml':proxy,'game.plan.json':planText,'inventory.json':manifest};
async function exists(f){try{await fs.lstat(f);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function verify(dir){
 assert.ok(/^stage-[A-Za-z0-9]{6}$/.test(path.basename(dir)));assert.equal(await fs.realpath(dir),dir);
 for(const [,file,out,hash] of expected){
  assert.equal(await sha(file),hash,file);
  if(out){assert.equal((await fs.lstat(j(dir,out))).isSymbolicLink(),false);assert.equal(await sha(j(dir,out)),hash,out);}
 }
 for(const [rel,value] of Object.entries(layout))assert.equal(await fs.readFile(j(dir,rel),'utf8'),value);
 const files=(await fs.readdir(dir,{recursive:true,withFileTypes:true})).filter(x=>!x.isDirectory())
  .map(x=>path.relative(dir,j(x.parentPath,x.name)).replaceAll('\\','/')).sort();
 const list=[...Object.keys(layout),...expected.map(x=>x[2]).filter(Boolean)];if(await exists(j(dir,'receipt.json')))list.push('receipt.json');
 assert.deepEqual(files,list.sort());
 const all=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true});
 const portOccupied={};
 for(const n of [30001,35920])portOccupied[n]=all.split(/\r?\n/).some(x=>new RegExp('^\\s*TCP\\s+\\S+:'+n+'\\s+\\S+\\s+LISTENING','i').test(x));
 return {stage:path.basename(dir),scope:'offline staged only; production untouched; no listener opened',copyHashesVerified:expected.filter(x=>x[2]).length,
  runtimeReferencesPinned:2,safeMapFiles:5,cleanGameJar:true,spawnCompanion:'Explore only; native combined join untested',
  proxyOnlineAuth:true,backendLoopback:'127.0.0.1:30001',proxyLoopback:'127.0.0.1:35920',portOccupied,canLaunch:false,
  blockers:['Two verified Java profiles not supplied','No game.json, no secret, no EULA runtime acceptance','Only local clients until separately authorized private access exists']};
}
const [arg,id,...rest]=process.argv.slice(2);assert.equal(rest.length,0);
if(arg==='--stage-offline'&&id===undefined){
 const dir=await fs.mkdtemp(j(home,'stage-'));
 for(const [,file,relative] of expected){
  if(relative){const f=j(dir,relative);await fs.mkdir(path.dirname(f),{recursive:true});await fs.copyFile(file,f,constants.COPYFILE_EXCL);}
 }
 for(const [rel,value] of Object.entries(layout)){const f=j(dir,rel);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,value,{flag:'wx'});}
 const proof=await verify(dir);
 await fs.writeFile(j(dir,'receipt.json'),JSON.stringify(proof,null,2),{flag:'wx'});
 console.log(JSON.stringify({dir,...proof}));
}else if(arg==='--verify'&&/^stage-[A-Za-z0-9]{6}$/.test(id??'')){
 console.log(JSON.stringify(await verify(j(home,id))));
}else throw Error('Expected --stage-offline or --verify stage-XXXXXX; cannot launch');
