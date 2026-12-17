'use strict';
const fs=require('fs'),path=require('path'),net=require('net'),http=require('http'),assert=require('assert/strict'),crypto=require('crypto'),{spawn}=require('child_process');
const root='C:/MinecraftFK', home=__dirname, join=path.join, IP='127.0.0.1';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));const active=[];const token='UnusedCanary';let requestedStop=false;
const reference=String(fs.readFileSync(join(root,'dev/phase3-lobby-proxy/e2e/run.cjs')));
const packetCode=reference.slice(reference.indexOf('function varint'),reference.indexOf('function selfTest'));
const Peer=eval(packetCode+'\nPeer');
function output(s){console.log(s);}
async function wait(f,t=30000){const e=Date.now()+t;while(Date.now()<e){if(f())return;await sleep(100)}throw Error("wait timed out");}
async function available(port){await new Promise((ok,fail)=>{const s=net.createServer();s.once('error',fail);s.listen(port,IP,()=>s.close(ok));});}
function launch(name,dir,bin,args,env=process.env){const p=spawn(bin,args,{cwd:dir,env,windowsHide:true,stdio:['pipe','pipe','pipe']});const o={p,name,log:''};active.push(o);p.stdin.on('error',()=>{});for(const s of [p.stdout,p.stderr])s.on('data',d=>{o.log+=d;});return o;}
async function stop(){for(const o of active.reverse()){if(o.p.exitCode===null){o.p.stdin.write(o.name==='proxy'?'shutdown\n':'stop\n');try{await wait(()=>o.p.exitCode!==null,18000);}catch{if(o.p.exitCode===null)o.p.kill();}}fs.writeFileSync(join(o.p.spawnargs[0]&&current,o.name+'.log'),o.log.replaceAll(password,'[TEST_PASSWORD_REMOVED]'));console.log(o.name+' stopped '+o.p.exitCode);}}
const guest='ArcGuest8Qa47';const staff='Staff1';const uuidOf=(name)=>{const b=crypto.createHash('md5').update('OfflinePlayer:'+name).digest();b[6]=(b[6]&15)|48;b[8]=(b[8]&63)|128;return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');};
const bearer=crypto.randomBytes(32).toString('hex'),password='Fk'+crypto.randomBytes(12).toString('hex')+'#1',fwd=crypto.randomBytes(32).toString('hex');
let current,serv,bot;let grants=0,queue,repo,lease,db; const matchCode='FKMIXED18', staffId=crypto.randomUUID(),gameToken=crypto.randomBytes(32).toString('hex'),lobbyToken=crypto.randomBytes(32).toString('hex'),other=uuidOf('GuestOther');
(async()=>{
for(const port of [36340,36341,36342,30001,30100])await available(port);
const fixture=join(root,'dev/phase2-platform/bots/work/1.8.9-AOANnD');
const authCfg=fs.readdirSync(home).find(s=>s.startsWith('smoke-'));
current=fs.mkdtempSync(join(home,'lisiere-e2e-'));
const j8='C:/Program Files (x86)/Common Files/Oracle/Java/java8path/java.exe', j25=join(root,'runtime/jdk-25/bin/java.exe');
const mkp=(...p)=>{const d=join(current,...p);fs.mkdirSync(d,{recursive:true});return d;};
const wr=(file,v)=>fs.writeFileSync(file,v,{flag:'wx'});
for(const [name,port] of [['auth',36341],['lobby',36342],['match',30001]]){
 const d=mkp(name);mkp(name,'plugins','bStats');
 const eula=fs.readFileSync(join(fixture,'panda/eula.txt'),'utf8');assert.equal(eula.trim(),'eula=true');
 wr(join(d,'eula.txt'),eula);
 wr(join(d,'server.properties'),[...name==='match'?['level-name=lisiere']:[],'server-ip=127.0.0.1','server-port='+port,'online-mode=false','white-list=true','enable-rcon=false','enable-query=false','max-players=5','network-compression-threshold=-1','generate-structures=false','view-distance=3','spawn-protection=16','level-type=FLAT','difficulty=0','gamemode=0'].join('\n')+'\n');
 wr(join(d,'spigot.yml'),'settings:\n  bungeecord: true\n');
 wr(join(d,'whitelist.json'),JSON.stringify([{name:guest,uuid:uuidOf(guest)}]));
 wr(join(d,'plugins/bStats/config.yml'),'enabled: false\n');
 if(name==='match'){
  const source=join(root,'dev/phase4-lisiere-candidate-stage/stage-QUSdjs/backend');
  fs.cpSync(join(source,'lisiere'),join(d,'lisiere'),{recursive:true,errorOnExist:true,force:false});
  for(const name of ['ArcadiaFK.jar','FKSpawn.jar'])fs.copyFileSync(join(source,'plugins',name),join(d,'plugins',name),fs.constants.COPYFILE_EXCL);
  const g=JSON.parse(fs.readFileSync(join(root,'dev/phase2-config-stats/fixtures/game.example.json'),'utf8'));
  g.gameCode=matchCode;g.host=staffId;g.api.token=gameToken;
  g.map={id:'lisiere',world:'lisiere',borderRadius:600};
  g.teams[0].members=[staffId,uuidOf(guest)];g.teams[0].base={x:280,y:77,z:-280,radius:16};
  g.teams[1].members=[other];g.teams[1].base={x:280,y:90,z:280,radius:16};
  wr(join(d,'game.json'),JSON.stringify(g));
 }
 fs.copyFileSync(join(root,'phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),join(d,'plugins/ArcadiaGuard.jar'));
 }
 const p=mkp('proxy');mkp('proxy','plugins','bStats');mkp('proxy','plugins','librelogin');
 for(const jar of ['ArcadiaProxy-Mixed-QA-r3.jar','LibreLoginNext-0.26.6.jar'])fs.copyFileSync(join(home,jar),join(p,'plugins',jar));
 const config=fs.readFileSync(join(home,authCfg,'velocity.toml'),'utf8').replace(/:36343/g,':30001').replace(/player-info-forwarding-mode = "none"/,'player-info-forwarding-mode = "BUNGEEGUARD"').replace(/compression-threshold\s*=\s*256/,'compression-threshold = -1');
 assert.match(config,/^bind = "127\.0\.0\.1:36340"/m);assert.match(config,/^player-info-forwarding-mode = "BUNGEEGUARD"/m);
 wr(join(p,'velocity.toml'),config);wr(join(p,'forwarding.secret'),fwd);wr(join(p,'plugins/bStats/config.txt'),'enabled: false\n');
 wr(join(p,'mixed-roster.csv'),staff+',official,'+staffId+'\n'+guest+',guest,'+uuidOf(guest)+'\nGuestOther,guest,'+other+'\n');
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
 for(const [i,id] of [staffId,uuidOf(guest),other].entries())db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(id,(12765432011234567n+BigInt(i)).toString());
 queue.book({code:matchCode,host:staffId,players:[staffId,uuidOf(guest),other],paid:false,version:'1.8.9',map:'lisiere',durationMs:7200000});
 lease=queue.tryAssign();assert.equal(lease.slot,'fk-1');
 repo.prepareConfig(lease,JSON.parse(fs.readFileSync(join(current,'match/game.json'),'utf8')));
 queue.prepared(lease);
 const api=new APIGateway({repo,credentials:[credential(bearer,{scope:'proxy'}),credential(lobbyToken,{scope:'lobby'}),credential(gameToken,{scope:'game',gameCode:matchCode,generation:lease.generation})]});
 const handle=api.handle.bind(api);
 api.handle=req=>{if(req.path==='/v1/proxy/slots/fk-1/players/'+uuidOf(guest))grants++;return handle(req);};
 serv=createLocalServer(api);
 await new Promise((ok,fail)=>{serv.once('error',fail);serv.listen(30100,IP,ok);});
 for(const name of ['auth','lobby','match']){
 const o=launch(name,join(current,name),j8,['-XX:+UseSerialGC','-Xmx425m','-Dfile.encoding=UTF-8','-Darcadia.forwarding.file='+join(p,'forwarding.secret'),...name==='match'?['-Darcadia.slot.enable=true','-Darcadia.slot.port=30001']:[],'-jar',join(root,'downloads/pandaspigot-227.jar'),'nogui']);
 await wait(()=>o.p.exitCode!==null||/Done \(/.test(o.log),80000);
 assert.match(o.log,/Done \(/);assert.match(o.log,/Enabling ArcadiaGuard/i);
 }
 const proxy=launch('proxy',p,j25,['-Xmx480m','-Darcadia.mixed.qa=true','-Darcadia.mixed.qa.signup=true','-Darcadia.edge.enabled=true','-jar',join(root,'downloads/velocity-4.4.1-1.jar')],{...process.env,ARCADIA_MIXED_PROXY_BEARER:bearer});
 await wait(()=>proxy.p.exitCode!==null||proxy.log.includes('Listening on /127.0.0.1:36340'));
 assert.match(proxy.log,/Listening on \/127\.0\.0\.1:36340/);
 bot=new Peer(36340,47);
 await bot.login(36340,guest);
 await wait(()=>proxy.log.includes(guest+' -> auth has connected'));
 const chat=s=>bot.send(1,Buffer.concat([vi(s.length),Buffer.from(s)]));
 chat('/arcjoin fk-1');await sleep(700);
 assert.equal(grants,0);assert.ok(!proxy.log.includes(guest+' -> fk-1 has connected'));
 console.log('PASS unauthenticated guest sees auth backend, no FK grant requested');
 chat('/register '+password+' '+password);
 await wait(()=>proxy.log.includes(guest+' -> lobby has connected'),12000);
 console.log('PASS registered 1.8.9 guest reached shared lobby with same UUID');
 await sleep(1300);chat('/arcjoin fk-1');await wait(()=>grants>=1);await sleep(400);
 assert.ok(!proxy.log.includes(guest+' -> fk-1 has connected'));
 console.log('PASS authenticated guest with no match grant cannot transfer');
 const exactMatch=active.find(x=>x.name==='match');assert.match(exactMatch.log,/FK_BINDING_READY/);assert.match(exactMatch.log,/FK_EVENT state=WAITING/);queue.ready(lease);chat('/arcjoin fk-1');await wait(()=>grants>=2&&proxy.log.includes(guest+' -> fk-1 has connected'));
 await wait(()=>active.find(x=>x.name==='match').log.includes('UUID of player '+guest+' is '+uuidOf(guest)));await sleep(1300);chat('/fk start');await bot.wait(x=>x.id===2&&x.payload.includes(Buffer.from('commande refusee')),9000);console.log('PASS guest reached exact Lisiere with fresh real gateway grant and cannot start the match');
 bot.close();await sleep(4500);
 const mark=proxy.log.length;
 bot=new Peer(36340,47);
 await bot.login(36340,guest);
 await wait(()=>proxy.log.slice(mark).includes(guest+' -> auth has connected'));
 chat('/arcjoin fk-1');await sleep(800);
 assert.equal(grants,2);assert.ok(!proxy.log.slice(mark).includes(guest+' -> fk-1 has connected'));
 chat('/login '+password);
 await wait(()=>proxy.log.slice(mark).includes(guest+' -> lobby has connected'),12000);
 await sleep(1300);
 chat('/arcjoin fk-1');await wait(()=>grants===3&&proxy.log.slice(mark).includes(guest+' -> fk-1 has connected'));
 console.log('PASS reconnect requires password again; same stable UUID gets a fresh grant');
 })().catch(e=>{console.error(e.stack);if(bot)console.log(bot.items.filter(x=>x.id===2).map(x=>x.payload.toString()).join("|").replaceAll(password,"[TEST_PASSWORD_REMOVED]"));process.exitCode=1;}).finally(async()=>{bot?.close();await stop();serv?.close();db?.close();console.log(current);});
function vi(n){let a=[];do{let b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return Buffer.from(a);}








