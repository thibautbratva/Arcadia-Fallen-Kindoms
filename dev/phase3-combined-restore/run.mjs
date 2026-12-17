import fs from 'node:fs/promises';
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
const bind='127.0.0.1',port=35874,proxyPort=35875,home=import.meta.dirname;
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
assert.deepEqual(process.argv.slice(2),['--isolated','--eula-reviewed']);
const sha=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex');
assert.equal(await sha(jar),'7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425');
assert.equal(await sha(baseline),'9833edb81fe8d7cc0d414c2b04bddd5a2e3d1d56a38ecd966e9b18eb408e7193');
assert.ok(os.freemem()>7*1024**3,'less than 7 GiB free');
const jdkActive=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Get-Process java -ErrorAction SilentlyContinue | Where-Object Path -eq 'C:\\MinecraftFK\\runtime\\jdk-25\\bin\\java.exe' | Select-Object -ExpandProperty Id; exit 0"],{encoding:'utf8',windowsHide:true}).trim();
assert.equal(jdkActive,'','FK Java 25 already running');
async function free(p=port){const s=net.createServer();s.listen({host:bind,port:p,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
await free();await free(proxyPort);
const run=await fs.mkdtemp(join(home,'native-')),classes=join(run,'classes'),patched=join(run,'ArcadiaFK-Checkpoint-QA.jar');
const slot=await fs.readFile(join(dev,'phase2-platform/shared/src/main/java/shop/arcadialife/fk/platform/SlotPlugin.java'),'utf8');
const anchor='game=Objects.requireNonNull(factory.open(config,legacy));';
assert.equal(slot.split(anchor).length,2);
await fs.writeFile(join(run,'SlotPlugin.java'),slot.replace(anchor,'game=Objects.requireNonNull(NativeCheckpoint.open(this,factory,config));'),{flag:'wx'});
const mut=await fs.readdir(join(porcelain,'libraries'),{recursive:true});const libs=mut.filter(x=>x.endsWith('.jar')).map(x=>join(porcelain,'libraries',x));
const pause=join(dev,'phase2-pause-store/src/main/java/shop/arcadialife/fk/core/pause/PauseStore.java');
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
const opts={cwd:run,env,windowsHide:true,stdio:'inherit'};
execFileSync(join(jdk,'javac.exe'),['-J-Xmx256m','-J-XX:ActiveProcessorCount=2','--release','25','-encoding','UTF-8','-proc:none','-cp',[baseline,...libs].join(';'),'-d',classes,join(run,'SlotPlugin.java'),join(home,'NativeCheckpoint.java'),join(home,'SealCheckpoint.java'),pause],opts);
await fs.copyFile(baseline,patched);
execFileSync(join(jdk,'jar.exe'),['--update','--date=2026-01-01T00:00:00Z','--file',patched,'-C',classes,'.'],opts);
const cfg=JSON.parse(await fs.readFile(join(dev,'phase2-config-stats/fixtures/game.example.json'),'utf8'));cfg.paid=true;cfg.version='26.3';cfg.teams[0].members[0]=cfg.host=uuidOf(name);
assert.equal(cfg.api.url,'http://127.0.0.1:30100');cfg.api.token='SYNTHETIC_OFFLINE_CHECKPOINT_NO_HTTP_TOKEN';
const data=join(root,'phase1');const a=join(run,'first'),b=join(run,'second'),proxy=join(run,'proxy'),archive=join(run,'archive');
await fs.mkdir(join(proxy,'plugins/bStats'),{recursive:true});
const forwarding=randomBytes(42).toString('hex');
await fs.writeFile(join(proxy,'forwarding.secret'),forwarding);
await fs.writeFile(join(proxy,'plugins/bStats/config.txt'),'enabled=false\n');
let velocity=(await fs.readFile(join(data,'servers/velocity/velocity.toml'),'utf8')).replace(/\r/g,'').replace(':25565"',':'+proxyPort+'"').replace('online-mode = true','online-mode = false').replace('force-key-authentication = true','force-key-authentication = false').replace(/^lobby = .*\n|^fk-2 = .*\n/gm,'').replace(':30001"',':'+port+'"').replace('try = ["lobby"]','try = ["fk-1"]').replace('[advanced]','[advanced]\ncompression-threshold = -1');
assert.match(velocity,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);assert.match(velocity,/^bind = "127\.0\.0\.1:35875"$/m);
await fs.writeFile(join(proxy,'velocity.toml'),velocity);
const proxyJar=join(root,'downloads/velocity-4.4.1-1.jar');
for(const dir of [a,b]){
 await fs.mkdir(dir);await fs.mkdir(join(dir,'plugins/bStats'),{recursive:true});await fs.mkdir(join(dir,'config'));await fs.mkdir(join(dir,'checkpoint'));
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
async function withServer(dir,mode,regex,action,digest){
 await free();
 const child=spawn(join(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx768m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-Darcadia.forwarding.file='+join(dir,'forwarding.fixture'),'-Darcadia.checkpoint.fixture='+mode,'-Darcadia.checkpoint.worldSha256='+(digest??''),'-jar',jar,'--universe','worlds','nogui'],{cwd:dir,env,windowsHide:true,stdio:'pipe'});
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
  await action(cmd,wait);
 }finally{
  if(!exited)child.stdin.write('stop\n');
  const timeout=setTimeout(()=>{if(!exited)child.kill();},30000);
  try{const [code]=await end;assert.equal(code,0,'not a graceful exit');}finally{clearTimeout(timeout);await fs.writeFile(join(dir,'recipe-console.log'),log);}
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
let sourceInventory,restoredInventory,markerPackets,chest,manifest,playerFile,checkpointSha256,first,second;
try{
 p=spawn(join(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms64m','-Xmx384m','-Dfile.encoding=UTF-8','-Djava.net.preferIPv4Stack=true','-jar',proxyJar],{cwd:proxy,env,windowsHide:true,stdio:'pipe'});
 proxyEnd=once(p,'exit');p.stdout.on('data',d=>proxyLog+=d);p.stderr.on('data',d=>proxyLog+=d);p.once('exit',()=>proxyExited=true);
 for(let i=0;i<450&&!proxyExited&&!proxyLog.includes('Listening on /127.0.0.1:'+proxyPort);i++)await sleep(100);
 assert.ok(proxyLog.includes('Listening on /127.0.0.1:'+proxyPort),'proxy startup '+proxyLog.slice(-1500));
 const proxyBinds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+p.pid)&&/LISTENING/i.test(x));assert.equal(proxyBinds.length,1);assert.match(proxyBinds[0],/127\.0\.0\.1:35875\s/);
 first=await withServer(a,'first',/FK_NATIVE_PAUSE_OK time=3600 red=1 kills=1 deaths=1 seq=4 generation=5/,async(cmd,wait)=>{
  await cmd('execute in minecraft:overworld run forceload add 0 0',/Marked chunk/);
  await cmd('execute in minecraft:overworld run setblock 0 100 0 minecraft:gold_block',/Changed the block/);
  await cmd('execute in minecraft:overworld run setblock 1 100 0 minecraft:chest',/Changed the block/);
  await cmd('execute in minecraft:overworld run item replace block 1 100 0 container.0 with minecraft:paper[minecraft:custom_name="'+token+'"] 37',/Replaced 1 slot/);
  await withPlayer(wait,async(player)=>{
   assert.match(await cmd('data get entity '+name+' Inventory',/has the following entity data:[^\r\n]*/),/\[\]/);
   await cmd('item replace entity '+name+' hotbar.0 with minecraft:paper[minecraft:custom_name="'+inventoryToken+'"] 29',/Replaced/);
   sourceInventory=await invRead(cmd);await packets(player);
  });
  await cmd('save-all flush',/Saved the game/);
 });
 const origin=join(a,'worlds'),target=join(b,'worlds'),id='FK7KQ2_GENERATION_5';
 manifest=await makeManifest(origin,id);
 playerFile=JSON.parse(manifest.json).records.find(e=>e.type==='file'&&e.path.endsWith('/players/data/'+uuidOf(name)+'.dat'));assert.ok(playerFile?.size>128);
 const proof={identity:id,sha256:manifest.sha256};
 await fs.writeFile(join(run,'archive-manifest.json'),manifest.json);
 await restore(origin,archive,proof);await restore(archive,target,proof);
 assert.equal((await makeManifest(target,id)).sha256,manifest.sha256);
 const sealed=join(run,'sealed');
 execFileSync(join(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-Xmx192m','-cp',patched,'SealCheckpoint','--test-only',join(a,'game.json'),join(a,'checkpoint'),sealed,manifest.sha256],opts);
 const entries=(await fs.readdir(sealed)).filter(x=>x.endsWith('.pause.json'));assert.equal(entries.length,1);
 const src=join(sealed,entries[0]),dst=join(b,'checkpoint',entries[0]);
 checkpointSha256=await sha(src);await fs.copyFile(src,dst);assert.equal(await sha(dst),checkpointSha256);
 second=await withServer(b,'second',/FK_NATIVE_RESTORE_OK time=3600->3601 red=1 kills=1 deaths=1 seq=4->7 replay_refused=true/,async(cmd,wait)=>{
  await cmd('execute in minecraft:overworld if block 0 100 0 minecraft:gold_block run say FK_COMBINED_GOLD_PASS',/FK_COMBINED_GOLD_PASS/);
  chest=await cmd('execute in minecraft:overworld run data get block 1 100 0 Items',new RegExp('has the following block data:[^\\r\\n]*'+token+'[^\\r\\n]*'));assert.match(chest,/Slot: 0b.*count: 37/);
  await withPlayer(wait,async(player)=>{restoredInventory=await invRead(cmd);markerPackets=await packets(player,true);});
 },manifest.sha256);
 assert.notEqual(first.pid,second.pid);assert.equal(await sha(src),checkpointSha256);assert.equal(await sha(dst),checkpointSha256);
 assert.equal(restoredInventory,sourceInventory);
 assert.equal((await makeManifest(origin,id)).sha256,manifest.sha256);assert.equal((await makeManifest(archive,id)).sha256,manifest.sha256);
}finally{
 if(p){
  if(!proxyExited)p.stdin.write('shutdown\n');
  const t=setTimeout(()=>{if(!proxyExited)p.kill();},20000);
  try{const [status]=await proxyEnd;assert.equal(status,0,'proxy did not stop gracefully');}
  finally{clearTimeout(t);await fs.writeFile(join(proxy,'recipe-console.log'),proxyLog);}
 }
}
await free();await free(proxyPort);
const receipt={scope:'Paper 26.3 #277 and Velocity, controlled offline seal of synthetic logical gameplay callbacks against verified physical world manifest, not product endpoints',first,second,manifestSha256:manifest.sha256,records:JSON.parse(manifest.json).records.length,playerFile,sourceInventory,restoredInventory,markerPackets,chest,checkpointSha256,pluginSha256:await sha(patched),gracefulExits:true,portsReleased:true};
await fs.writeFile(join(run,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({run,...receipt}));
