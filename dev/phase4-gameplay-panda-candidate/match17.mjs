import fs from 'node:fs/promises';import * as crypto from 'node:crypto';import {spawn,execFileSync} from 'node:child_process';import {once} from 'node:events';
import path from 'node:path';import net from 'node:net';import os from 'node:os';import assert from 'node:assert/strict';import {createHash,randomBytes} from 'node:crypto';
const j=path.join,root='C:/MinecraftFK',dev=j(root,'dev'),home=import.meta.dirname;
const javaVia=j(root,'runtime/jdk-25/bin/java.exe');
const via={
 'ViaVersion-5.13.0.jar':'f496d2323d89f16f00fd68cb2935ef7eb6971fd421b38155512bf5b02c7990dc',
 'ViaBackwards-5.13.0.jar':'e4917afcbce7035c4fa8ae1e719ad1230f1827325f9fe2adc4aae1404092dc35',
 'ViaRewind-4.2.1.jar':'e07b756d99c133b668c39b25b7457045208f475426b9b9292d6bac4a3465ccde'};
const jar=j(root,'downloads/pandaspigot-227.jar');
const patched='C:/Users/admin/ArcadiaFK-Reprise-LegacyGuard/work/panda/cache/patched_1.8.8.jar';
const candidate=j(home,'build-aemy4h/ArcadiaFK-Legacy-0.3.0-panda-candidate.1.jar');
const port=30001,ip='127.0.0.1';
const proxyPort=35886,IP=ip,k=crypto.randomBytes(42).toString('hex'),token='CandidateRoster',requestedStop=false,sleep=ms=>new Promise(r=>setTimeout(r,ms));
const [red,ally,blue]=['Candidate17Red','Candidate17Ally','Candidate17Blue'];const players={red,ally,blue};
function varint(n){const a=[];do{const b=n&127;n>>>=7;a.push(n?b|128:b)}while(n);return Buffer.from(a);}
function decode(buf,start=0){let n=0;for(let i=0;i<5;i++){if(start>=buf.length)return null;const v=buf[start++];n|=(v&127)<<(7*i);if(!(v&128))return [n,start];}throw Error('VarInt overflow');}
function str(s){const b=Buffer.from(s,'utf8');return Buffer.concat([varint(b.length),b]);}
function readString(buf){const d=decode(buf);if(!d||d[0]<0||d[0]>32767||d[0]+d[1]>buf.length)throw Error('Invalid protocol string');return buf.subarray(d[1],d[0]+d[1]).toString('utf8');}
function packet(id,payload=Buffer.alloc(0)){const b=Buffer.concat([varint(id),payload]);return Buffer.concat([varint(b.length),b]);}
function handshake(port,protocol,state){return packet(0,Buffer.concat([varint(protocol),str(IP),Buffer.from([port>>8,port&255]),varint(state)]));}
function uuidOf(name){const b=crypto.createHash('md5').update('OfflinePlayer:'+name).digest();b[6]=(b[6]&15)|48;b[8]=(b[8]&63)|128;return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');}
function release(version){assert.ok(Object.hasOwn(modes,version),'Required client 1.7.10 or 1.8.9');return modes[version];}
function profile(name){assert.ok(Object.values(players).includes(name));return {name,uuid:uuidOf(name)};}

class Peer {
  constructor(port,protocol){
    this.privateIn=[];this.tags={};this.rows={};this.scores=[];this.protocol=protocol;this.buffer=Buffer.alloc(0);this.items=[];this.error=null;this.play=false;this.socket=net.createConnection({host:IP,port});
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
      if(payload.length<=4096){
        if(payload.includes(Buffer.from(token)))this.privateIn.push(id);
        for(const tag of ['[R]','[B]','[Rouges]','[Bleus]']){
          if(payload.includes(Buffer.from(tag)))this.tags[tag]=Array.from(new Set([...(this.tags[tag]||[]),id]));
        }
      }
      if(payload.length<640&&(id===62||this.protocol===777)) {
        const words=payload.toString('utf8').match(/Jour [0-9]+|Reste [0-9]+:[0-9]+|Equipes|Assaut|Rouges (?:WIN|OK)|Bleus (?:OUT|OK)|Termine|En attente|Preparation|PvP|Nether|ARCADIA /g);
        if(words&&this.scores.length<100)for(const word of words)if(!this.scores.includes(word))this.scores.push(word);
      }
      if(payload.length<=512)for(const word of ['Reste 00:','Equipes','Jour 5','Assaut','Rouges WIN','Bleus OUT'])if(payload.includes(Buffer.from(word)))this.rows[word]=id;
      if(!this.play||[0,1,2,7,8,45,48,64].includes(id)){
        if(this.play&&id===0){this.socket.write(packet(0,payload));continue;}
        this.items.push({id,payload});if(this.items.length>300)throw Error('too many receipt packets');
        if(!this.play&&id===2)this.play=true;
      }
    }
  }
  async wait(f,timeout=14000){
    const until=Date.now()+timeout;
    while(Date.now()<until&&!requestedStop){
      const i=this.items.findIndex(f);if(i>=0)return this.items.splice(i,1)[0];
      if(this.error)throw this.error;
      await sleep(60);
    }
    throw Error('Timed out waiting for protocol '+this.protocol+' packet');
  }
  send(id,data){this.socket.write(packet(id,data));}
  async login(port,name){
    await this.open(port,2);this.send(0,str(name));
    const a=await this.wait(x=>[0,1,2,3].includes(x.id));
    if(a.id===0)throw Error('Login refused: '+readString(a.payload));
    if(a.id===1)throw Error('Unexpected online session request. No tokens will be used.');
    if(a.id===3)throw Error('Unexpected compression in disposable proxy');
    const [n,h]=decode(a.payload);assert.ok(n===32||n===36);
    assert.equal(a.payload.subarray(h,h+n).toString('utf8').replace(/-/g,''),uuidOf(name).replace(/-/g,''));
    assert.equal(readString(a.payload.subarray(h+n)),name);
    await this.wait(x=>x.id===1);
    console.log('BOT login success + play join packet, protocol',this.protocol);
  }
  close(){this.socket.destroy()}
}


