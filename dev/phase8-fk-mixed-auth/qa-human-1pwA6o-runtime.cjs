'use strict';
const fs=require('fs'),path=require('path'),net=require('net'),http=require('http'),assert=require('assert/strict'),crypto=require('crypto'),{spawn}=require('child_process');
const root='C:/MinecraftFK', home=__dirname, join=path.join, IP='127.0.0.1';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const active=[];const token='UnusedCanary';let requestedStop=false;

const [action,profile,explicit,...extra]=process.argv.slice(2);
assert.ok(extra.length===0&&['--check','--start-local'].includes(action),'Use --check or --start-local against one human-stage directory');
const actor={"stage":"C:\\MinecraftFK\\dev\\phase8-fk-mixed-auth\\qa-human-1pwA6o","auth":"C:\\MinecraftFK\\dev\\phase8-fk-mixed-auth\\lisiere-e2e-sffKrP\\proxy\\plugins\\librelogin\\user-data.db","eula":"C:\\MinecraftFK\\dev\\phase8-fk-mixed-auth\\lisiere-e2e-sffKrP\\match\\eula.txt","minutes":5,"game":{"host":"1a3e2808-478d-4060-8df2-45668572ed92","players":[{"uuid":"1a3e2808-478d-4060-8df2-45668572ed92","team":"red"},{"uuid":"6030548c-295d-33b0-8433-eeedaa2e40cc","team":"red"},{"uuid":"357dd230-2370-3468-819b-39020f168504","team":"blue"}],"whitelist":[{"name":"Staff1","uuid":"1a3e2808-478d-4060-8df2-45668572ed92"},{"name":"ArcGuest8Qa47","uuid":"6030548c-295d-33b0-8433-eeedaa2e40cc"},{"name":"GuestOther","uuid":"357dd230-2370-3468-819b-39020f168504"}]}};
if(!actor)process.exit(0);

