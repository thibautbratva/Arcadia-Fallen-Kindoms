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
const candidate=j(dev,'phase4-gameplay-panda-candidate/build-aemy4h/ArcadiaFK-Legacy-0.3.0-panda-candidate.1.jar');
const port=30001,ip='127.0.0.1';
const proxyPort=35972,IP=ip,k=crypto.randomBytes(42).toString('hex'),token='CandidateRoster',requestedStop=false,sleep=ms=>new Promise(r=>setTimeout(r,ms));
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
        this.items.push({id,payload,proto:this.protocol});if(this.items.length>300)throw Error('too many receipt packets');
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
    const join=await this.wait(x=>x.id===1);this.entity=join.payload.readInt32BE();
    console.log('BOT login success + play join packet, protocol',this.protocol);
  }
  close(){this.socket.destroy()}
}



import {makeManifest,restore} from '../phase3-world-checkpoint/checkpoint.mjs';
import {RestoreClaims} from '../phase3-restore-claims/claims.mjs';
const arg=process.argv.slice(2);
if(arg[0]==='--verify-consumed'){
 const file=path.resolve(arg[1]);assert.equal(path.dirname(path.dirname(file)),home);assert.match(path.basename(path.dirname(file)),/^proof-[\w-]+$/);assert.match(path.basename(file),/^legacy-claim-1\.(?:7\.10|8\.9)\.sqlite$/);assert.equal(await fs.realpath(file),file);
 const store=new RestoreClaims(file),r=JSON.parse(arg[2]);
 try{assert.equal(store.state(r.target),'ACCEPTED');assert.equal(store.reserve({...r,target:r.target+1,slot:'fk-2'}),null);}
 finally{store.close();}
 console.log('PASS fresh supervisor read accepted generation and refused replay');process.exit(0);
}
assert.deepEqual(arg.slice(0,2),['--isolated','--eula-reviewed']);
assert.ok(['--baseline','--candidate'].includes(arg[2]));
const isBase=arg[2]==='--baseline', name=red, iprx=/127[.]0[.]0[.]1/;
const gameJar=isBase?candidate:j(home,'build/ArcadiaFK-Legacy-Resume-candidate.jar');
const sha=async p=>createHash('sha256').update(await fs.readFile(p)).digest('hex');
assert.equal(await sha(jar),'372f59e515aaf08fcdFA7501f600deFC09b986dfa22c535d364f9ac3681d07fa'.toLowerCase());
assert.equal(await sha(patched),'b1a5906eb249cbd400245671151c6dab6c4bff0b8326c994cdcba3c6502bd5aa');
assert.equal(await sha(candidate),'0be60ca3991cbe24e61dc92fd8ba1d5abdb4d522eb3dc781d88920fa73bbda44');
const pluginSha=await sha(gameJar);
assert.ok(os.freemem()>7*1024**3);
async function free(p){const s=net.createServer();s.listen({host:ip,port:p,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
await free(port);await free(proxyPort);
const run=await fs.mkdtemp(j(home,isBase?'red-':'proof-')),jdk=j(root,'runtime/jdk-25/bin'),proxyJar=j(root,'downloads/velocity-4.4.1-1.jar');
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
const proxy=j(run,'proxy');
await fs.mkdir(j(proxy,'plugins/bStats'),{recursive:true});await fs.writeFile(j(proxy,'forwarding.secret'),k);
await fs.writeFile(j(proxy,'plugins/bStats/config.txt'),'enabled=false\n');
const velocity=(await fs.readFile(j(root,'phase1/servers/velocity/velocity.toml'),'utf8')).replace(/\r/g,'').replace(':25565"',':'+proxyPort+'"').replace('online-mode = true','online-mode = false').replace('force-key-authentication = true','force-key-authentication = false').replace(/^lobby = .*\n|^fk-2 = .*\n/gm,'').replace('try = ["lobby"]','try = ["fk-1"]').replace('[advanced]','[advanced]\ncompression-threshold = -1\nlogin-ratelimit = 0');
assert.match(velocity,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);assert.match(velocity,/^bind = "127\.0\.0\.1:35972"$/m);
await fs.writeFile(j(proxy,'velocity.toml'),velocity);
const nonceFor=()=>randomBytes(16).toString('hex');
function guardBind(pid,p){
 const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+pid)&&/LISTENING/i.test(x));
 assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+p+'\\s'));
}
async function runProcess(exe,args,dir,p,stop,startPattern,fn,proxyMode=false){
 await free(p);
 const child=spawn(exe,args,{cwd:dir,env,windowsHide:true,stdio:'pipe'});let log='',exited=false;
 const end=once(child,'exit');child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);child.once('exit',()=>exited=true);
 const wait=async(re,from=0,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end&&!exited){const m=log.slice(from).match(re);if(m)return m[0];await sleep(75);}throw Error('Missing '+re+'\n'+log.slice(-2700));};
 const cmd=async(text,re,ms)=>{const offset=log.length;child.stdin.write(text+'\n');return wait(re,offset,ms);};
 let result;
 try{
  await wait(startPattern,0,120000);guardBind(child.pid,p);
  result=await fn(cmd,wait,()=>log);
 }finally{
  let forced=false;
  if(!exited)child.stdin.write(stop+'\n');
  const timeout=setTimeout(()=>{if(!exited){forced=true;child.kill();}},30000);
  try{const [code,signal]=await end;assert.equal(code,0);assert.equal(signal,null);assert.equal(forced,false);if(!proxyMode){assert.match(log,/Stopping server/);assert.match(log,/Saving players/);}}
  finally{clearTimeout(timeout);await fs.writeFile(j(dir,'console.log'),log);}
 }
 await free(p);
 return {pid:child.pid,result};
}
async function prepare(label,version){
 const dir=j(run,label);await fs.mkdir(j(dir,'plugins/bStats'),{recursive:true});await fs.mkdir(j(dir,'cache'));await fs.mkdir(j(dir,'checkpoint'));
 const cfg=JSON.parse(await fs.readFile(j(dev,'phase2-config-stats/fixtures/game.example.json'),'utf8'));
 cfg.version=version;cfg.mode17=version==='1.7.10';cfg.gameCode=cfg.mode17?'FKR17QA':'FKR18QA';cfg.host=uuidOf(red);cfg.teams[0].members=[cfg.host,uuidOf(ally)];cfg.teams[1].members=[uuidOf(blue)];cfg.paid=true;
 Object.assign(cfg.rules,{daySeconds:3,maxSeconds:95,pvpDay:2,netherDay:3,assaultDay:4,endDay:30,captureSeconds:5});cfg.api.token='SYNTHETIC_ISOLATED_NO_API_ACCESS';
 await fs.writeFile(j(dir,'game.json'),JSON.stringify(cfg));await fs.writeFile(j(dir,'whitelist.json'),JSON.stringify(Object.values(players).map(profile)));
 await fs.writeFile(j(dir,'eula.txt'),'eula=true\n');await fs.writeFile(j(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
 await fs.writeFile(j(dir,'plugins/bStats/config.yml'),'enabled: false\n');await fs.writeFile(j(dir,'forwarding.fixture'),k);
 await fs.copyFile(patched,j(dir,'cache/patched_1.8.8.jar'));
 await fs.copyFile(j(root,'phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),j(dir,'plugins/ArcadiaGuard.jar'));
 await fs.copyFile(gameJar,j(dir,'plugins/ArcadiaFK.jar'));assert.equal(await sha(j(dir,'plugins/ArcadiaFK.jar')),pluginSha);
 if(cfg.mode17){
   for(const [n,h] of Object.entries(via)){const source=j(root,'downloads',n);assert.equal(await sha(source),h);await fs.copyFile(source,j(dir,'plugins',n));}
   await fs.mkdir(j(dir,'plugins/ViaVersion'));await fs.writeFile(j(dir,'plugins/ViaVersion/config.yml'),'check-for-updates: false\n');
 }
 await fs.writeFile(j(dir,'server.properties'),['server-ip='+ip,'server-port='+port,'online-mode=false','white-list=true','enable-query=false','enable-rcon=false','network-compression-threshold=-1','level-name=world','level-type=FLAT','generate-structures=false','view-distance=3','spawn-protection=16','max-players=3',''].join('\n'));
 return {dir,cfg};
}
async function server(stage,nonce,generation,floor,marker,fn){
 const {dir,cfg}=stage;
 const exe=cfg.mode17?javaVia:'C:/Program Files/Java/jre1.8.0_503/bin/java.exe';
 return runProcess(exe,['-XX:+UseSerialGC','-Xms96m','-Xmx640m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-Darcadia.forwarding.file='+j(dir,'forwarding.fixture'),'-Darcadia.slot.enable=true','-Darcadia.slot.port='+port,'-Darcadia.checkpoint.enable=true','-Darcadia.generationNonce='+nonce,'-Darcadia.checkpoint.generation='+generation,'-Darcadia.checkpoint.consumed='+floor,...(marker?['-Darcadia.restore.markerSha256='+marker]:[]),'-jar',jar,'nogui'],dir,port,'stop',/Done \([^)]+\)!/,fn);
}
async function withBots(version,wait,fn){
 const bots=[], locations=[];
 try{
  for(const n of Object.values(players)){const p=new Peer(proxyPort,version==='1.7.10'?5:47);bots.push(p);await p.login(proxyPort,n);const joined=await wait(new RegExp(n+'\\[.*logged in with entity id[^\\r\\n]*\\(\\[world\\][^)]+\\)'));const xyz=joined.match(/\[world\]([^,]+), ([^,]+), ([^)]+)/);assert.ok(xyz);locations.push(xyz.slice(1).map(Number));}
  const say=(b,text)=>b.send(1,str('/'+text)), msg=(b,text)=>b.wait(x=>x.id===2&&x.payload.includes(Buffer.from(text)));
  return await fn(bots,say,msg,locations);
 } finally {for(const p of bots)p.close();}
}
function diamondStack(p) {
 const b=p.payload;
 if(p.id===0x2f){return b.length>=6&&b.readInt16BE(3)===264&&b[5]===29;}
 if(p.id!==0x30||b.length<9||b.readUInt16BE(1)<37)return false;
 let at=3;
 for(let slot=0;slot<=36;slot++){
  if(at+2>b.length)return false;
  const item=b.readInt16BE(at);at+=2;if(item===-1)continue;
  if(at+4>b.length)return false;
  if(slot===36)return item===264&&b[at]===29;
  at+=3;
  // Empty item NBT differs by protocol.
  if(b[at]===0&&p.proto!==5)at++;else {if(at+2>b.length)return false;const n=b.readInt16BE(at);at+=2;if(n>=0)at+=n;}
 }
 return false;
}
const commandState=/FK_CHECKPOINT_STATUS state=(?:WAITING|RUNNING|PAUSED|FINISHED) elapsed=\d+/;

let proofs=[];
try{
 await runProcess(j(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms64m','-Xmx384m','-Dfile.encoding=UTF-8','-Djava.net.preferIPv4Stack=true','-jar',proxyJar],proxy,proxyPort,'shutdown',/Listening on \/127\.0\.0\.1:35972/,async()=>{
  for(const version of (isBase?['1.8.9']:['1.8.9','1.7.10'])){
   const a=await prepare(version+'-original',version), b=await prepare(version+'-restored',version), nonce=nonceFor(), rn=nonceFor(), ck=crypto.randomUUID();
   const first=await server(a,nonce,1,0,null,async(cmd,wait,out)=>{
    assert.match(out(),/FK_BINDING_READY/);
    if(isBase){
      await assert.rejects(()=>cmd('fkctl status '+nonce,commandState,1600),/Missing .*FK_CHECKPOINT_STATUS/);
      console.log('EXPECTED RED: exact initial candidate has no native checkpoint control');
      return {missingNativeControl:true};
    }
    return await withBots(version,wait,async(bots,say,msg,locations)=>{
      say(bots[1],'fk start');await msg(bots[1],'commande refusee');
      say(bots[0],'fk start');await msg(bots[0],'commande acceptee');
      await wait(/FK_EVENT state=RUNNING/);
      const [x,y,z]=locations[0].map(Math.floor),aPos=x+' '+(y+2)+' '+z,bPos=x+' '+(y+3)+' '+z;
      await cmd('minecraft:setblock '+aPos+' minecraft:gold_block',/Block placed/);
      await cmd('minecraft:setblock '+bPos+' minecraft:chest 0 replace {Items:[{Slot:0b,id:"minecraft:paper",Count:37b}]}',/Block placed/);
      await cmd('minecraft:give '+name+' minecraft:diamond 29',/Given/);
      await cmd('minecraft:kill '+blue,/Killed/);
      await cmd('fkctl pause '+nonceFor()+' '+ck,/FK_CHECKPOINT_REJECTED/);
      const ack=await cmd('fkctl pause '+nonce+' '+ck,new RegExp('FK_CHECKPOINT_PAUSED id='+ck+' generation=1 elapsed=\\d+'));
      const repeated=await cmd('fkctl pause '+nonce+' '+ck,new RegExp('FK_CHECKPOINT_PAUSED id='+ck+' generation=1 elapsed=\\d+'));
      assert.equal(ack,repeated);
      await cmd('fkctl pause '+nonce+' '+crypto.randomUUID(),/FK_CHECKPOINT_REJECTED/);
      say(bots[0],'fk resume');await msg(bots[0],'commande refusee');
      const status=await cmd('fkctl status '+nonce,commandState);
      assert.match(status,/state=PAUSED/);
      assert.equal(status.match(/elapsed=\d+/)[0],ack.match(/elapsed=\d+/)[0]);
      return {aPos,bPos};
    });
   });
   if(isBase){proofs.push(first.result);break;}
   const source=j(run,version+'-snapshot-source'),archive=j(run,version+'-world-archive'),target=j(run,version+'-snapshot-restored'), identity=a.cfg.gameCode+'_GENERATION_1'; await fs.mkdir(source); const worlds=['world','world_nether','world_the_end']; for(const w of worlds)await fs.cp(j(a.dir,w),j(source,w),{recursive:true,errorOnExist:true,force:false});
   const manifest=await makeManifest(source,identity);
   await restore(source,archive,{identity,sha256:manifest.sha256});await restore(archive,target,{identity,sha256:manifest.sha256});
   const originalPlayer=JSON.parse(manifest.json).records.find(x=>x.path.endsWith('playerdata/'+uuidOf(name)+'.dat'));assert.ok(originalPlayer?.size>128);
   const sealed=j(run,version+'-sealed');
   await fs.mkdir(sealed);
   const pfile=a.cfg.gameCode+'-'+ck+'.pause.json';
   const provisional=JSON.parse(await fs.readFile(j(a.dir,'checkpoint',pfile),'utf8')).state;
   assert.equal(provisional.generation,1);assert.equal(provisional.status,'PAUSED');assert.ok(provisional.elapsedSeconds>0);
   const stats=JSON.parse(provisional.stats), deceased=stats.players.find(x=>x.uuid===uuidOf(blue));assert.equal(deceased.deaths,1);
   const java8='C:/Program Files/Java/jre1.8.0_503/bin/java.exe';
   execFileSync(java8,['-cp',gameJar,'shop.arcadialife.fk.platform.LegacySeal',j(a.dir,'game.json'),j(a.dir,'checkpoint'),sealed,ck,'1',manifest.sha256],{cwd:run,env,windowsHide:true,stdio:'inherit'});
   await fs.copyFile(j(sealed,pfile),j(b.dir,'checkpoint',pfile));
   const markerDoc={id:ck,gameCode:a.cfg.gameCode,generation:1,version,map:a.cfg.map.id,identity,sha256:manifest.sha256,pauseSha256:await sha(j(sealed,pfile)),targetGeneration:2,nonce:rn};
   const marker=j(b.dir,'checkpoint/restore-receipt.json');await fs.writeFile(marker,JSON.stringify(markerDoc),{flag:'wx'});
   const markerSha=await sha(marker), elapsed=provisional.elapsedSeconds;
   // Negative checks are run before any fixture process is admitted. Checking the marker class does not start a listener.
   execFileSync(java8,['-cp',gameJar,'shop.arcadialife.fk.platform.LegacySeal','--check-negatives',j(b.dir,'game.json'),j(b.dir,'checkpoint'),markerSha,rn,'2','0'],{cwd:run,env,windowsHide:true,stdio:'inherit'});
   assert.equal((await makeManifest(target,identity)).sha256,manifest.sha256); for(const w of worlds){const expected=await makeManifest(j(target,w),identity);await restore(j(target,w),j(b.dir,w),{identity,sha256:expected.sha256});}
   const claimPath=j(run,'legacy-claim-'+version+'.sqlite'), registry=new RestoreClaims(claimPath);
   const lineage={game:a.cfg.gameCode,checkpoint:ck,source:1,sealed:markerDoc.pauseSha256};
   const req={...lineage,target:2,slot:'fk-1'};
   assert.equal(registry.register(lineage),'REGISTERED');
   const claim=registry.reserve(req);assert.ok(claim);
   assert.equal(registry.reserve({...req,target:3,slot:'fk-2'}),null);
   let second;
   try{second=await server(b,rn,2,0,markerSha,async(cmd,wait,out)=>{
    assert.match(out(),new RegExp('FK_CHECKPOINT_RESTORED generation=1 target=2 elapsed='+elapsed+' statsSequence=1 statsSha256='+createHash('sha256').update(provisional.stats).digest('hex')));
    assert.match(out(),/FK_BINDING_READY/);assert.doesNotMatch(out(),/FK_NOT_READY/);
    if(version==='1.7.10')assert.match(out(),/FK_COMPAT17_READY/);
    return await withBots(version,wait,async(bots,say,msg)=>{
      await cmd('minecraft:testforblock '+first.result.aPos+' minecraft:gold_block',/Successfully found/);
      await cmd('minecraft:testforblock '+first.result.bPos+' minecraft:chest -1 {Items:[{Slot:0b,id:"minecraft:paper",Count:37b}]}',/Successfully found/);
      const inventory=await bots[0].wait(diamondStack);
      const before=await cmd('fkctl status '+rn,commandState);assert.match(before,new RegExp('state=PAUSED elapsed='+elapsed+'$'));
      say(bots[1],'fk resume');await msg(bots[1],'commande refusee');
      say(bots[0],'fk resume');await msg(bots[0],'commande acceptee');
      await wait(/FK_EVENT state=RUNNING/);await sleep(1250);
      const moved=await cmd('fkctl status '+rn,commandState);assert.match(moved,/state=RUNNING/);
      assert.ok(Number(moved.match(/elapsed=(\d+)/)[1])>elapsed);
      return {inventoryPacket:inventory.id,elapsedAfter:Number(moved.match(/elapsed=(\d+)/)[1])};
    });
   });
   assert.equal(registry.settle(claim,'ACCEPTED'),'ACCEPTED');
   }catch(e){if(registry.state(claim.target)==='RESERVED')registry.settle(claim,'UNCERTAIN');throw e;}
   finally{registry.close();}
   const replay=execFileSync(process.execPath,[j(home,'verify.mjs'),'--verify-consumed',claimPath,JSON.stringify(req)],{cwd:run,env,windowsHide:true,encoding:'utf8'}).trim();
   assert.match(replay,/PASS fresh supervisor/);
   assert.notEqual(first.pid,second.pid);
   assert.equal((await makeManifest(source,identity)).sha256,manifest.sha256);
   assert.equal((await makeManifest(archive,identity)).sha256,manifest.sha256);
   proofs.push({version,protocol:version==='1.7.10'?5:47,pids:[first.pid,second.pid],elapsedBefore:elapsed,...second.result,worldDigest:manifest.sha256,stoneWitness:'gold + chest containing 37 paper',playerFile:originalPlayer,checkpointSha256:markerDoc.pauseSha256,preservedLogicalDeaths:deceased.deaths,negativeChecks:true,replay});
   console.log('PASS '+version+' exact resume candidate and native world/inventory');
  }
 },true);
}finally{
 await fs.writeFile(j(run,'proof.partial.json'),JSON.stringify({isBase,pluginSha,proofs},null,2));
}
assert.equal(proofs.length,isBase?1:2);
await fs.writeFile(j(run,'receipt.json'),JSON.stringify({isBase,pluginSha,proofs,portsReleased:true,scope:'private native Panda with Velocity synthetic clients; controlled pause and restart, not live deployment'},null,2));console.log(JSON.stringify({run,proofs}));
