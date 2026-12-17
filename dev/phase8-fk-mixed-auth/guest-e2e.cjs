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
let current,serv,bot;let grants=0,allow=false;
(async()=>{
for(const port of [36340,36341,36342,36343,36345])await available(port);
const fixture=join(root,'dev/phase2-platform/bots/work/1.8.9-AOANnD');
const authCfg=fs.readdirSync(home).find(s=>s.startsWith('smoke-'));
current=fs.mkdtempSync(join(home,'guest-e2e-'));
const j8='C:/Program Files (x86)/Common Files/Oracle/Java/java8path/java.exe', j25=join(root,'runtime/jdk-25/bin/java.exe');
const mkp=(...p)=>{const d=join(current,...p);fs.mkdirSync(d,{recursive:true});return d;};
const wr=(file,v)=>fs.writeFileSync(file,v,{flag:'wx'});
for(const [name,port] of [['auth',36341],['lobby',36342],['match',36343]]){
 const d=mkp(name);mkp(name,'plugins','bStats');
 const eula=fs.readFileSync(join(fixture,'panda/eula.txt'),'utf8');assert.equal(eula.trim(),'eula=true');
 wr(join(d,'eula.txt'),eula);
 wr(join(d,'server.properties'),['server-ip=127.0.0.1','server-port='+port,'online-mode=false','white-list=true','enable-rcon=false','enable-query=false','max-players=5','network-compression-threshold=-1','generate-structures=false','view-distance=3','spawn-protection=16','level-type=FLAT','difficulty=0','gamemode=0'].join('\n')+'\n');
 wr(join(d,'spigot.yml'),'settings:\n  bungeecord: true\n');
 wr(join(d,'whitelist.json'),JSON.stringify([{name:guest,uuid:uuidOf(guest)}]));
 wr(join(d,'plugins/bStats/config.yml'),'enabled: false\n');
 fs.copyFileSync(join(root,'phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),join(d,'plugins/ArcadiaGuard.jar'));
 }
 const p=mkp('proxy');mkp('proxy','plugins','bStats');mkp('proxy','plugins','librelogin');
 for(const jar of ['ArcadiaProxy-Mixed-QA-r2.jar','LibreLoginNext-0.26.6.jar'])fs.copyFileSync(join(home,jar),join(p,'plugins',jar));
 const config=fs.readFileSync(join(home,authCfg,'velocity.toml'),'utf8').replace(/player-info-forwarding-mode = "none"/,'player-info-forwarding-mode = "BUNGEEGUARD"').replace(/compression-threshold\s*=\s*256/,'compression-threshold = -1');
 assert.match(config,/^bind = "127\.0\.0\.1:36340"/m);assert.match(config,/^player-info-forwarding-mode = "BUNGEEGUARD"/m);
 wr(join(p,'velocity.toml'),config);wr(join(p,'forwarding.secret'),fwd);wr(join(p,'plugins/bStats/config.txt'),'enabled: false\n');
 wr(join(p,'mixed-roster.csv'),staff+',official,'+crypto.randomUUID()+'\n'+guest+',guest,'+uuidOf(guest)+'\nGuestOther,guest,'+crypto.randomUUID()+'\n');
 let lc=fs.readFileSync(join(home,authCfg,'plugins/librelogin/config.conf'),'utf8');
 // use an independently generated privacy salt and local SQLite; don't copy any account database.
 lc=lc.replace(/(ip-hash-salt=)[^\r\n]*/,'$1"'+crypto.randomBytes(32).toString('hex')+'"');
 wr(join(p,'plugins/librelogin/config.conf'),lc);
 const httpExpected='/v1/proxy/slots/fk-1/players/'+uuidOf(guest);
 serv=http.createServer((req,res)=>{
 if(req.headers.authorization!=='Bearer '+bearer){res.writeHead(401).end();return;}
 res.setHeader('content-type','application/json');
 if(req.url===httpExpected){grants++;res.end(JSON.stringify({schema:1,uuid:uuidOf(guest),slot:'fk-1',allowed:allow,version:allow?'1.8.9':null,protocol:allow?47:null}));}
 else if(req.url==='/v1/proxy/status')res.end(JSON.stringify({schema:1,freeSlots:1,queueSize:0}));else res.writeHead(404).end();
 });
 await new Promise((ok,fail)=>{serv.once('error',fail);serv.listen(36345,IP,ok);});
 for(const name of ['auth','lobby','match']){
 const o=launch(name,join(current,name),j8,['-XX:+UseSerialGC','-Xmx425m','-Dfile.encoding=UTF-8','-Darcadia.forwarding.file='+join(p,'forwarding.secret'),'-jar',join(root,'downloads/pandaspigot-227.jar'),'nogui']);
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
 allow=true;chat('/arcjoin fk-1');await wait(()=>grants>=2&&proxy.log.includes(guest+' -> fk-1 has connected'));
 console.log('PASS registered guest with fresh 1.8.9 grant transferred to real isolated Panda backend');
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
 })().catch(e=>{console.error(e.stack);if(bot)console.log(bot.items.filter(x=>x.id===2).map(x=>x.payload.toString()).join("|").replaceAll(password,"[TEST_PASSWORD_REMOVED]"));process.exitCode=1;}).finally(async()=>{bot?.close();serv?.close();await stop();console.log(current);});
function vi(n){let a=[];do{let b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return Buffer.from(a);}




