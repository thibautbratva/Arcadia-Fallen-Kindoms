'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events');
const IP='127.0.0.1',ports={paper:30002,velocity:35889},root='C:/MinecraftFK',join=path.join,dev=join(root,'dev'),home=__dirname;
const java=join(root,'runtime/jdk-25/bin/java.exe'),paperJar=join(root,'downloads/paper-26.3-277.jar'),velocityJar=join(root,'downloads/velocity-4.4.1-1.jar');
const seed=join(dev,'phase3-lobby-proxy/e2e26/work/fk-test-tUNwkd/paper'),snap=join(root,'phase1');
const candidate=join(home,'build-4F3K3F/ArcadiaFK-Modern-0.3.0-paper-candidate.1.jar');
const digest='aa6d8d054bfcebe2eeb1225dd6fbcf53cd718fc41b9c5683e2ae9769999313e6';
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const raw=f=>fs.readFileSync(f,'utf8');
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),token='FKPrivate'+crypto.randomBytes(6).toString('hex');
let requestedStop=false;for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>requestedStop=true);
function idle(){
 const found=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Get-Process | Where-Object Path -eq 'C:\\MinecraftFK\\runtime\\jdk-25\\bin\\java.exe' | Select-Object -ExpandProperty Id"],{encoding:'utf8',windowsHide:true}).trim();
 assert.equal(found,'','FK Java25 already running');
}
async function free(p){const s=net.createServer();s.listen({host:IP,port:p,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
const write=(file,data)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,data,{flag:'wx'});};
const copy=(from,to)=>{fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);};
const active=[],clients=[];
async function launch(name,dir,artifact,port,flags){
 const isProxy=name==='proxy',log=join(dir,'console.log'),fd=fs.openSync(log,'wx');
 const vm=spawn(java,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx'+(isProxy?384:768)+'m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true',...flags,'-jar',artifact,...(isProxy?[]:['nogui'])],
    {cwd:dir,env,stdio:['pipe',fd,fd],windowsHide:true});
 fs.closeSync(fd);
 const state={vm,name,log,error:null};active.push(state);vm.stdin.on('error',()=>{});vm.on('error',e=>state.error=e);
 await waiting(state,s=>s.includes('Done ('),120000);
 const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+vm.pid)&&/LISTENING/i.test(x));
 assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+port+'\\s'));
 return state;
}
async function waiting(p,test,timeout=14000){
 const deadline=Date.now()+timeout;
 while(Date.now()<deadline&&!requestedStop){
   if(p.error)throw p.error;
   const log=raw(p.log);if(test(log))return log;
   if(p.vm.exitCode!==null||p.vm.signalCode!==null)break;
   await sleep(100);
 }
 throw Error('Missing receipt from '+p.name+'; inspect private console log');
}
function msg(peer,text){return peer.wait(x=>x.id===124&&x.payload.includes(Buffer.from(text)),18000);}
function command(peer,name){peer.send(0x07,str(name));}
async function shutdown(){
 clients.forEach(x=>x.close());let clean=true;
 for(const {vm,name} of active.reverse()){
  if(vm.pid && vm.exitCode===null&&!vm.signalCode){
   vm.stdin.write(name==='proxy'?'shutdown\n':'stop\n');
   for(let i=0;i<120&&vm.exitCode===null&&!vm.signalCode;i++)await sleep(250);
   if(vm.exitCode===null&&!vm.signalCode){clean=false;vm.kill();await sleep(500);}
  }
  clean=clean&&vm.exitCode===0;
 }
 return clean;
}
async function run(){
 assert.deepEqual(process.argv.slice(2),['--private-match','--eula-reviewed']);
 assert.ok(os.freemem()>7*1024**3);idle();for(const n of Object.values(ports))await free(n);
 assert.equal(hash(candidate),digest);
 const run=fs.mkdtempSync(join(home,'match-')),paper=join(run,'paper'),proxy=join(run,'proxy');
 const host='FKPrivateHost',blue='FKPrivateBlue',ally='FKPrivateAlly',names=[host,blue,ally];
 const key=join(proxy,'forwarding.secret');write(key,crypto.randomBytes(32).toString('hex'));
 const vcfg=raw(join(snap,'servers/velocity/velocity.toml')).replace(/\r/g,'')
   .replace(':25565"',':'+ports.velocity+'"').replace('online-mode = true','online-mode = false')
   .replace('force-key-authentication = true','force-key-authentication = false')
   .replace(/^lobby = .*\n|^fk-2 = .*\n/gm,'').replace(':30001"',':'+ports.paper+'"')
   .replace('try = ["lobby"]','try = ["fk-1"]').replace('[advanced]','[advanced]\ncompression-threshold = -1');
 assert.match(vcfg,/^bind = "127\.0\.0\.1:35889"$/m);assert.match(vcfg,/^fk-1 = "127\.0\.0\.1:30002"$/m);
 assert.match(vcfg,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);assert.match(vcfg,/^online-mode = false$/m);
 write(join(proxy,'velocity.toml'),vcfg);write(join(proxy,'plugins/bStats/config.txt'),'enabled=false\n');
 write(join(paper,'server.properties'),['server-ip='+IP,'server-port='+ports.paper,'online-mode=false','white-list=true','enforce-whitelist=true','enable-query=false','enable-rcon=false','management-server-enabled=false','network-compression-threshold=-1','level-type=minecraft:flat','generate-structures=false','view-distance=4','simulation-distance=3','difficulty=peaceful','max-players=3','enforce-secure-profile=false',''].join('\n'));
 write(join(paper,'eula.txt'),'eula=true\n');write(join(paper,'spigot.yml'),'settings:\n  bungeecord: true\n');
 write(join(paper,'plugins/bStats/config.yml'),'enabled: false\n');
 write(join(paper,'whitelist.json'),JSON.stringify(names.map(name=>({name,uuid:uuidOf(name)}))));
 copy(join(snap,'servers/lobby/config/paper-global.yml'),join(paper,'config/paper-global.yml'));
 copy(join(snap,'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),join(paper,'plugins/ArcadiaGuard.jar'));
 const installed=join(paper,'plugins/ArcadiaFK.jar');copy(candidate,installed);assert.equal(hash(installed),digest);
 for(const d of ['cache','libraries','versions'])fs.cpSync(join(seed,d),join(paper,d),{recursive:true,errorOnExist:true,force:false});
 const g=JSON.parse(raw(join(dev,'phase2-config-stats/fixtures/game.example.json')));
 g.version='26.3';g.gameCode='FKPRIVATE42';g.host=uuidOf(host);g.teams[0].members=[g.host,uuidOf(ally)];g.teams[1].members=[uuidOf(blue)];
 Object.assign(g.rules,{daySeconds:3,maxSeconds:32,pvpDay:2,netherDay:3,assaultDay:4,endDay:6,captureSeconds:4});
 Object.assign(g.teams[1].base,{x:0,y:-60,z:0});g.api.token='SYNTHETIC_ISOLATED_NO_API_ACCESS';
 write(join(paper,'game.json'),JSON.stringify(g));
 let evidence, clean;
 try{
  const server=await launch('paper',paper,paperJar,ports.paper,['-Darcadia.forwarding.file='+key,'-Darcadia.slot.enable=true','-Darcadia.slot.port='+ports.paper]);
  const startLog=raw(server.log);assert.match(startLog,/FK_BINDING_READY/);assert.match(startLog,/26\.3.*277|277.*26\.3/);
  assert.doesNotMatch(startLog,/FK_NOT_READY/);
  const direct=new Peer(ports.paper,777);clients.push(direct);
  await assert.rejects(direct.login(ports.paper,host),/Login refused/);direct.close();
  const gate=await launch('proxy',proxy,velocityJar,ports.velocity,[]);
  const bots=[];
  for(const name of names){
   if(bots.length)await sleep(4200);
   const p=new Peer(ports.velocity,777);bots.push(p);clients.push(p);await p.login(ports.velocity,name);
   assert.equal(p.configPasses,1);
   await waiting(server,s=>s.includes(name)&&s.includes(name+'[/')&&s.includes('logged in with entity id'));
  }
  await sleep(700);
  command(bots[1],'fk start');await msg(bots[1],'commande refusee');
  command(bots[0],'fk start');await msg(bots[0],'commande acceptee');
  await waiting(server,s=>s.includes('FK_EVENT state=RUNNING'));
  server.vm.stdin.write('minecraft:tp '+blue+' 6.5 -60 0.5\nminecraft:tp '+host+' 0.5 -60 0.5\n');
  await waiting(server,s=>s.includes('FK_EVENT state=FINISHED')&&s.includes('reason=CAPTURE winner=red'),45000);
  for(const bot of bots)await msg(bot,'Fin CAPTURE / Vainqueur : red');
  await sleep(500);
  const rows=bots.map(p=>p.rows);
  for(const row of rows)for(const text of ['Reste 00:','Equipes','Assaut','Rouges WIN','Bleus OUT'])assert.ok(text in row,'missing '+text);
  const logs=raw(server.log);assert.doesNotMatch(logs,/FK_BINDING_FAULT|Could not pass event|generated an exception/);
  assert.match(logs,/FK_SPECTATOR mode=SPECTATOR allowFlight=true/);
  assert.equal(hash(installed),digest);
  evidence={scope:'exact unmodified Paper candidate, plain private Velocity BungeeGuard; 3 synthetic protocol clients, accelerated fixture and TP; no production orchestrator, exported stats or user authentication',
   jarSha256:digest,backend:IP+':'+ports.paper,proxy:IP+':'+ports.velocity,paperPid:server.vm.pid,proxyPid:gate.vm.pid,protocol:777,registeredRoster:names,
   directBackendDenied:true,nonHostDenied:true,hostAccepted:true,capture:'red',clientResultCount:3,scoreboardRows:rows,
   states:logs.split('\n').filter(l=>l.includes('FK_EVENT state='))};
 }finally{clean=await shutdown();}
 assert.equal(clean,true);for(const n of Object.values(ports))await free(n);
 evidence.gracefulExits=true;evidence.portsReleased=true;
 write(join(run,'receipt.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify({run,...evidence}));
}
const peerSrc=d=>d.slice(d.indexOf('function varint('),d.indexOf('function selfTest('))
   .replace(/function release\([^\n]*\n|function profile\([^\n]*\n/g,'');
const prior=join(dev,'phase2-platform/bots/modern4.cjs');
assert.equal(hash(prior),'6682eb2c8d224cec8fd582d246e5dc671bb455bee6ab821a5d35914e10078ce0');
const {Peer,uuidOf,str}=new Function('net','crypto','assert','IP','token','sleep','getStop',peerSrc(raw(prior)).replaceAll('!requestedStop','!getStop()')+'\nreturn {Peer,uuidOf,str};')(net,crypto,assert,IP,token,sleep,()=>requestedStop);
run().catch(e=>{process.exitCode=1;console.error(e.message);});
