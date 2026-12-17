import fs from 'node:fs/promises';
import * as crypto from 'node:crypto';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import path from 'node:path';
import net from 'node:net';
import os from 'node:os';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {makeManifest,restore} from '../phase3-world-checkpoint/checkpoint.mjs';
const join=path.join,root='C:/MinecraftFK',java=join(root,'runtime/jdk-25/bin/java.exe'),jar=join(root,'downloads/paper-26.3-277.jar');
const cache=join(root,'dev/phase3-lobby-proxy/e2e26/work/fk-test-tUNwkd/paper');
const bind='127.0.0.1',port=35872, token='FK_World_Restore_Gold_37',identity='FK26_WORLD_INV_G1';
const IP=bind, name='FKRestoreQ7', inventoryToken='FK_Player_Restore_Silver_29', sleep=ms=>new Promise(r=>setTimeout(r,ms));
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


if(process.argv[2]==='--self-test'){
 assert.equal(decode(varint(777))[0],777); assert.equal(readString(str(inventoryToken)),inventoryToken); assert.match(uuidOf(name),/^[a-f0-9-]{36}$/); console.log('PASS client encoding and identity, no network'); process.exit(0);
}
assert.deepEqual(process.argv.slice(2),['--run-isolated','--eula-reviewed']);
assert.equal(createHash('sha256').update(await fs.readFile(jar)).digest('hex'),'7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425');
assert.ok(os.freemem()>7*1024**3,'less than 7 GiB free');
const jvmCount=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"$j=@(Get-Process java -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq 'C:\\MinecraftFK\\runtime\\jdk-25\\bin\\java.exe' }); $j.Count"],{encoding:'utf8',windowsHide:true}).trim();
assert.equal(jvmCount,'0','Isolated MinecraftFK Java25 already running');
async function free(){const s=net.createServer();s.listen({host:bind,port,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
await free();
const run=await fs.mkdtemp(join(import.meta.dirname,'fixture-'));
const a=join(run,'first'),b=join(run,'second'),archive=join(run,'archive');
for(const dir of [a,b]){
 await fs.mkdir(dir);
 for(const d of ['cache','libraries','versions']) await fs.cp(join(cache,d),join(dir,d),{recursive:true,errorOnExist:true,force:false});
 await fs.writeFile(join(dir,'whitelist.json'),JSON.stringify([{name,uuid:uuidOf(name)}]));
 await fs.writeFile(join(dir,'eula.txt'),'eula=true\n');
 await fs.writeFile(join(dir,'server.properties'),['server-ip='+bind,'server-port='+port,'online-mode=false','white-list=true','enforce-whitelist=true','enable-query=false','enable-rcon=false','enable-jmx-monitoring=false','level-name=world','level-type=minecraft:flat','generate-structures=false','view-distance=3','simulation-distance=3','spawn-protection=0','max-players=1','network-compression-threshold=-1',''].join('\n'));
}
async function withServer(dir,fn){
 await free();
 const child=spawn(java,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx768m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-jar',jar,'--universe','worlds','nogui'],{cwd:dir,windowsHide:true,stdio:'pipe'});
 const end=once(child,'exit');let log='', exited=false;
 child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);child.once('exit',()=>exited=true);
 const wait=async(re,from=0,ms=120000)=>{
  const limit=Date.now()+ms;while(Date.now()<limit&&!exited){const m=log.slice(from).match(re);if(m)return m[0];await new Promise(r=>setTimeout(r,150));}
  throw Error('not observed '+re+' '+log.slice(-1800));
 };
 const cmd=async(text,re)=>{const from=log.length;child.stdin.write(text+'\n');return wait(re,from,20000);};
 try{
  await wait(/Done \([^)]+\)!/);
  const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+child.pid)&&/LISTENING/i.test(x));
  assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+port+'\\s'));
  assert.match(log,/26\.3.*277|277.*26\.3/);
  await fn(cmd,wait);
 }finally{
  if(!exited)child.stdin.write('stop\n');
  const timeout=setTimeout(()=>{if(!exited)child.kill();},30000);
  try{const [code]=await end;assert.equal(code,0,'not a graceful exit');}finally{clearTimeout(timeout);await fs.writeFile(join(dir,'recipe-console.log'),log);}
 }
 await free();
}
async function withPlayer(wait,fn){
 const player=new Peer(port,777);
 try {await player.login(port,name); assert.equal(player.configPasses,1); await wait(new RegExp(name+'\\[.*logged in with entity id')); return await fn(player);}
 finally{player.close(); await wait(new RegExp(name+' left the game'));}
}
const inventoryRegex=new RegExp('has the following entity data:[^\\r\\n]*'+inventoryToken+'[^\\r\\n]*');
async function readInventory(cmd){const v=await cmd('data get entity '+name+' Inventory',inventoryRegex); assert.match(v,/(?:count:\s*29|Count:\s*29b)/); return v;}
let initialInventory, restoredInventory, packets;
await withServer(a,async (cmd,wait)=>{
 await cmd('execute in minecraft:overworld run forceload add 0 0',/Marked chunk/);
 await cmd('execute in minecraft:overworld run setblock 0 100 0 minecraft:gold_block',/Changed the block/);
 await cmd('execute in minecraft:overworld run setblock 1 100 0 minecraft:chest',/Changed the block/);
 await cmd('execute in minecraft:overworld run item replace block 1 100 0 container.0 with minecraft:paper[minecraft:custom_name="'+token+'"] 37',/Replaced 1 slot/);
 await withPlayer(wait,async(player)=>{
  const blank=await cmd('data get entity '+name+' Inventory',/has the following entity data:[^\r\n]*/);assert.ok(!blank.includes(inventoryToken));
  await cmd('item replace entity '+name+' hotbar.0 with minecraft:paper[minecraft:custom_name="'+inventoryToken+'"] 29',/Replaced/);
  initialInventory=await readInventory(cmd);
  for(let i=0;i<60&&!player.markerPackets.length;i++)await sleep(50);
  assert.ok(player.markerPackets.length,'source TCP client did not receive marker');
 });
 await cmd('save-all flush',/Saved the game/);
});
const source=join(a,'worlds'),dest=join(b,'worlds');
const manifest=await makeManifest(source,identity);
const expected={identity,sha256:manifest.sha256};
const playerFile=JSON.parse(manifest.json).records.find(e=>e.type==='file'&&['/players/data/','/playerdata/'].some(dir=>e.path.endsWith(dir+uuidOf(name)+'.dat')));assert.ok(playerFile?.size>128,'missing nonempty native playerdata');
await fs.writeFile(join(run,'archive-manifest.json'),manifest.json);
await restore(source,archive,expected);
await restore(archive,dest,expected);
assert.equal((await makeManifest(dest,identity)).sha256,manifest.sha256);
let gold,chest;
await withServer(b,async (cmd,wait)=>{
 gold=await cmd('execute in minecraft:overworld if block 0 100 0 minecraft:gold_block run say FK_RESTORE_GOLD_PASS',/\[Not Secure\].*FK_RESTORE_GOLD_PASS|\[Server\] FK_RESTORE_GOLD_PASS/);
 chest=await cmd('execute in minecraft:overworld run data get block 1 100 0 Items',new RegExp('has the following block data:[^\\r\\n]*'+token+'[^\\r\\n]*'));
 assert.match(chest,/(?:count:\s*37|Count:\s*37b)/);
 await withPlayer(wait,async(player)=>{restoredInventory=await readInventory(cmd);for(let i=0;i<100&&!player.markerPackets.length;i++)await sleep(50);assert.ok(player.markerPackets.length,'restored TCP client did not receive inventory marker');packets=player.markerPackets;});
});
assert.equal((await makeManifest(source,identity)).sha256,manifest.sha256);
assert.equal((await makeManifest(archive,identity)).sha256,manifest.sha256);
await free();
const receipt={scope:'Paper 26.3 build 277 disposable loopback, native world + player, not Arcadia state',gold,chest,initialInventory,restoredInventory,packets,playerFile,uuid:uuidOf(name),manifestSha256:manifest.sha256,records:JSON.parse(manifest.json).records.length,gracefulExits:true,portReleased:true};
await fs.writeFile(join(run,'receipt.json'),JSON.stringify(receipt,null,2));
console.log(JSON.stringify({run,...receipt}));