if(process.argv[2]==='--self-test'){assert.equal(decode(varint(5))[0],5);assert.equal(profile(red).uuid[14],'3');console.log('PASS legacy client preflight');process.exit(0);}
assert.deepEqual(process.argv.slice(2),['--private-match17','--eula-reviewed']);
const sha=async p=>createHash('sha256').update(await fs.readFile(p)).digest('hex');
assert.equal(await sha(jar),'372f59e515aaf08fcdFA7501f600deFC09b986dfa22c535d364f9ac3681d07fa'.toLowerCase());
assert.equal(await sha(patched),'b1a5906eb249cbd400245671151c6dab6c4bff0b8326c994cdcba3c6502bd5aa');
const digest='0be60ca3991cbe24e61dc92fd8ba1d5abdb4d522eb3dc781d88920fa73bbda44';
assert.equal(await sha(candidate),digest);
assert.ok(os.freemem()>7*1024**3);
async function free(p=port){const s=net.createServer();s.listen({host:ip,port:p,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
await free();
const run=await fs.mkdtemp(j(home,'match17-'));

const proxy=j(run,'proxy'),jdk=j(root,'runtime/jdk-25/bin'),proxyJar=j(root,'downloads/velocity-4.4.1-1.jar');
await fs.mkdir(j(proxy,'plugins/bStats'),{recursive:true});
await fs.writeFile(j(proxy,'forwarding.secret'),k);
await fs.writeFile(j(proxy,'plugins/bStats/config.txt'),'enabled=false\n');
const velocity=(await fs.readFile(j(root,'phase1/servers/velocity/velocity.toml'),'utf8')).replace(/\r/g,'').replace(':25565"',':'+proxyPort+'"').replace('online-mode = true','online-mode = false').replace('force-key-authentication = true','force-key-authentication = false').replace(/^lobby = .*\n|^fk-2 = .*\n/gm,'').replace('try = ["lobby"]','try = ["fk-1"]').replace('[advanced]','[advanced]\ncompression-threshold = -1\nlogin-ratelimit = 0');
assert.match(velocity,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);assert.match(velocity,/^bind = "127\.0\.0\.1:35886"$/m);
await fs.writeFile(j(proxy,'velocity.toml'),velocity);
let matchEvidence;

async function boot(label,optIn,version){
 const dir=j(run,label);await fs.mkdir(j(dir,'plugins/bStats'),{recursive:true});await fs.mkdir(j(dir,'cache'));
 const cfg=JSON.parse(await fs.readFile(j(dev,'phase2-config-stats/fixtures/game.example.json'),'utf8'));
 cfg.version=version;cfg.mode17=version==='1.7.10';cfg.gameCode='FKPRIVATE18';cfg.host=uuidOf(red);cfg.teams[0].members=[cfg.host,uuidOf(ally)];cfg.teams[1].members=[uuidOf(blue)];
 Object.assign(cfg.rules,{daySeconds:2,maxSeconds:15,pvpDay:2,netherDay:3,assaultDay:4,endDay:6,captureSeconds:3});
 Object.assign(cfg.teams[1].base,{x:0,y:4,z:0});cfg.api.token='SYNTHETIC_ISOLATED_NO_API_ACCESS';
 await fs.writeFile(j(dir,'game.json'),JSON.stringify(cfg));await fs.writeFile(j(dir,'whitelist.json'),JSON.stringify(Object.values(players).map(profile)));
 await fs.writeFile(j(dir,'eula.txt'),'eula=true\n');await fs.writeFile(j(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
 await fs.writeFile(j(dir,'plugins/bStats/config.yml'),'enabled: false\n');
 await fs.writeFile(j(dir,'forwarding.fixture'),k);
 await fs.copyFile(patched,j(dir,'cache/patched_1.8.8.jar'));assert.equal(await sha(j(dir,'cache/patched_1.8.8.jar')),await sha(patched));
 await fs.copyFile(j(root,'phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),j(dir,'plugins/ArcadiaGuard.jar'));
 for(const [name,hash] of Object.entries(via)){
  const from=j(root,'downloads',name);assert.equal(await sha(from),hash);await fs.copyFile(from,j(dir,'plugins',name));
 }
 await fs.mkdir(j(dir,'plugins/ViaVersion'));
 await fs.writeFile(j(dir,'plugins/ViaVersion/config.yml'),'check-for-updates: false\n');
 await fs.copyFile(candidate,j(dir,'plugins/ArcadiaFK.jar'));assert.equal(await sha(j(dir,'plugins/ArcadiaFK.jar')),digest);
 await fs.writeFile(j(dir,'server.properties'),['server-ip='+ip,'server-port='+port,'online-mode=false','white-list=true','enable-query=false','enable-rcon=false','network-compression-threshold=-1','level-name=world','level-type=FLAT','generate-structures=false','view-distance=3','spawn-protection=16','max-players=3',''].join('\n'));
 await free();
 const child=spawn(javaVia,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx640m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-Darcadia.forwarding.file='+j(dir,'forwarding.fixture'),...(optIn?['-Darcadia.slot.enable=true','-Darcadia.slot.port='+port]:[]),'-jar',jar,'nogui'],{cwd:dir,env,windowsHide:true,stdio:'pipe'});
 const end=once(child,'exit');let log='', exited=false;
 child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);child.once('exit',()=>exited=true);
 try{
  const until=Date.now()+100000;while(Date.now()<until&&!exited&&!/Done \([^)]+\)!/.test(log))await new Promise(r=>setTimeout(r,150));
  assert.match(log,/Done \([^)]+\)!/);assert.match(log,/PandaSpigot/);assert.match(log,/MC: 1\.8\.8|version 1\.8\.8/);
  const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+child.pid)&&/LISTENING/i.test(x));
  assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+port+'\\s'));
  if(optIn){assert.match(log,/FK_BINDING_READY/);assert.doesNotMatch(log,/FK_NOT_READY/);}
  else{assert.match(log,/FK_NOT_READY: IllegalStateException/);assert.doesNotMatch(log,/FK_BINDING_READY/);}
  if(optIn&&cfg.mode17)assert.match(log,/FK_COMPAT17_READY/);else assert.doesNotMatch(log,/FK_COMPAT17_READY/);
  for(const name of ['ViaVersion v5.13.0','ViaBackwards v5.13.0','ViaRewind v4.2.1'])assert.ok(log.includes('Enabling '+name),name+' missing');

  const wait=async(re,offset=0,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end&&!exited){const m=log.slice(offset).match(re);if(m)return m[0];await sleep(100);}throw Error('Missing '+re+' '+log.slice(-1500));};
  const guest=new Peer(port,47);
  try{await guest.open(port,2);guest.send(0,str(red));const refused=await guest.wait(x=>[0,1,2,3].includes(x.id),5000);assert.equal(refused.id,0);}finally{guest.close();}
  const bots=[];
  try{
   for(const name of Object.values(players)){
    const bot=new Peer(proxyPort,5);bots.push(bot);await bot.login(proxyPort,name);await wait(new RegExp(name+'\\[.*logged in with entity id'));await sleep(1000);
   }
   const send=(b,m)=>b.send(1,str('/'+m)), message=(b,m)=>b.wait(x=>x.id===2&&x.payload.includes(Buffer.from(m)),14000);
   send(bots[1],'fk start');await message(bots[1],'commande refusee');assert.doesNotMatch(log,/FK_EVENT state=RUNNING/);
   send(bots[0],'fk start');await message(bots[0],'commande acceptee');await wait(/FK_EVENT state=RUNNING/);
   child.stdin.write('minecraft:tp '+blue+' 6.5 4 0.5\nminecraft:tp '+ally+' 7.5 4 0.5\nminecraft:tp '+red+' 0.5 4 0.5\n');
   const finish=await wait(/FK_EVENT state=FINISHED[^\r\n]*reason=CAPTURE winner=red/,0,22000);
   for(const b of bots){await message(b,'Fin CAPTURE / Vainqueur : red');assert.ok(!b.error);}
   assert.doesNotMatch(log,/FK_BINDING_FAULT|generated an exception|Could not pass event/);
   matchEvidence={directNonForwardedRefused:true,translatedProtocol5Players:3,nonHostDenied:true,hostStarted:true,result:finish,victoryReceived:3};
  }finally{for(const bot of bots)bot.close();}

 }finally{
  const offset=log.length,wasExited=exited;let forced=false;
  if(!exited)child.stdin.write('stop\n');
  const timeout=setTimeout(()=>{if(!exited){forced=true;child.kill();}},30000);
  try{const [code,signal]=await end;assert.equal(code,0);assert.equal(signal,null);assert.equal(forced,false);assert.equal(wasExited,false);assert.match(log.slice(offset),/Stopping server/);assert.match(log.slice(offset),/Saving players/);}finally{clearTimeout(timeout);await fs.writeFile(j(dir,'console.log'),log);}
 }
 await free();return {pid:child.pid,observed:optIn?cfg.mode17?'FK_BINDING_READY + FK_COMPAT17_READY':'FK_BINDING_READY only':'FK_NOT_READY; no READY marker'};
}

