'use strict'
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawn}=require('node:child_process')
const join=path.join,root='C:/MinecraftFK',IP='127.0.0.1',port=35912,proof=join(root,'dev/phase2-platform/proofs/03-equipes/ArcadiaFK-Legacy-QA-0.2.0-dev.jar'),token='MapLoopbackQAOnly',requestedStop=false
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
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
      if(!this.play||[0,1,2,7,8,64].includes(id)){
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


const world=join(__dirname,'lisiere'),block=require('./Read-Block.cjs')
const read=f=>fs.readFileSync(f,'utf8')
function hash(f){return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')}
const originals=['level.dat',...fs.readdirSync(join(world,'region')).map(f=>'region/'+f)].map(f=>[f,hash(join(world,f))])
const red='FKLisiereRed',blue='FKLisiereBlue'
const cfg=JSON.parse(read(join(root,'dev/phase2-config-stats/fixtures/game.example.json')))
cfg.map={id:'lisiere',world:'lisiere',borderRadius:600};cfg.host=uuidOf(red);cfg.teams[0].members=[cfg.host];cfg.teams[1].members=[uuidOf(blue)]
Object.assign(cfg.rules,{daySeconds:3,maxSeconds:45,pvpDay:2,netherDay:3,assaultDay:4,endDay:8,captureSeconds:4})
Object.assign(cfg.teams[0].base,{x:-280,y:68,z:-280,radius:12});Object.assign(cfg.teams[1].base,{x:280,y:77,z:-280,radius:12})
const dir=fs.mkdtempSync(join(__dirname,'bot-lisiere-'))
const put=(f,s)=>fs.writeFileSync(join(dir,f),s)
fs.mkdirSync(join(dir,'plugins'));fs.mkdirSync(join(dir,'lisiere/region'),{recursive:true})
for(const [f] of originals)fs.copyFileSync(join(world,f),join(dir,'lisiere',f))
assert.equal(hash(proof),'8b8c5327db48a44bcd17d991fec711c7f6238a77734d7bb46ad845147e4848a8')
fs.copyFileSync(proof,join(dir,'plugins/ArcadiaFK.jar'))
for(const f of ['spigot.yml','paper.yml'])put(f,read(join(__dirname,f)).replaceAll('verbose: true','verbose: false').replaceAll('keep-spawn-loaded: true','keep-spawn-loaded: false'))
put('eula.txt',read(join(__dirname,'eula.txt')))
put('game.json',JSON.stringify(cfg))
put('server.properties',['server-ip=127.0.0.1','server-port='+port,'online-mode=false','white-list=true','enforce-whitelist=true','enable-rcon=false','enable-query=false','max-players=2','network-compression-threshold=-1','level-name=lisiere','level-seed=2339247','generate-structures=false','view-distance=3','spawn-protection=0','difficulty=0','allow-nether=false'].join('\n'))
put('whitelist.json',JSON.stringify([red,blue].map(name=>({name,uuid:uuidOf(name)}))))
fs.mkdirSync(join(dir,'plugins/bStats'));put('plugins/bStats/config.yml','enabled: false\n')
const logPath=join(dir,'receipt.log')
const peers=[]
let vm
async function watch(fn,ms=20000){for(let i=Date.now();Date.now()-i<ms;){const v=fn();if(v)return v;if(vm?.exitCode!=null)throw Error('JVM exited early; '+logPath);await sleep(100)}throw Error('Evidence timeout; '+logPath)}
const cmd=(s)=>vm.stdin.write(s+'\n')
const chat=(p,s)=>p.send(1,str(s))
;(async()=>{try{
 await new Promise((ok,fail)=>{const s=net.createServer();s.once('error',fail);s.listen(port,IP,()=>s.close(ok))})
 const fd=fs.openSync(logPath,'wx')
 vm=spawn('C:/Program Files (x86)/Common Files/Oracle/Java/java8path/java.exe',['-XX:+UseSerialGC','-Xms192m','-Xmx768m','-Dterminal.jline=false','-Dterminal.ansi=false','-jar',join(__dirname,'cache/patched_1.8.8.jar'),'nogui'],{cwd:dir,stdio:['pipe',fd,fd],windowsHide:true})
 fs.closeSync(fd)
 vm.on('error',e=>console.error(e));vm.stdin.on('error',()=>{})
 await watch(()=>read(logPath).includes('Done ('),40000)
 assert.match(read(logPath),/127\.0\.0\.1:35912/)
 for(const n of [red,blue]){
   const p=new Peer(port,47);peers.push(p);await p.login(port,n)
   const {payload}=await p.wait(x=>x.id===8&&x.payload.length>=33)
   const pos=[0,8,16].map(k=>payload.readDoubleBE(k))
   assert(pos.every(Number.isFinite)&&pos[1]>=64&&pos[1]<=92&&Math.abs(pos[0])<40&&Math.abs(pos[2])<40,JSON.stringify(pos))
   const [x,y,z]=pos.map(Math.floor); const occupied=[block(world,x,y-1,z),block(world,x,y,z),block(world,x,y+1,z)]; assert(occupied[0]>0 && ![8,9,10,11].includes(occupied[0]) && occupied[1]===0 && occupied[2]===0,JSON.stringify({pos,occupied})); const logLine=read(logPath).split('\n').find(x=>x.includes(n+'[/127.')&&x.includes('['))
   assert.match(logLine||'',/\[lisiere\]/i)
   console.log('SPAWN wire position '+JSON.stringify(pos)+' named world lisiere; solid floor and two air blocks verified against copied source')
 }
 chat(peers[1],'/fk start');await peers[1].wait(x=>x.id===2&&x.payload.includes(Buffer.from('commande refusee')))
 chat(peers[0],'/fk start');await peers[0].wait(x=>x.id===2&&x.payload.includes(Buffer.from('commande acceptee')))
 await watch(()=>peers.every(p=>p.scores.includes('Assaut')),18000)
 cmd('minecraft:tp '+blue+' 290.5 77 -280.5')
 cmd('minecraft:tp '+red+' 280.5 77 -279.5')
 await watch(()=>peers.every(p=>p.scores.includes('Rouges WIN')&&p.scores.includes('Bleus OUT')),15000)
 console.log('CAPTURE wire receipts: Rouges WIN/Bleus OUT both peers; coordinates from Lisiere map')
 }finally{
  for(const p of peers)p.close()
  if(vm?.pid){cmd('stop');for(let i=0;i<80&&vm.exitCode===null;i++)await sleep(100);if(vm.exitCode===null){vm.kill();for(let i=0;i<30&&vm.exitCode===null&&vm.signalCode===null;i++)await sleep(100)};assert.equal(vm.exitCode,0,'native JVM not confirmed clean exit')}
  for(const [f,h] of originals)assert.equal(hash(join(world,f)),h,'original '+f)
  console.log(dir)
 }
})().catch(e=>{console.error(e);process.exitCode=1})

