import {DatabaseSync} from 'node:sqlite';
import {SqliteStore} from '../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../phase3-orchestrator/src/orchestrator.mts';
import {RecipeWorker} from '../phase3-integration/src/worker.mjs';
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
const port=30002,ip='127.0.0.1';
const proxyPort=35973,IP=ip,k=crypto.randomBytes(42).toString('hex'),token='CandidateRoster',requestedStop=false,sleep=ms=>new Promise(r=>setTimeout(r,ms));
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



import {SqliteRecipeRepository} from '../phase3-integration/src/repository.mjs';
import {createWindowsLegacyDispatch} from './legacy-dispatch.mjs';
assert.deepEqual(process.argv.slice(2),['--isolated']);
const version=process.env.FK_SMOKE17==='1'?'1.7.10':'1.8.9', protocol=version==='1.7.10'?5:47;
const b=j(dev,'phase3-integration/build');await fs.mkdir(b,{recursive:true});
for(const p of [port,proxyPort]){
 const x=net.createServer();x.listen({host:'127.0.0.1',port:p,exclusive:true});await once(x,'listening');await new Promise((ok,no)=>x.close(e=>e?no(e):ok()));
}
const dir=await fs.mkdtemp(j(b,'recipe-legacy-real-')), proxyPath=j(dir,'proxy');
const proof=j(home,'worker-proof-axAGqS',version+'-original');
const cfg=JSON.parse(await fs.readFile(j(proof,'game.json'),'utf8')), roster=JSON.parse(await fs.readFile(j(proof,'whitelist.json'),'utf8'));
const java8='C:/Program Files/Java/jre1.8.0_503/bin/java.exe', java25Path=j(root,'runtime/jdk-25/bin/java.exe');
const template=j(dir,'templates','fk-base',version), world=j(dir,'templates','maps',version,cfg.map.id);
const level=j(dev,'phase3-map-validation/lisiere');
for(const sub of [proxyPath,j(template,'plugins'),world,j(dir,'secrets')])await fs.mkdir(sub,{recursive:true});
await fs.copyFile(j(level,'level.dat'),j(world,'level.dat'));
await fs.cp(j(level,'region'),j(world,'region'),{recursive:true});
await fs.copyFile(j(root,'downloads/pandaspigot-227.jar'),j(template,'server.jar'));
for(const name of ['eula.txt','spigot.yml'])await fs.copyFile(j(proof,name),j(template,name));
for(const pl of ['ArcadiaFK.jar','ArcadiaGuard.jar'])await fs.copyFile(j(proof,'plugins',pl),j(template,'plugins',pl));
if(version==='1.7.10'){
 for(const n of Object.keys(via))await fs.copyFile(j(root,'downloads',n),j(template,'plugins',n));
 const runtime=j(dir,'runtime');await fs.mkdir(runtime);await fs.symlink(j(root,'runtime','jdk-25'),j(runtime,'jdk-25'),'junction');
}
await fs.writeFile(j(dir,'secrets','forwarding.secret'),k);
await fs.writeFile(j(proxyPath,'forwarding.secret'),k);
await fs.mkdir(j(proxyPath,'plugins/bStats'),{recursive:true});await fs.writeFile(j(proxyPath,'plugins/bStats/config.txt'),'enabled=false\n');
const velocity=(await fs.readFile(j(root,'phase1/servers/velocity/velocity.toml'),'utf8')).replace(/\r/g,'').replace(':25565"',':'+proxyPort+'"').replace('online-mode = true','online-mode = false').replace('force-key-authentication = true','force-key-authentication = false').replace(/^lobby = .*\n|^fk-2 = .*\n/gm,'').replace(':30001"',':'+port+'"').replace('try = ["lobby"]','try = ["fk-1"]').replace('[advanced]','[advanced]\ncompression-threshold = -1\nlogin-ratelimit = 0');
assert.match(velocity,/^bind = "127\.0\.0\.1:35973"$/m);
await fs.writeFile(j(proxyPath,'velocity.toml'),velocity);
const db=new DatabaseSync(j(dir,'orchestrator.sqlite'));const clock=Date.now;let repo, target, proxy, proxyExit, proxyLog='';
const q=new Orchestrator(new SqliteStore(db),clock,uuid=>repo.linked(uuid));repo=new SqliteRecipeRepository(db,{queue:q,modernProtocol:777});
const reserves=[1,2,3].map(i=>'20000000-0000-4000-8000-00000000000'+i), reserve=reserves[0];
[...roster.map(x=>x.uuid),...reserves].forEach((uuid,i)=>db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(uuid,(12345678901234567n+BigInt(i)).toString()));
const p=[];
try{
 target=await createWindowsLegacyDispatch({db,queue:q,repo,root:dir,clock,java8Path:java8,freeMiB:Math.floor(os.freemem()/1024**2),pandaCache:patched,configFor:()=>cfg,profilesFor:()=>roster,
   archive:async(plan,stop)=>({kind:'ARCHIVED',lease:plan.lease,verified:stop.verified===true})});
 const w=new RecipeWorker(q,target);const flow=[];
 q.book({code:'FKRESERVE',host:reserve,players:reserves,paid:false,version,map:cfg.map.id,durationMs:95000});const reserved=q.tryAssign();assert.equal(reserved.slot,'fk-1');
 q.book({code:cfg.gameCode,host:cfg.host,players:roster.map(x=>x.uuid),paid:true,version,map:cfg.map.id,durationMs:cfg.rules.maxSeconds*1000});const a=q.tryAssign();assert.equal(a.slot,'fk-2');
 const pump=async x=>{const got=await w.pump(a.slot);assert.equal(got,x);flow.push(got);};
 const ready=async ()=>{for(let i=0;i<70;i++){const m=await w.pump(a.slot);if(m==='READY'){flow.push(m);return;}assert.equal(m,'STARTING');await sleep(800);}throw Error('real supervisor ready timeout');};
 proxy=spawn(java25Path,['-Xms64m','-Xmx384m','-Djava.net.preferIPv4Stack=true','-jar',j(root,'downloads/velocity-4.4.1-1.jar')],{cwd:proxyPath,windowsHide:true,stdio:'pipe'});proxyExit=once(proxy,'exit');
 proxy.stdout.on('data',b=>proxyLog+=b);proxy.stderr.on('data',b=>proxyLog+=b);
 for(let i=0;i<200&&!proxyLog.includes('Listening on /127.0.0.1:'+proxyPort);i++)await sleep(100);assert.match(proxyLog,/Listening on \/127\.0\.0\.1:35973/);
 await pump('PREPARED');await pump('STARTING');await ready();
 q.join(a,cfg.host);q.start(a,cfg.host);
 const connect=async()=>{for(const row of roster){const c=new Peer(proxyPort,protocol);p.push(c);await c.login(proxyPort,row.name);}};
 const chat=(person,cmd,word)=>{person.send(1,str('/fk '+cmd));return person.wait(x=>x.id===2&&x.payload.includes(Buffer.from(word)));};
 await connect();const host=roster.findIndex(x=>x.uuid===cfg.host);
 await chat(p[host],'start','commande acceptee');await sleep(2300);
 for(const c of p.splice(0))c.close();
 q.pause(a,cfg.host);
 for(const key of ['CHECKPOINTED','ARCHIVED','CLEANED'])await pump(key);
 const artifact=q.game(cfg.gameCode).checkpoint;assert.ok(artifact);
 const info=await target.inspectLegacyCheckpoint(artifact);assert.equal(info.generation,a.generation);assert.equal(info.version,version);
 q.resume(cfg.gameCode,cfg.host);const next=q.tryAssign();assert.equal(next.slot,a.slot);assert.ok(next.generation>a.generation);
 await pump('PREPARED');await pump('STARTING');await ready();await connect();
 await chat(p[host],'resume','commande acceptee');await p[host].wait(x=>x.id===2&&x.payload.includes(Buffer.from('RUNNING')));
 q.join(next,cfg.host);q.start(next,cfg.host);assert.equal(q.game(cfg.gameCode).phase,'RUNNING');
 for(const c of p.splice(0))c.close();
 q.finish(next,cfg.host);for(const key of ['ARCHIVED','CLEANED'])await pump(key);
 const receipt={version,protocol,source:a.generation,resume:next.generation,flow,archive:artifact,sha256:info.sha256,stage:dir};
 await fs.writeFile(j(dir,'composed-smoke.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}finally{
 for(const c of p)c.close();
 if(target){await target.shutdownOwnedChildren();target.closeLegacyResumePort();}
 if(proxy){if(proxy.exitCode===null)proxy.stdin.write('shutdown\n');assert.equal((await proxyExit)[0],0);}
 db.close();
}