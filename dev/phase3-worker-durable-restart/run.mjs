import fs from 'node:fs/promises';
import {RestoreClaims} from '../phase3-restore-claims/claims.mjs';
import {makeFixtureAdapter} from './adapter.mjs';
import {RecipeWorker} from '../phase3-integration/src/worker.mjs';
import {DatabaseSync} from 'node:sqlite';
import {SqliteStore} from '../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../phase3-orchestrator/src/orchestrator.mts';
import * as crypto from 'node:crypto';
import {makeManifest,restore} from '../phase3-world-checkpoint/checkpoint.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import path from 'node:path'; import net from 'node:net'; import os from 'node:os';
import {createHash,randomBytes} from 'node:crypto'; import assert from 'node:assert/strict';
const join=path.join,root='C:/MinecraftFK',jdk=join(root,'runtime/jdk-25/bin'),dev=join(root,'dev');
const jar=join(root,'downloads/paper-26.3-277.jar');
const baseline=join(dev,'phase2-product-build/build-7wq6d1/ArcadiaFK-Modern-offline-QA.jar');
const porcelain=join(dev,'phase3-lobby-proxy/e2e26/work/fk-test-tUNwkd/paper');
const bind='127.0.0.1',port=35883,proxyPort=35884,home=import.meta.dirname;
const IP=bind,name='FKRestoreQ7',token='FK_Combined_World_37',inventoryToken='FK_Combined_Inventory_29',sleep=ms=>new Promise(r=>setTimeout(r,ms));
function varint(n){const a=[];do{const b=n&127;n>>>=7;a.push(n?b|128:b)}while(n);return Buffer.from(a);}
function decode(buf,start=0){let n=0;for(let i=0;i<5;i++){if(start>=buf.length)return null;const v=buf[start++];n|=(v&127)<<(7*i);if(!(v&128))return [n,start];}throw Error('VarInt overflow');}
function str(s){const b=Buffer.from(s,'utf8');return Buffer.concat([varint(b.length),b]);}
function readString(buf){const d=decode(buf);if(!d||d[0]<0||d[0]>32767||d[0]+d[1]>buf.length)throw Error('Invalid protocol string');return buf.subarray(d[1],d[0]+d[1]).toString('utf8');}
function packet(id,payload=Buffer.alloc(0)){const b=Buffer.concat([varint(id),payload]);return Buffer.concat([varint(b.length),b]);}
function handshake(port,protocol,state){return packet(0,Buffer.concat([varint(protocol),str(IP),Buffer.from([port>>8,port&255]),varint(state)]));}
function uuidOf(name){const b=crypto.createHash('md5').update('OfflinePlayer:'+name).digest();b[6]=(b[6]&15)|48;b[8]=(b[8]&63)|128;return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');}

class Peer {
  constructor(port,protocol){
    this.markerPackets=[];this.protocol=protocol;this.buffer=Buffer.alloc(0);this.items=[];this.error=null;this.play=false;this.modernStage='login';this.configPasses=0;this.socket=net.createConnection({host:IP,port});
    this.socket.on('data',data=>{try{this.feed(data)}catch(e){this.error=e;this.socket.destroy()}});
    this.socket.on('error',e=>{this.error=e});this.socket.on('close',()=>{this.error??=Error('Connection closed')});
  }
  async open(port,state){await new Promise((ok,fail)=>{this.socket.once('connect',ok);this.socket.once('error',fail)});this.socket.write(handshake(port,this.protocol,state));}
  feed(data){
    this.buffer=Buffer.concat([this.buffer,data]); if(this.buffer.length>4_194_304)throw Error('oversize frame');
    while(this.buffer.length){
      const size=decode(this.buffer);if(!size)return;
      const [n,h]=size;if(n<=0||n>4_194_304)throw Error('invalid frame size');
      if(this.buffer.length<h+n)return;
      const frame=this.buffer.subarray(h,h+n);this.buffer=this.buffer.subarray(h+n);
      const [id,body]=decode(frame), payload=frame.subarray(body);
      if(payload.includes(Buffer.from(inventoryToken)))this.markerPackets.push(id);
      if(this.protocol===777&&this.modernStage==='config'){
        if(id===0x0f)this.send(0x07,Buffer.from([0])); // no preinstalled datapacks
        if(id===0x04||id===0x05)this.send(id,payload);
        if(id===0x03){this.send(0x03);this.configPasses++;this.modernStage='play';}
        if(id===0x02)throw Error('Modern config disconnected: '+payload.toString('utf8'));
        continue;
      }
      if(this.protocol===777&&this.modernStage==='play'){
        if(id===0x2d){this.send(0x1c,payload);continue;}
        if(id===0x78){this.send(0x10);this.modernStage='config';continue;}
        if(id===0x20)throw Error('Modern play disconnected: '+payload.toString('utf8'));
        if([0x32,0x54,0x7c,0x3c,0x12].includes(id)||payload.includes(Buffer.from('ArcadiaFK')))this.items.push({id,payload});
        continue;
      }
      if(!this.play||[0,1,2,7,8,64].includes(id)){
        if(this.play&&id===0){this.socket.write(packet(0,payload));continue;}
        this.items.push({id,payload});if(this.items.length>300)throw Error('too many receipt packets');
        if(!this.play&&id===2)this.play=true;
      }
    }
  }
  async wait(f,timeout=14000){
    const until=Date.now()+timeout;
    while(Date.now()<until){
      const i=this.items.findIndex(f);if(i>=0)return this.items.splice(i,1)[0];
      if(this.error)throw this.error;
      await sleep(60);
    }
    throw Error('Timed out waiting for protocol '+this.protocol+' packet');
  }
  send(id,data){this.socket.write(packet(id,data));}
  async login(port,name){
    await this.open(port,2);this.send(0,this.protocol===777?Buffer.concat([str(name),Buffer.from(uuidOf(name).replace(/-/g,''),'hex')]):str(name));
    const a=await this.wait(x=>[0,1,2,3].includes(x.id));
    if(a.id===0)throw Error('Login refused: '+readString(a.payload));
    if(a.id===1)throw Error('Unexpected online session request. No tokens will be used.');
    if(a.id===3)throw Error('Unexpected compression in disposable proxy');
    if(this.protocol===777){
      assert.equal(a.payload.subarray(0,16).toString('hex'),uuidOf(name).replace(/-/g,''));
      assert.equal(readString(a.payload.subarray(16)),name);
      this.modernStage='config';
      this.send(0x03);
      this.send(0x00,Buffer.concat([str('en_us'),Buffer.from([4,0,1,127,1,0,1,0])]));
      await this.wait(x=>x.id===0x32,20000);
      console.log('BOT login success + configuration + play join packet, protocol',this.protocol);
      return;
    }
    const [n,h]=decode(a.payload);assert.ok(n===32||n===36);
    assert.equal(a.payload.subarray(h,h+n).toString('utf8').replace(/-/g,''),uuidOf(name).replace(/-/g,''));
    assert.equal(readString(a.payload.subarray(h+n)),name);
    await this.wait(x=>x.id===1);
    console.log('BOT login success + play join packet, protocol',this.protocol);
  }
  close(){this.socket.destroy()}
}



if(process.argv[2]==='--self-test'){assert.equal(decode(varint(777))[0],777);assert.equal(uuidOf(name),'a7d4f78c-27c6-3a05-9f71-96f6710d2461');console.log('PASS harness client/identity self-test, no JVM or sockets');process.exit(0);}
if(process.argv[2]==='--deny-replay'){
 const db=new RestoreClaims(process.argv[3]), req=JSON.parse(process.argv[4]);
 try{assert.equal(db.state(req.target),process.argv[5]);assert.equal(db.reserve({...req,target:req.target+1,slot:'fk-2'}),null);console.log('PASS fresh Node process refused '+process.argv[5]+' claim replay');}finally{db.close();}
 process.exit(0);
}
assert.deepEqual(process.argv.slice(2),['--isolated','--eula-reviewed']);
const sha=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex');
assert.equal(await sha(jar),'7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425');
assert.equal(await sha(baseline),'9833edb81fe8d7cc0d414c2b04bddd5a2e3d1d56a38ecd966e9b18eb408e7193');
assert.ok(os.freemem()>7*1024**3,'less than 7 GiB free');
const jdkActive=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Get-Process java -ErrorAction SilentlyContinue | Where-Object Path -eq 'C:\\MinecraftFK\\runtime\\jdk-25\\bin\\java.exe' | Select-Object -ExpandProperty Id; exit 0"],{encoding:'utf8',windowsHide:true}).trim();
assert.equal(jdkActive,'','FK Java 25 already running');
async function free(p=port){const s=net.createServer();s.listen({host:bind,port:p,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
await free();await free(proxyPort);
await fs.mkdir(join(home,'build'),{recursive:true});
const run=await fs.mkdtemp(join(home,'build','recipe-')),classes=join(run,'classes'),patched=join(run,'ArcadiaFK-Checkpoint-QA.jar');
const slotSource=await fs.readFile(join(dev,'phase2-platform/shared/src/main/java/shop/arcadialife/fk/platform/SlotPlugin.java'),'utf8');
const anchor='game=Objects.requireNonNull(factory.open(config,legacy));';
assert.equal(slotSource.split(anchor).length,2);
await fs.writeFile(join(run,'SlotPlugin.java'),slotSource.replace(anchor,'game=Objects.requireNonNull("first".equals(System.getProperty("arcadia.checkpoint.fixture")) ? PauseBridge.open(this,factory,config) : NativeCheckpoint.open(this,factory,config));').replace('if(bridge==null || !(sender instanceof Player)','if("fkqa-pause".equalsIgnoreCase(command.getName())) return PauseBridge.command(sender,args);\n        if(bridge==null || !(sender instanceof Player)'),{flag:'wx'});
const mut=await fs.readdir(join(porcelain,'libraries'),{recursive:true});const libs=mut.filter(x=>x.endsWith('.jar')).map(x=>join(porcelain,'libraries',x));
const pause=join(dev,'phase2-pause-store/src/main/java/shop/arcadialife/fk/core/pause/PauseStore.java');
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
const opts={cwd:run,env,windowsHide:true,stdio:'inherit'};
execFileSync(join(jdk,'javac.exe'),['-J-Xmx256m','-J-XX:ActiveProcessorCount=2','--release','25','-encoding','UTF-8','-proc:none','-cp',[baseline,...libs].join(';'),'-d',classes,join(run,'SlotPlugin.java'),join(home,'NativeCheckpoint.java'),join(home,'SealCheckpoint.java'),join(home,'PauseBridge.java'),join(home,'RestoreMarker.java'),pause],opts);
await fs.copyFile(baseline,patched);
const yml=await fs.readFile(join(dev,'phase2-platform/platform-modern/src/main/resources/plugin.yml'),'utf8');
await fs.writeFile(join(classes,'plugin.yml'),yml+'\n  fkqa-pause:\n    description: Private console / inherited stdin recipe only\n');
execFileSync(join(jdk,'jar.exe'),['--update','--date=2026-01-01T00:00:00Z','--file',patched,'-C',classes,'.'],opts);
const cfg=JSON.parse(await fs.readFile(join(dev,'phase2-config-stats/fixtures/game.example.json'),'utf8'));cfg.paid=true;cfg.version='26.3';cfg.teams[0].members[0]=cfg.host=uuidOf(name);
assert.equal(cfg.api.url,'http://127.0.0.1:30100');cfg.api.token='SYNTHETIC_OFFLINE_CHECKPOINT_NO_HTTP_TOKEN';
const data=join(root,'phase1');const a=join(run,'first'),b=join(run,'second'),proxy=join(run,'proxy'),archive=join(run,'archive');
await fs.mkdir(join(proxy,'plugins/bStats'),{recursive:true});
const forwarding=randomBytes(42).toString('hex');
await fs.writeFile(join(proxy,'forwarding.secret'),forwarding);
await fs.writeFile(join(proxy,'plugins/bStats/config.txt'),'enabled=false\n');
let velocity=(await fs.readFile(join(data,'servers/velocity/velocity.toml'),'utf8')).replace(/\r/g,'').replace(':25565"',':'+proxyPort+'"').replace('online-mode = true','online-mode = false').replace('force-key-authentication = true','force-key-authentication = false').replace(/^lobby = .*\n|^fk-2 = .*\n/gm,'').replace(':30001"',':'+port+'"').replace('try = ["lobby"]','try = ["fk-1"]').replace('[advanced]','[advanced]\ncompression-threshold = -1');
assert.match(velocity,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);assert.match(velocity,/^bind = "127\.0\.0\.1:35884"$/m);
await fs.writeFile(join(proxy,'velocity.toml'),velocity);
const proxyJar=join(root,'downloads/velocity-4.4.1-1.jar');
for(const dir of [a,b]){
 await fs.mkdir(dir);await fs.mkdir(join(dir,'plugins/bStats'),{recursive:true});await fs.mkdir(join(dir,'config'));
 if(dir===a)await fs.mkdir(join(dir,'checkpoint'));
 for(const d of ['cache','libraries','versions']) await fs.cp(join(porcelain,d),join(dir,d),{recursive:true,errorOnExist:true,force:false});
 await fs.writeFile(join(dir,'game.json'),JSON.stringify(cfg));
 await fs.writeFile(join(dir,'eula.txt'),'eula=true\n');
 await fs.writeFile(join(dir,'whitelist.json'),JSON.stringify([{name,uuid:uuidOf(name)}]));
 await fs.writeFile(join(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
 await fs.writeFile(join(dir,'plugins/bStats/config.yml'),'enabled: false\n');
 await fs.writeFile(join(dir,'forwarding.fixture'),forwarding);
 await fs.copyFile(join(data,'servers/lobby/config/paper-global.yml'),join(dir,'config/paper-global.yml'));
 await fs.copyFile(join(data,'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),join(dir,'plugins/ArcadiaGuard.jar'));
 await fs.copyFile(patched,join(dir,'plugins/ArcadiaFK.jar'));
 await fs.writeFile(join(dir,'server.properties'),['server-ip='+bind,'server-port='+port,'online-mode=false','white-list=true','enforce-whitelist=true','enable-query=false','enable-rcon=false','enable-jmx-monitoring=false','management-server-enabled=false','level-name=world','level-type=minecraft:flat','generate-structures=false','view-distance=3','simulation-distance=3','spawn-protection=16','max-players=1','network-compression-threshold=-1','enforce-secure-profile=false',''].join('\n'));
}
const sourceNonce=randomBytes(16).toString('hex'),targetNonce=randomBytes(16).toString('hex'),request=crypto.randomUUID();
async function withServer(dir,mode,regex,action,markerSha,lease){
 await free();
 const child=spawn(join(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx768m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-Darcadia.forwarding.file='+join(dir,'forwarding.fixture'),'-Darcadia.checkpoint.fixture='+mode,'-Darcadia.qa.pauseBridge=true','-Darcadia.generationNonce='+(mode==='first'?sourceNonce:targetNonce),'-Darcadia.fixture.generation='+lease.generation,'-Darcadia.restore.markerSha256='+(markerSha??''),'-Darcadia.restore.targetGeneration='+lease.generation,'-Darcadia.restore.consumedGeneration=0','-jar',jar,'--universe','worlds','nogui'],{cwd:dir,env,windowsHide:true,stdio:'pipe'});
 const end=once(child,'exit');let log='', exited=false, line;
 child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);child.once('exit',()=>exited=true);
 try{
  const until=Date.now()+120000;while(Date.now()<until&&!exited&&!/Done \([^)]+\)!/.test(log))await new Promise(r=>setTimeout(r,150));
  assert.match(log,/Done \([^)]+\)!/);assert.match(log,/26\.3.*277|277.*26\.3/);
  const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+child.pid)&&/LISTENING/i.test(x));
  assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+port+'\\s'));
  assert.doesNotMatch(log,/FK_NOT_READY/);assert.match(log,/FK_BINDING_READY/);assert.match(log,regex);
  line=log.match(regex)[0];
  const wait=async(re,from=0,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end&&!exited){const m=log.slice(from).match(re);if(m)return m[0];await sleep(100);}throw Error('Not observed '+re+' '+log.slice(-1800));};
  const cmd=async(text,re)=>{const offset=log.length;child.stdin.write(text+'\n');return wait(re,offset);};
  await action(cmd,wait,child.pid,()=>log);
 }finally{
  const wasExited=exited,offset=log.length;
  if(!exited)child.stdin.write('stop\n');
  let forced=false;
  const timeout=setTimeout(()=>{if(!exited){forced=true;child.kill();}},30000);
  try{const [code,signal]=await end;assert.equal(code,0,'not a graceful exit');assert.equal(signal,null);assert.equal(forced,false);assert.equal(wasExited,false);assert.match(log.slice(offset),/Stopping server/);assert.match(log.slice(offset),/Saving players/);assert.match(log.slice(offset),/All RegionFile I\/O tasks to complete/);}finally{clearTimeout(timeout);await fs.writeFile(join(dir,'recipe-console.log'),log);}
 }
 await free();return {pid:child.pid,line};
}

let p,proxyExited=false,proxyLog='',proxyEnd;
async function withPlayer(wait,fn){
 const player=new Peer(proxyPort,777);
 try{await player.login(proxyPort,name);assert.equal(player.configPasses,1);await wait(new RegExp(name+'\\[.*logged in with entity id'));return await fn(player);}
 finally{player.close();await wait(new RegExp(name+' left the game'));}
}
async function invRead(cmd){const v=await cmd('data get entity '+name+' Inventory',new RegExp('has the following entity data:[^\\r\\n]*'+inventoryToken+'[^\\r\\n]*'));assert.match(v,/Slot: 0b.*count: 29/);return v;}
async function packets(player,restored=false){for(let i=0;i<100&&!player.markerPackets.length;i++)await sleep(50);assert.ok(restored?player.markerPackets.includes(0x12):player.markerPackets.length>0,'missing real inventory packet '+player.markerPackets);return player.markerPackets;}

let adapted, pauseAck, frozenElapsed, sourceInventory, restoredInventory, markerPackets, chest;
let sourceIdentity, stopEvidence, restoredLog, claim, db, dbPath, reservedReplay, acceptedReplay, manifestSha, pendingSha;
const stateDbPath=join(run,'orchestrator.sqlite'),slot='fk-1';
let q, stateDb, restartProof, afterProof;
function attachState(){stateDb=new DatabaseSync(stateDbPath); q=new Orchestrator(new SqliteStore(stateDb),Date.now,()=>true);}
attachState();
const game={version:'26.3',map:{id:cfg.map.id,world:'world'}};
const active=new Map(), transitions=[];
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const worldPath=plan=>join(plan.destination,'worlds');
const replay=(req,state)=>execFileSync(process.execPath,[join(home,'run.mjs'),'--deny-replay',dbPath,JSON.stringify(req),state],{encoding:'utf8',windowsHide:true}).trim();
const base={
 async prepare(w){
  assert.equal(w.lease.code,cfg.gameCode);
  assert.ok([1,2].includes(w.lease.generation));
  const plan={lease:w.lease,destination:w.checkpoint?b:a,nonce:w.checkpoint?targetNonce:sourceNonce,game};
  if(w.checkpoint){
   assert.equal(w.checkpoint,request);
   const archive=await adapted.inspectCheckpoint(request);
   const req={game:cfg.gameCode,checkpoint:request,source:archive.generation,sealed:archive.pauseSha256,target:w.lease.generation,slot};
   await fs.mkdir(join(b,'worlds','world'),{recursive:true});await fs.writeFile(join(b,'worlds','world','pristine.fixture'),'not the source');
   await adapted.restoreCheckpoint(plan,{lease:w.lease,id:request,sha256:archive.sha256});
   const marker=join(b,'checkpoint','restore-receipt.json'), markerSha=await sha(marker);
   dbPath=join(run,'restore-claims.sqlite');db=new RestoreClaims(dbPath);
   assert.equal(db.register({game:req.game,checkpoint:req.checkpoint,source:req.source,sealed:req.sealed}),'REGISTERED');
   assert.equal(db.reserve({...req,sealed:'0'.repeat(64)}),null);
   claim=db.reserve(req);assert.ok(claim);
   reservedReplay=replay(req,'RESERVED');assert.match(reservedReplay,/PASS/);
   Object.assign(plan,{req,markerSha});manifestSha=archive.sha256;
  }
  return plan;
 },
 async start(plan){
  const done=deferred(),ready=deferred(), mode=plan.req?'second':'first';
  if(plan.req) assert.equal(db.state(plan.req.target),'RESERVED');
  const expected=plan.req?new RegExp('FK_NATIVE_RESTORE_OK time='+frozenElapsed+'->'+(frozenElapsed+1)+' red=1 kills=1 deaths=1 seq=4->7 replay_refused=true'):
      new RegExp('FK_PAUSE_BRIDGE_READY generation='+plan.lease.generation+' pid=\\d+');
  const task=withServer(plan.destination,mode,expected,async(cmd,wait,pid,logs)=>{
   ready.resolve({cmd,wait,pid,logs});await done.promise;
  },plan.markerSha,plan.lease);
  task.catch(e=>ready.reject(e));
  const io=await ready.promise;
  active.set(plan.lease.generation,{io,done,task});
  return {lease:plan.lease,pid:io.pid,nonce:plan.nonce};
 },
 async observe(plan,receipt){
  const handle=active.get(plan.lease.generation);
  assert.equal(handle.io.pid,receipt.pid);
  if(plan.req){
   assert.match(handle.io.logs(),/FK_RESTORE_MARKER_NEGATIVES_OK/);
   assert.match(handle.io.logs(),/FK_RESTORE_LEASE source=1 target=2 sequenceFloor=6/);
   const {cmd,wait}=handle.io;
   await cmd('execute in minecraft:overworld if block 0 100 0 minecraft:gold_block run say FK_COMBINED_GOLD_PASS',/FK_COMBINED_GOLD_PASS/);
   chest=await cmd('execute in minecraft:overworld run data get block 1 100 0 Items',new RegExp('has the following block data:[^\\r\\n]*'+token+'[^\\r\\n]*'));assert.match(chest,/Slot: 0b.*count: 37/);
   await withPlayer(wait,async(player)=>{restoredInventory=await invRead(cmd);markerPackets=await packets(player,true);});
   assert.equal(restoredInventory,sourceInventory);assert.notEqual(receipt.pid,sourceIdentity);
   assert.equal(db.settle(claim,'ACCEPTED'),'ACCEPTED');
   acceptedReplay=replay(plan.req,'ACCEPTED');assert.match(acceptedReplay,/PASS/);
  }
  return {kind:'READY',lease:plan.lease};
 },
 async stop(plan,receipt){
  const handle=active.get(plan.lease.generation);
  assert.ok(handle&&receipt.pid===handle.io.pid&&receipt.nonce===plan.nonce);
  handle.done.resolve();
  const stopped=await handle.task;
  active.delete(plan.lease.generation);
  assert.equal(stopped.pid,receipt.pid);
  return {kind:'STOPPED',lease:plan.lease,nonce:plan.nonce,pid:receipt.pid,verified:true,graceful:true};
 },
 async archive(plan,proof){assert.equal(proof.pid,sourceIdentity);assert.ok(proof.verified&&proof.graceful);await adapted.inspectCheckpoint(request);return {kind:'ARCHIVED',lease:plan.lease};},
 async clean(plan,proof){assert.ok(proof.verified);await fs.rename(plan.destination,join(run,'quarantine-source'));return {kind:'CLEANED',lease:plan.lease};}
};
const hooks={
 worldPath,
 owns(l,action){const w=q.work(l.slot);return w?.lease?.code===l.code&&w.lease.generation===l.generation&&(w.action===action||action==='PREPARE_OR_RECOVER'&&['PREPARE','RECOVER'].includes(w.action));},
 async pauseJava(plan,receipt){
  const {io}=active.get(plan.lease.generation);assert.equal(io.pid,receipt.pid);
  const {cmd,logs}=io;
  await cmd('fkqa-pause '+'0'.repeat(32)+' '+request,/FK_PAUSE_REJECTED/);
  assert.doesNotMatch(logs(),/FK_PAUSE_ACK/);
  const expected=new RegExp('FK_PAUSE_ACK request='+request+' generation='+plan.lease.generation+' pid='+io.pid+' elapsed=[0-9]+ frozenTicks=45');
  pauseAck=await cmd('fkqa-pause '+plan.nonce+' '+request,expected);
  assert.equal(await cmd('fkqa-pause '+plan.nonce+' '+request,expected),pauseAck);
  await cmd('fkqa-pause '+plan.nonce+' '+crypto.randomUUID(),/FK_PAUSE_REJECTED/);
  frozenElapsed=Number(pauseAck.match(/elapsed=(\d+)/)[1]);await cmd('save-all flush',/Saved the game/);
  const pending=join(plan.destination,'checkpoint',cfg.gameCode+'-'+request+'.pause.json');
  const state=JSON.parse(await fs.readFile(pending,'utf8')).state;assert.equal(state.elapsedSeconds,frozenElapsed);pendingSha=await sha(pending);
  return {kind:'PAUSED',verified:true,id:request,lease:plan.lease};
 },
 async stopJavaGracefully(plan,receipt){return stopEvidence=await base.stop(plan,receipt);},
 async sealJava({plan,checkpoint,worldManifestSha256}){
  assert.equal(checkpoint.id,request);assert.equal(stopEvidence.pid,sourceIdentity);
  const dst=join(run,'seal-unpublished');
  execFileSync(join(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-Xmx192m','-cp',patched,'SealCheckpoint','--test-only',join(plan.destination,'game.json'),join(plan.destination,'checkpoint'),dst,worldManifestSha256,request,String(plan.lease.generation)],opts);
  return fs.readFile(join(dst,cfg.gameCode+'-'+request+'.pause.json'));
 }
};
let worker;
async function reattachWorker(){adapted=await makeFixtureAdapter(run,base,hooks);worker=new RecipeWorker(q,adapted.port);}
await reattachWorker();
async function pump(expected){const value=await worker.pump(slot);assert.equal(value,expected);transitions.push(value);}


try{
 p=spawn(join(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms64m','-Xmx384m','-Dfile.encoding=UTF-8','-Djava.net.preferIPv4Stack=true','-jar',proxyJar],{cwd:proxy,env,windowsHide:true,stdio:'pipe'});
 proxyEnd=once(p,'exit');p.stdout.on('data',d=>proxyLog+=d);p.stderr.on('data',d=>proxyLog+=d);p.once('exit',()=>proxyExited=true);
 for(let i=0;i<450&&!proxyExited&&!proxyLog.includes('Listening on /127.0.0.1:'+proxyPort);i++)await sleep(100);
 assert.ok(proxyLog.includes('Listening on /127.0.0.1:'+proxyPort),'proxy startup '+proxyLog.slice(-1500));
 const proxyBinds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+p.pid)&&/LISTENING/i.test(x));assert.equal(proxyBinds.length,1);assert.match(proxyBinds[0],/127\.0\.0\.1:35884\s/);
 q.book({code:cfg.gameCode,host:cfg.host,players:cfg.teams.flatMap(t=>t.members),paid:true,version:cfg.version,map:cfg.map.id,durationMs:7200000});
 const first=q.tryAssign();assert.equal(first.generation,1);
 for(const step of ['PREPARED','STARTING','READY'])await pump(step);
 q.join(first,cfg.host);q.start(first,cfg.host);assert.equal(q.game(cfg.gameCode).phase,'RUNNING');
 const {io}=active.get(first.generation), {cmd,wait}=io;sourceIdentity=io.pid;
 await cmd('execute in minecraft:overworld run forceload add 0 0',/Marked chunk/);
 await cmd('execute in minecraft:overworld run setblock 0 100 0 minecraft:gold_block',/Changed the block/);
 await cmd('execute in minecraft:overworld run setblock 1 100 0 minecraft:chest',/Changed the block/);
 await cmd('execute in minecraft:overworld run item replace block 1 100 0 container.0 with minecraft:paper[minecraft:custom_name="'+token+'"] 37',/Replaced 1 slot/);
 await withPlayer(wait,async(player)=>{
  assert.match(await cmd('data get entity '+name+' Inventory',/has the following entity data:[^\r\n]*/),/\[\]/);
  await cmd('item replace entity '+name+' hotbar.0 with minecraft:paper[minecraft:custom_name="'+inventoryToken+'"] 29',/Replaced/);
  sourceInventory=await invRead(cmd);await packets(player);
 });
 q.pause(first,cfg.host);
 for(const step of ['CHECKPOINTED','ARCHIVED','CLEANED'])await pump(step);
 assert.equal(q.game(cfg.gameCode).phase,'PAUSED');assert.equal(q.game(cfg.gameCode).checkpoint,request);
 stateDb.close();stateDb=null;q=null;worker=null;adapted=null;
 restartProof=execFileSync(process.execPath,[join(home,'restart.mjs'),'resume',stateDbPath,cfg.gameCode,cfg.host,request],{encoding:'utf8',windowsHide:true}).trim();
 assert.match(restartProof,/DURABLE_ORCHESTRATOR_RESTART_PASS/);
 attachState();await reattachWorker();const second=q.lease(slot);assert.equal(second.generation,2);assert.equal(q.work(slot).action,'PREPARE');
 for(const step of ['PREPARED','STARTING','READY'])await pump(step);
 assert.equal(q.game(cfg.gameCode).phase,'READY');
 q.join(second,cfg.host);q.start(second,cfg.host);
 assert.equal(q.game(cfg.gameCode).phase,'RUNNING');
 restoredLog=active.get(2).io.logs().match(/FK_NATIVE_RESTORE_OK[^\r\n]+/)[0];
 await base.stop({lease:second,nonce:targetNonce},{pid:active.get(2).io.pid,nonce:targetNonce});
 stateDb.close();stateDb=null;q=null;worker=null;adapted=null;
 afterProof=execFileSync(process.execPath,[join(home,'restart.mjs'),'inspect',stateDbPath,cfg.gameCode,cfg.host,request],{encoding:'utf8',windowsHide:true}).trim();
 assert.match(afterProof,/DURABLE_ORCHESTRATOR_FINAL_READ_PASS/);
}finally{
 for(const [generation,handle] of active){handle.done.resolve();await handle.task;active.delete(generation);}
 if(stateDb){stateDb.close();stateDb=null;}
 if(db){if(claim&&db.state(claim.target)==='RESERVED')db.settle(claim,'UNCERTAIN');db.close();}
 if(p){
  if(!proxyExited)p.stdin.write('shutdown\n');
  const t=setTimeout(()=>{if(!proxyExited)p.kill();},20000);
  try{const [status]=await proxyEnd;assert.equal(status,0,'proxy did not stop gracefully');}
  finally{clearTimeout(t);await fs.writeFile(join(proxy,'recipe-console.log'),proxyLog);}
 }
}
await free();await free(proxyPort);
const receipt={scope:'Actual Orchestrator and RecipeWorker controlling real private Paper 26.3 processes through the fixture adapter; synthetic match, no external endpoint',transitions,restartProof,afterProof,request,pauseAck,pendingSha,restoredLog,manifestSha,reservedReplay,acceptedReplay,sourceInventory,restoredInventory,markerPackets,chest,gracefulExits:true,portsReleased:true};
await fs.writeFile(join(run,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({run,...receipt}));