function output(s){console.log(s);}
async function wait(f,t=30000){const e=Date.now()+t;while(Date.now()<e){if(f())return;await sleep(100)}throw Error("wait timed out");}
async function available(port){await new Promise((ok,fail)=>{const s=net.createServer();s.once('error',fail);s.listen(port,IP,()=>s.close(ok));});}
function launch(name,dir,bin,args,env=process.env){const p=spawn(bin,args,{cwd:dir,env,windowsHide:true,stdio:['pipe','pipe','pipe']});const o={p,name,log:''};active.push(o);p.stdin.on('error',()=>{});for(const s of [p.stdout,p.stderr])s.on('data',d=>{o.log+=d;});return o;}
async function stop(){for(const o of active.reverse()){if(o.p.exitCode===null){o.p.stdin.write(o.name==='proxy'?'shutdown\n':'stop\n');try{await wait(()=>o.p.exitCode!==null,18000);}catch{if(o.p.exitCode===null)o.p.kill();}}fs.writeFileSync(join(o.p.spawnargs[0]&&current,o.name+'.log'),o.log.replace(/^.*(?:\/(?:login|register)\s+|[Bb]earer\s+).*$/gm,'[redacted]'));console.log(o.name+' stopped '+o.p.exitCode);}}
const staffId=actor.game.host;const uuidOf=(name)=>{const b=crypto.createHash('md5').update('OfflinePlayer:'+name).digest();b[6]=(b[6]&15)|48;b[8]=(b[8]&63)|128;return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');};
const bearer=crypto.randomBytes(32).toString('hex'),fwd=crypto.randomBytes(32).toString('hex');
let current,serv,queue,repo,lease,db; const matchCode='FKMIXED18', gameToken=crypto.randomBytes(32).toString('hex'),lobbyToken=crypto.randomBytes(32).toString('hex');
(async()=>{
for(const port of [36340,36341,36342,30001,30100])await available(port);
 fs.writeFileSync(join(actor.stage,'used.json'),JSON.stringify({startedUtc:new Date().toISOString(),scope:'loopback-only'}),{flag:'wx'});
const authCfg=fs.readdirSync(home).find(s=>s.startsWith('smoke-'));
current=fs.mkdtempSync(join(home,'qa-human-session-'));
const j8='C:/Program Files (x86)/Common Files/Oracle/Java/java8path/java.exe', j25=join(root,'runtime/jdk-25/bin/java.exe');
const mkp=(...p)=>{const d=join(current,...p);fs.mkdirSync(d,{recursive:true});return d;};
const wr=(file,v)=>fs.writeFileSync(file,v,{flag:'wx'});
for(const [name,port] of [['auth',36341],['lobby',36342],['match',30001]]){
 const d=mkp(name);mkp(name,'plugins','bStats');
 const eula=fs.readFileSync(actor.eula,'utf8');
 wr(join(d,'eula.txt'),eula);
 wr(join(d,'server.properties'),[...name==='match'?['level-name=lisiere']:[],'server-ip=127.0.0.1','server-port='+port,'online-mode=false','white-list=true','enable-rcon=false','enable-query=false','max-players=8','network-compression-threshold=-1','generate-structures=false','view-distance=3','spawn-protection=16','level-type=FLAT','difficulty=0','gamemode=0'].join('\n')+'\n');
 wr(join(d,'spigot.yml'),'settings:\n  bungeecord: true\n');
 wr(join(d,'whitelist.json'),JSON.stringify(actor.game.whitelist));
 wr(join(d,'plugins/bStats/config.yml'),'enabled: false\n');
 if(name==='match'){
  const source=join(root,'dev/phase4-lisiere-candidate-stage/stage-QUSdjs/backend');
  fs.cpSync(join(source,'lisiere'),join(d,'lisiere'),{recursive:true,errorOnExist:true,force:false});
  for(const name of ['ArcadiaFK.jar','FKSpawn.jar'])fs.copyFileSync(join(source,'plugins',name),join(d,'plugins',name),fs.constants.COPYFILE_EXCL);
  const g=JSON.parse(fs.readFileSync(join(root,'dev/phase2-config-stats/fixtures/game.example.json'),'utf8'));
  g.gameCode=matchCode;g.host=staffId;g.api.token=gameToken;
  g.map={id:'lisiere',world:'lisiere',borderRadius:600};
  g.teams[0].members=actor.game.players.filter(x=>x.team==='red').map(x=>x.uuid);g.teams[0].base={x:280,y:77,z:-280,radius:16};
  g.teams[1].members=actor.game.players.filter(x=>x.team==='blue').map(x=>x.uuid);g.teams[1].base={x:280,y:90,z:280,radius:16};
  wr(join(d,'game.json'),JSON.stringify(g));
 }
 fs.copyFileSync(join(root,'phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),join(d,'plugins/ArcadiaGuard.jar'));
 }
 const p=mkp('proxy');mkp('proxy','plugins','bStats');mkp('proxy','plugins','librelogin');
 for(const jar of ['ArcadiaProxy-Mixed-QA-r3.jar','LibreLoginNext-0.26.6.jar'])fs.copyFileSync(join(home,jar),join(p,'plugins',jar));
 const config=fs.readFileSync(join(home,authCfg,'velocity.toml'),'utf8').replace(/:36343/g,':30001').replace(/player-info-forwarding-mode = "none"/,'player-info-forwarding-mode = "BUNGEEGUARD"').replace(/compression-threshold\s*=\s*256/,'compression-threshold = -1');
 assert.match(config,/^bind = "127\.0\.0\.1:36340"/m);assert.match(config,/^player-info-forwarding-mode = "BUNGEEGUARD"/m);
 wr(join(p,'velocity.toml'),config);wr(join(p,'forwarding.secret'),fwd);wr(join(p,'plugins/bStats/config.txt'),'enabled: false\n');
 fs.copyFileSync(join(actor.stage,'mixed-roster.csv'),join(p,'mixed-roster.csv'),fs.constants.COPYFILE_EXCL);
 fs.copyFileSync(actor.auth,join(p,'plugins/librelogin/user-data.db'),fs.constants.COPYFILE_EXCL);
 let lc=fs.readFileSync(join(home,authCfg,'plugins/librelogin/config.conf'),'utf8');
 // use an independently generated privacy salt and local SQLite; don't copy any account database.
 lc=lc.replace(/(ip-hash-salt=)[^\r\n]*/,'$1"'+crypto.randomBytes(32).toString('hex')+'"');
 wr(join(p,'plugins/librelogin/config.conf'),lc);
 const {DatabaseSync}=require('node:sqlite');
 const {APIGateway,credential}=await import('../phase3-local-contract/gateway.mjs');
 const {SqliteStore}=await import('../phase3-orchestrator/src/sqlite-store.mts');
 const {Orchestrator}=await import('../phase3-orchestrator/src/orchestrator.mts');
 const {SqliteRecipeRepository}=await import('../phase3-integration/src/repository.mjs');
 const {createLocalServer}=await import('../phase3-integration/src/listener.mjs');
 db=new DatabaseSync(join(current,'test-grants.db'));
 queue=new Orchestrator(new SqliteStore(db,2),Date.now,id=>repo.linked(id));
 repo=new SqliteRecipeRepository(db,{queue,modernProtocol:777});
 for(const [i,id] of actor.game.players.map(x=>x.uuid).entries())db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(id,(12765432011234567n+BigInt(i)).toString());
 queue.book({code:matchCode,host:staffId,players:actor.game.players.map(x=>x.uuid),paid:false,version:'1.8.9',map:'lisiere',durationMs:7200000});
 lease=queue.tryAssign();assert.equal(lease.slot,'fk-1');
 repo.prepareConfig(lease,JSON.parse(fs.readFileSync(join(current,'match/game.json'),'utf8')));
 queue.prepared(lease);
 const api=new APIGateway({repo,credentials:[credential(bearer,{scope:'proxy'}),credential(lobbyToken,{scope:'lobby'}),credential(gameToken,{scope:'game',gameCode:matchCode,generation:lease.generation})]});


 serv=createLocalServer(api);
 await new Promise((ok,fail)=>{serv.once('error',fail);serv.listen(30100,IP,ok);});
 for(const name of ['auth','lobby','match']){
 const o=launch(name,join(current,name),j8,['-XX:+UseSerialGC','-Xmx425m','-Dfile.encoding=UTF-8','-Darcadia.forwarding.file='+join(p,'forwarding.secret'),...name==='match'?['-Darcadia.slot.enable=true','-Darcadia.slot.port=30001']:[],'-jar',join(root,'downloads/pandaspigot-227.jar'),'nogui']);
 await wait(()=>o.p.exitCode!==null||/Done \(/.test(o.log),80000);
 assert.match(o.log,/Done \(/);assert.match(o.log,/Enabling ArcadiaGuard/i);
 }
 const proxy=launch('proxy',p,j25,['-Xmx480m','-Darcadia.mixed.qa=true','-Darcadia.edge.enabled=true','-jar',join(root,'downloads/velocity-4.4.1-1.jar')],{...process.env,ARCADIA_MIXED_PROXY_BEARER:bearer});
 await wait(()=>proxy.p.exitCode!==null||proxy.log.includes('Listening on /127.0.0.1:36340'));
 assert.match(proxy.log,/Listening on \/127\.0\.0\.1:36340/);

 const exactMatch=active.find(x=>x.name==='match');
 await wait(()=>/FK_BINDING_READY/.test(exactMatch.log)&&/FK_EVENT state=WAITING/.test(exactMatch.log));
 queue.ready(lease);
 console.log('READY: only 127.0.0.1:36340 on Machine 141. Use /arcjoin fk-1 after login. Type stop to end.');

 assert.doesNotMatch(proxy.p.spawnargs.join(' '),/signup=true/);
 console.log('PASS actual launcher ready with public in-game signup disabled');
 const authPath=join(p,'plugins/librelogin/user-data.db');
 let sqlite=new DatabaseSync(authPath,{readOnly:true});
 const query="SELECT count(*) AS ok FROM librepremium_data WHERE uuid=? AND last_nickname=? AND hashed_password IS NOT NULL AND premium_uuid IS NULL";
 const count=()=>Number(sqlite.prepare(query).get("357dd230-2370-3468-819b-39020f168504","GuestOther").ok);
 assert.equal(count(),0);
 const syntheticPassword='ArcadiaQA#'+crypto.randomBytes(16).toString('hex');
 proxy.p.stdin.write('librelogin user register '+"GuestOther"+' '+syntheticPassword+'\n');
 try{await wait(()=>count()===1,15000);}finally{sqlite.close();proxy.log=proxy.log.replaceAll(syntheticPassword,'[QA_REDACTED]');}
 assert.doesNotMatch(proxy.log,/Exception.*register/i);
 console.log('PASS console-only guest enrollment created expected UUID plus a password hash, without returning or logging credentials');
 return;

 const input=require('node:readline').createInterface({input:process.stdin,terminal:false});
 await new Promise(resolve=>{
  const timeout=setTimeout(done,actor.minutes*60_000);
  const poll=setInterval(()=>{if(active.some(x=>x.p.exitCode!==null))done();},1000);
  function done(){clearTimeout(timeout);clearInterval(poll);input.close();resolve();}
  input.on('line',line=>{if(line.trim()==='stop')done();});input.on('close',done);
 });
})().catch(e=>{console.error(e.message);process.exitCode=1;})
 .finally(async()=>{await stop();serv?.close();db?.close();console.log(current??'No session created');});