await free(proxyPort);
let p,proxyExited=false,proxyLog='',proxyEnd,legacy;
try{
 p=spawn(j(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms64m','-Xmx384m','-Dfile.encoding=UTF-8','-Djava.net.preferIPv4Stack=true','-jar',proxyJar],{cwd:proxy,env,windowsHide:true,stdio:'pipe'});
 proxyEnd=once(p,'exit');p.stdout.on('data',d=>proxyLog+=d);p.stderr.on('data',d=>proxyLog+=d);p.once('exit',()=>proxyExited=true);
 for(let i=0;i<450&&!proxyExited&&!proxyLog.includes('Listening on /127.0.0.1:'+proxyPort);i++)await sleep(100);
 assert.ok(proxyLog.includes('Listening on /127.0.0.1:'+proxyPort),'proxy startup '+proxyLog.slice(-1500));
 const proxyBinds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+p.pid)&&/LISTENING/i.test(x));assert.equal(proxyBinds.length,1);assert.match(proxyBinds[0],/127\.0\.0\.1:35886\s/);
 legacy=await boot('legacy-1.7.10',true,'1.7.10');
}finally{
 if(p){
  if(!proxyExited)p.stdin.write('shutdown\n');
  let forced=false;
  const t=setTimeout(()=>{if(!proxyExited){forced=true;p.kill();}},20000);
  try{const [status,signal]=await proxyEnd;assert.equal(status,0,'proxy did not stop gracefully');assert.equal(signal,null);assert.equal(forced,false);}
  finally{clearTimeout(t);await fs.writeFile(j(proxy,'console.log'),proxyLog);}
 }
}
await free();await free(proxyPort);
const receipt={scope:'Exact clean legacy gameplay candidate via stock local Velocity/BungeeGuard; 1.7.10 protocol 5 via pinned Via stack on Java25, synthetic roster and flat map, console position fixture; no product routing/API or deployment',legacy,...matchEvidence,jarSha256:digest,viaSha256:via,gracefulExits:true,portsReleased:true};
await fs.writeFile(j(run,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({run,...receipt}));
