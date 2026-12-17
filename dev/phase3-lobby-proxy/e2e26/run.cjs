'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root='C:/MinecraftFK',home=__dirname, join=path.join, snap=join(root,'phase1'), dl=join(root,'downloads');
const IP='127.0.0.1',ports={velocity:35861,paper:35862,panda:35863};
const java=join(root,'runtime/jdk-25/bin/java.exe'),java8='C:/Program Files (x86)/Common Files/Oracle/Java/java8path/java.exe';
const players={5:'ArcFKBot7',47:'ArcFKBot8',777:'ArcFKBot26',guest:'ArcFKGuest'}, modes={'26.3':777};
const via=['ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'];
const controller=join(root,'dev/phase3-integration/tools/loopback-recipe26.mjs');
const apiPort=30100;
const secrets=Object.fromEntries(['LOBBY','PROXY','GAME'].map(role=>[role,'SYNTHETIC_'+crypto.randomBytes(24).toString('hex')]));
const fixture=join(home,'build/proxy-fixture.jar'), lobbyJar=join(home,'build/lobby-fixture.jar'), slotJar=join(home,'build/slot-fixture.jar');
const hashes={proxy:'FE730BCE3FB25CDF8E279615B17CD358647B5278D6EB836A0016DB9D2A0DB02F',lobby:'5B241A3DFADACD26998B617E72C69E18A263209A8FF980793DE79F4F55460F5D',slot:'433F4C2B78CF963C34600937F33EC746E3B77407B5BF8E71FEFE8C424A9E98EB'};
const checksum=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase();
function validate(){
  check();
  assert.equal(checksum(fixture),hashes.proxy);assert.equal(checksum(lobbyJar),hashes.lobby);assert.equal(checksum(slotJar),hashes.slot);
  const x=JSON.parse(require('node:child_process').execFileSync(process.execPath,[controller,'--print-fixture'],{windowsHide:true,encoding:'utf8'}));
  const [red,ally,blue,guest]=Object.values(players);
  assert.deepEqual(x,{gameCode:'FKCONTROL26',version:'26.3',slot:'fk-1',durationMs:15000,host:uuidOf(red),
     players:[red,ally,blue].map((n,i)=>({...profile(n),team:i===2?'blue':'red'})),guest:profile(guest),listener:'127.0.0.1:30100'});
  console.log('PASS frozen JAR hashes + fixture manifest independently matched, host',x.host);
  return x;
}
function envFor(role){
  const env={};
  for(const key of ['SystemRoot','windir','ComSpec','PATHEXT','Path','PATH','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','ProgramFiles','ProgramData'])
    if(process.env[key])env[key]=process.env[key];
  if(role==='controller')for(const [k,v] of Object.entries(secrets))env['FK_RECIPE_'+k+'_TOKEN']=v;
  if(role==='paper')env.ARCADIA_LOBBY_BEARER=secrets.LOBBY;
  if(role==='velocity')env.ARCADIA_PROXY_BEARER=secrets.PROXY;
  return env;
}
let api,lines=[],problem=false;
const timeline=[];
async function ctrl(cmd,phase,events){
  if(cmd)api.stdin.write(cmd+'\n');
  for(let i=0;i<100&&!requestedStop;i++){
    if(problem||api.exitCode!==null||api.signalCode)throw Error('API fixture stopped early');
    if(!lines.length){await sleep(50);continue;}
    const r=lines.shift();
    assert.equal(r.kind,cmd?'STATE':'LISTENING','API refused '+cmd);assert.equal(r.generation,1);
    assert.equal(r.slot,'fk-1');assert.equal(r.gameCode,'FKCONTROL26');
    if(!cmd){assert.equal(r.host,IP);assert.equal(r.port,apiPort);}
    else {
      assert.equal(r.phase,phase);assert.equal(r.free,phase==='ENDED');
      assert.deepEqual(r.events.map(e=>e.kind+':'+e.sequence),events);
    }
    timeline.push({command:cmd||'listen',...r});
    console.log('CONTROL',cmd||'listen',r.phase||r.port,'gen',r.generation);
    return;
  }
  throw Error('API timeout '+cmd);
}
async function startControl(base){
  api=spawn(process.execPath,['--max-old-space-size=192',controller,'--controlled-recipe'],{cwd:base,env:envFor('controller'),windowsHide:true,stdio:['pipe','pipe','pipe']});
  api.stdin.on('error',()=>{problem=true});api.stderr.on('data',()=>{});api.on('error',()=>{problem=true});
  require('node:readline').createInterface({input:api.stdout}).on('line',line=>{try{lines.push(JSON.parse(line));}catch{problem=true;}});
  await ctrl(null);
  const code=await new Promise((ok,fail)=>{
    const req=require('node:http').get({host:IP,port:apiPort,path:'/healthz',timeout:2000,agent:false},r=>{r.resume();ok(r.statusCode)});
    req.on('timeout',()=>req.destroy());req.on('error',fail);
  });assert.equal(code,204);console.log('PASS real /healthz 204, PID',api.pid);
}
async function closeApi(){
  if(!api)return;
  if(api.exitCode===null&&!api.signalCode){api.stdin.end('close\n');for(let i=0;i<60&&api.exitCode===null&&!api.signalCode;i++)await sleep(100);}
  if(api.exitCode===null&&!api.signalCode){api.kill();await sleep(600);}
  console.log('controller exit',api.exitCode);if(api.exitCode!==0)process.exitCode=1;
}
const isAlive=p=>Number.isSafeInteger(p.pid)&&p.exitCode===null&&!p.signalCode;
function byName(name){const p=[...active].find(([,n])=>n===name)?.[0];assert.ok(p&&isAlive(p),'missing owned process '+name);return p;}
function safeArchive(base,panda){
   const boundary=fs.realpathSync(join(home,'work'));
   assert.equal(path.dirname(fs.realpathSync(base)),boundary);assert.equal(fs.realpathSync(panda),join(fs.realpathSync(base),'panda'));
   const dir=join(base,'archive-FKCONTROL26-g1');fs.mkdirSync(dir);
   const archive={name:path.basename(dir),files:0,bytes:0,worlds:[]};
   const inventory={};
   function copyTree(src,dest){
      const stat=fs.lstatSync(src);assert.ok(!stat.isSymbolicLink(),'link in disposable world');
      if(stat.isDirectory()){fs.mkdirSync(dest);for(const n of fs.readdirSync(src))copyTree(join(src,n),join(dest,n));return;}
      assert.ok(stat.isFile());copy(src,dest);
      const h=checksum(dest);assert.equal(h,checksum(src));
      inventory[path.relative(dir,dest).replaceAll('\\','/')]=h;archive.files++;archive.bytes+=stat.size;
   }
   for(const name of ['world','world_nether','world_the_end']){
      if(!fs.existsSync(join(panda,name)))continue;
      copyTree(join(panda,name),join(dir,name));archive.worlds.push(name);
   }
   assert.ok(inventory['world/level.dat']);assert.ok(archive.bytes>0);
   const manifest=join(dir,'SHA256.json');write(manifest,JSON.stringify(inventory,null,2));archive.manifest=checksum(manifest);
   return archive;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const token='FkPrivate'+crypto.randomBytes(6).toString('hex');
let requestedStop=false;
process.on('SIGINT',()=>{requestedStop=true}); process.on('SIGTERM',()=>{requestedStop=true});

function varint(n){const a=[];do{const b=n&127;n>>>=7;a.push(n?b|128:b)}while(n);return Buffer.from(a);}
function decode(buf,start=0){let n=0;for(let i=0;i<5;i++){if(start>=buf.length)return null;const v=buf[start++];n|=(v&127)<<(7*i);if(!(v&128))return [n,start];}throw Error('VarInt overflow');}
function str(s){const b=Buffer.from(s,'utf8');return Buffer.concat([varint(b.length),b]);}
function readString(buf){const d=decode(buf);if(!d||d[0]<0||d[0]>32767||d[0]+d[1]>buf.length)throw Error('Invalid protocol string');return buf.subarray(d[1],d[0]+d[1]).toString('utf8');}
function packet(id,payload=Buffer.alloc(0)){const b=Buffer.concat([varint(id),payload]);return Buffer.concat([varint(b.length),b]);}
function handshake(port,protocol,state){return packet(0,Buffer.concat([varint(protocol),str(IP),Buffer.from([port>>8,port&255]),varint(state)]));}
function uuidOf(name){const b=crypto.createHash('md5').update('OfflinePlayer:'+name).digest();b[6]=(b[6]&15)|48;b[8]=(b[8]&63)|128;return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');}
function release(version){assert.ok(Object.hasOwn(modes,version),'Required client 26.3');return modes[version];}
function profile(name){assert.ok(Object.values(players).includes(name));return {name,uuid:uuidOf(name)};}

class Peer {
  constructor(port,protocol){
    this.privateIn=[];this.tags={};this.rows={};this.scores=[];this.protocol=protocol;this.buffer=Buffer.alloc(0);this.items=[];this.error=null;this.play=false;this.modernStage='login';this.configPasses=0;this.socket=net.createConnection({host:IP,port});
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
    while(Date.now()<until&&!requestedStop){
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

function selfTest(){
  for(const n of [0,5,47,127,128,255,25565,32767,2097151,2147483647])assert.equal(decode(varint(n))[0],n);
  assert.equal(readString(str('salut')),'salut');
  assert.equal(readString(str('�le')),'�le');
  assert.equal(profile(players[777]).uuid[14],'3');
  assert.notEqual(profile(players[777]).uuid,profile(players[47]).uuid);
  assert.throws(()=>profile('RealPlayer'));
  assert.throws(()=>release('1.7.10'));
  for(const v of Object.values(modes)){
    const h=handshake(ports.velocity,v,2);assert.equal(decode(h,2)[0],v);assert.equal(h.at(-1),2);
  }
  console.log('PASS local packet/profile checks; no network');
}
const files=[java,java8,fixture,...['velocity-4.4.1-1.jar','paper-26.3-277.jar','pandaspigot-227.jar',...via].map(x=>join(dl,x)),...['plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar','plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar','servers/lobby/config/paper-global.yml'].map(x=>join(snap,x))];
function check(){
  for(const f of files)assert.ok(fs.statSync(f).isFile(),f);
  assert.ok(os.freemem()>7*1073741824,'At least 7 GiB RAM free for this isolated receipt');
  const st=fs.statfsSync(home);assert.ok(st.bavail*st.bsize>4*1073741824,'Need 4 GiB disk free');
  console.log('PASS files/resources; '+(os.freemem()/1073741824).toFixed(1)+' GiB RAM free; no socket or server opened');
}
function write(f,txt){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,txt,{flag:'wx'});}
function copy(f,d){fs.mkdirSync(path.dirname(d),{recursive:true});fs.copyFileSync(f,d,fs.constants.COPYFILE_EXCL);}
function raw(f){return fs.readFileSync(f,'utf8');}
async function available(port){await new Promise((ok,fail)=>{const s=net.createServer();s.once('error',fail);s.listen(port,IP,()=>s.close(ok));});}
function status(port,v){return new Promise(async(ok,fail)=>{
    const peer=new Peer(port,v);
    try{await peer.open(port,1);peer.send(0);const a=await peer.wait(x=>x.id===0,4000);const data=JSON.parse(readString(a.payload));assert.ok(data.version&&data.description);ok(data.version.protocol);}
    catch(e){fail(e);}finally{peer.close();}
});}
const active=new Map();
async function launch(name,dir,bin,memory,jar,params=[]){
  const filename=join(dir,'cmd.log'),fd=fs.openSync(filename,'wx');
  const vm=spawn(bin,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx'+memory+'m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true',...params,'-jar',join(dl,jar),...(name==='velocity'?[]:['nogui'])],
     {cwd:dir,env:envFor(name),stdio:['pipe',fd,fd],windowsHide:true});
  fs.closeSync(fd);
  active.set(vm,name);vm.stdin.on('error',()=>{});
  vm.on('error',e=>{console.error(name,e.message);requestedStop=true});
  const end=Date.now()+180000;
  while(Date.now()<end&&!requestedStop){
    await sleep(600);const log=raw(filename);
    if(/\bDone \(/.test(log)){
      if(name==='velocity'){assert.match(log,/Listening on \/127\.0\.0\.1:35861/);assert.match(log,/Loaded plugin arcadiaedgefixture/i);}
      else{assert.match(log,/Starting Minecraft server on 127\.0\.0\.1:/i);assert.match(log,/Enabling ArcadiaGuard/i);}
      console.log(name,'Done; PID',vm.pid);
      return filename;
    }
    if(vm.exitCode!==null||vm.signalCode!==null)break;
  }
  throw Error(name+' did not start; inspect its disposable cmd.log');
}
async function stop(only=null){
  for(const [vm,name] of [...active].reverse()){
    if(only&&only!==name)continue; if(vm.pid&&vm.exitCode===null&&!vm.signalCode){
      vm.stdin.write(name==='velocity'?'shutdown\n':'stop\n');
      for(let i=0;i<100&&vm.exitCode===null&&!vm.signalCode;i++)await sleep(250);
      if(vm.exitCode===null&&!vm.signalCode){vm.kill();await sleep(700);}
    }
    console.log(name,'exit',vm.exitCode,vm.signalCode);
    if(vm.exitCode!==0)process.exitCode=1; if(!isAlive(vm))active.delete(vm);
  }
}
function config(dir,port,versions,modern){
  write(join(dir,'server.properties'),['server-ip=127.0.0.1','server-port='+port,'online-mode=false','white-list=true',
  'enforce-whitelist=true','enable-rcon=false','enable-query=false','max-players=3','network-compression-threshold=-1',
  'generate-structures=false','view-distance=4','simulation-distance=3','spawn-protection=16','level-type='+(port===ports.panda?(modern?'minecraft:flat':'FLAT'):(modern?'minecraft:normal':'DEFAULT')),
  'difficulty='+(modern?'peaceful':'0'),'gamemode='+(modern?'survival':'0'),'enforce-secure-profile=false','management-server-enabled=false'].join('\n')+'\n');
  write(join(dir,'eula.txt'),'eula=true\n');
  write(join(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
  write(join(dir,'whitelist.json'),JSON.stringify(Object.values(players).map(profile)));
  write(join(dir,'plugins/bStats/config.yml'),'enabled: false\n');
  if(modern)copy(join(snap,'servers/lobby/config/paper-global.yml'),join(dir,'config/paper-global.yml'));
  copy(join(snap,'plugins/arcadia-guard',modern?'modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar':'legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),join(dir,'plugins/ArcadiaGuard.jar'));
  for(const f of versions)copy(join(dl,f),join(dir,'plugins',f));
  assert.deepEqual(raw(join(dir,'server.properties')).match(/^server-ip.*$/gm),['server-ip=127.0.0.1']);
}
async function waitLine(file,from,pred,timeout=19000){
  const end=Date.now()+timeout;
  while(Date.now()<end&&!requestedStop){
    const s=raw(file).slice(from);
    if(pred(s))return s;await sleep(125);
  }
  throw Error('Timed out waiting for receipt in '+path.basename(path.dirname(file)));
}
let completed;
async function trial(version){
  assert.equal(version,'26.3');
  const v=release(version),manifest=validate();
  for(const port of [...Object.values(ports),apiPort])await available(port);
  fs.mkdirSync(join(home,'work'),{recursive:true});
  const base=fs.mkdtempSync(join(home,'work/fk-test-'));
  const paper=join(base,'paper'),panda=join(base,'panda'),proxy=join(base,'velocity');
  console.log('Fixture workspace',path.basename(base));
  config(paper,ports.paper,via,true);config(panda,ports.panda,[],true);
  copy(lobbyJar,join(paper,'plugins/ArcadiaLobby.jar'));
  copy(slotJar,join(panda,'plugins/ArcadiaFK.jar'));
  const g=JSON.parse(raw(join(root,'dev/phase2-config-stats/fixtures/game.example.json')));
  const [red,ally,blue,guest]=Object.values(players);
  assert.equal(g.api.url,'http://127.0.0.1:30100');assert.equal(g.paid,false);
  g.api.token=secrets.GAME;g.gameCode=manifest.gameCode;g.version=version;g.mode17=false;g.host=manifest.host;
  g.teams[0].members=[g.host,uuidOf(ally)];g.teams[1].members=[uuidOf(blue)];
  Object.assign(g.rules,{daySeconds:2,maxSeconds:15,pvpDay:2,netherDay:3,assaultDay:4,endDay:6,captureSeconds:3});
  Object.assign(g.teams[1].base,{x:0,y:-60,z:0});
  write(join(panda,'game.json'),JSON.stringify(g));
  assert.equal(checksum(join(panda,'plugins/ArcadiaFK.jar')),hashes.slot);
  assert.equal(checksum(join(paper,'plugins/ArcadiaLobby.jar')),hashes.lobby);
  const key=join(proxy,'forwarding.secret');write(key,crypto.randomBytes(32).toString('hex'));
  write(join(proxy,'plugins/bStats/config.txt'),'enabled=false\n');
  const cfg=join(proxy,'velocity.toml');
  write(cfg,raw(join(snap,'servers/velocity/velocity.toml'))
    .replace('bind = "127.0.0.1:25565"','bind = "127.0.0.1:'+ports.velocity+'"').replace('online-mode = true','online-mode = false')
    .replace(':30000"',':'+ports.paper+'"').replace(':30001"',':'+ports.panda+'"').replace(/^fk-2 = .*\n/gm,'')
    .replace('[advanced]','[advanced]\ncompression-threshold = -1\nlog-player-connections = true'));
  assert.deepEqual(raw(cfg).match(/^\s*bind.*$/gm),['bind = "127.0.0.1:35861"']);
  assert.match(raw(cfg),/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);
  assert.match(raw(cfg),/^online-mode = false$/m);assert.doesNotMatch(raw(cfg),/^fk-2/m);
  copy(fixture,join(proxy,'plugins/ArcadiaProxy-LoopbackFixture.jar'));
  assert.equal(checksum(join(proxy,'plugins/ArcadiaProxy-LoopbackFixture.jar')),hashes.proxy);
  assert.match(raw(cfg),/^fk-1 = "127\.0\.0\.1:35863"$/m);assert.match(raw(cfg),/^lobby = "127\.0\.0\.1:35862"$/m);
  await startControl(base);
  const lc=await launch('paper',paper,java,768,'paper-26.3-277.jar',['-Darcadia.forwarding.file='+key,'-Darcadia.edge.enabled=true']);
  assert.match(raw(lc),/Enabling ArcadiaLobby/);assert.doesNotMatch(raw(lc),/Lobby disabled:|Error occurred while enabling ArcadiaLobby/);
  const pc=await launch('panda',panda,java,768,'paper-26.3-277.jar',['-Darcadia.forwarding.file='+key,'-Darcadia.fixture=true']);
  assert.match(raw(pc),/FK_BINDING_READY/);assert.doesNotMatch(raw(pc),/FK_COMPAT17_READY|FK_NOT_READY/);
  const vc=await launch('velocity',proxy,java,384,'velocity-4.4.1-1.jar',['-Darcadia.edge.enabled=true']);
  const pids={api:api.pid,slot:byName('panda').pid,lobby:byName('paper').pid,proxy:byName('velocity').pid};
  const protocols=await Promise.all(Object.values(ports).map(port=>status(port,v)));
  console.log('PASS status proxy / Paper / Paper',protocols);assert.equal(protocols[2],777);
  const waitAck=(s)=>waitLine(pc,0,t=>{if(t.includes('FK_HTTP_FAILED'))throw Error(t.split('\n').find(l=>l.includes('FK_HTTP_FAILED')));return t.includes('FK_HTTP_ACK '+s);});
  await waitAck('READY 1');await waitLine(pc,0,t=>t.includes('FK_EVENT state=WAITING'));
  const first=['ready:1'],started=[...first,'started:2'],end=[...started,'stats:3','ended:4'];
  byName('panda');await ctrl('ready','READY',first);
  const guestDirect=new Peer(ports.panda,v);
  try{
    await guestDirect.open(ports.panda,2);guestDirect.send(0,Buffer.concat([str(guest),Buffer.from(uuidOf(guest).replace(/-/g,''),'hex')]));
    const reply=await guestDirect.wait(x=>[0,1,2,3].includes(x.id),5000);
    assert.equal(reply.id,0,'Direct join must be refused');assert.ok(readString(reply.payload).length);
    assert.ok(!raw(pc).split('\n').some(l=>l.includes(guest)&&l.includes('logged in with entity id')));
    console.log('PASS direct guest non-forwarded: login refusal packet');
  }finally{guestDirect.close();}
  const bots=[],send=(b,m)=>b.protocol===777?b.send(0x07,str(m)):b.send(1,str('/'+m));
  async function msg(b,m,t=11500){
    try{return await b.wait(x=>x.id===(b.protocol===777?0x7c:2)&&x.payload.includes(Buffer.from(m)),t);}
    catch(e){throw Error('Missing message '+m+' on '+b.protocol+' : '+e.message);}
  }
  async function login(name,protocol){
    const bot=new Peer(ports.velocity,protocol);bots.push(bot);
    const lo=raw(lc).length,po=raw(vc).length;
    await bot.login(ports.velocity,name);
    await waitLine(lc,lo,t=>t.includes(name)&&t.includes('logged in with entity id'));
    await waitLine(vc,po,t=>t.includes(name+' -> lobby has connected'));
    await msg(bot,'Ouvrir mon menu');
    return bot;
  }
  try{
    for(const [name,protocol,expected] of [[red,5,'Cette partie se joue en 26.3'],[guest,777,'Aucune place ne t']]){
      const slotOff=raw(pc).length,vcOff=raw(vc).length;
      const b=await login(name,protocol);
      await msg(b,protocol===5?'Rejoindre ma partie':'Compte non lie');
      send(b,'arcjoin fk-1');await msg(b,expected);await sleep(600);
      assert.ok(!raw(pc).slice(slotOff).includes(name)&&!raw(vc).slice(vcOff).includes('-> fk-1 has connected'));
      b.close();bots.pop();console.log('PASS cannot enter fk-1:',name,'protocol',protocol,expected);
      await sleep(4500);
    }
    const names=[red,ally,blue];
    for(const name of names){
      if(bots.length>0)await sleep(4500);
      const b=await login(name,777);
      const card=await msg(b,'Rejoindre ma partie');assert.ok(card.payload.includes(Buffer.from('FKCONTROL26')));
      if(name===red){
        b.items.length=0;send(b,'arcadia');const open=await b.wait(x=>x.id===0x3c);
        assert.ok(open.payload.includes(Buffer.from('Fallen Kingdoms')));
        const items=await b.wait(x=>x.id===0x12&&decode(x.payload)[0]===decode(open.payload)[0]&&x.payload.includes(Buffer.from('Rejoindre ma partie')));
        assert.ok(items.payload.length>20);
        b.send(0x13,varint(decode(open.payload)[0]));console.log('PASS real inventory open + join item received');await sleep(500);
      }
      const slotOff=raw(pc).length,vcOff=raw(vc).length;
      b.items.length=0;send(b,'arcjoin fk-1');
      await waitLine(pc,slotOff,t=>t.includes(name)&&t.includes('logged in with entity id'));
      await waitLine(vc,vcOff,t=>t.includes(name+' -> fk-1 has connected'));
      await b.wait(x=>x.id===0x54||x.id===0x32,20000);assert.ok(b.configPasses>=2);console.log('PASS admitted',name);
    }
    await sleep(600);
    byName('panda');await ctrl('host-connected','READY',first);
    send(bots[1],'fk start');await msg(bots[1],'commande refusee');
    assert.doesNotMatch(raw(pc),/FK_ATTESTED_HOST|FK_EVENT state=RUNNING/);
    const po=raw(pc).length;
    send(bots[0],'fk start');await msg(bots[0],'commande acceptee');
    await waitLine(pc,po,t=>t.includes('FK_EVENT state=RUNNING')&&t.includes('FK_ATTESTED_HOST '+manifest.host+' START'));
    await waitAck('STARTED 2');byName('panda');await ctrl('host-start','RUNNING',started);
    const lobbyOff=raw(lc).length,vcOff=raw(vc).length;
    const slot=byName('panda');
    slot.stdin.write('minecraft:tp '+blue+' 6.5 -60 0.5\nminecraft:tp '+ally+' 7.5 -60 0.5\nminecraft:tp '+red+' 0.5 -60 0.5\n');
    await waitLine(pc,po,t=>t.includes('FK_EVENT state=FINISHED'),22000);
    const logs=raw(pc);
    assert.ok(logs.includes('reason=CAPTURE winner=red'));assert.doesNotMatch(logs,/FK_BINDING_FAULT|generated an exception|Could not pass event/);
    for(const b of bots)await msg(b,'Fin CAPTURE / Vainqueur : red');
    await waitAck('STATS 3');await waitAck('ENDED 4');byName('panda');await ctrl('game-end','ARCHIVING',end);
    for(let i=0;i<names.length;i++){
      await waitLine(vc,vcOff,t=>t.includes(names[i]+' -> lobby has connected'));
      await waitLine(lc,lobbyOff,t=>t.split('\n').some(l=>l.includes(names[i])&&l.includes('logged in with entity id')));
      await msg(bots[i],'Ouvrir mon menu');assert.ok(bots[i].configPasses>=3);assert.ok(!bots[i].error);
    }
    console.log('PASS red victory + 3 automatic lobby transfers');
    send(bots[0],'arcjoin fk-1');await msg(bots[0],'Aucune place ne t');
    await stop('panda');assert.equal(slot.exitCode,0);await available(ports.panda);
    const archive=safeArchive(base,panda);console.log('PASS world archive',archive.files,archive.bytes);
    await ctrl('archived','CLEANING',end);
    // Retire the entire stopped one-use directory; never delete existing user or test files.
    assert.equal(fs.realpathSync(panda),join(fs.realpathSync(base),'panda'));
    const retired=join(base,'retired-panda-g1');assert.ok(!fs.existsSync(retired));
    fs.renameSync(panda,retired);assert.ok(!fs.existsSync(panda));await available(ports.panda);
    await ctrl('cleaned','ENDED',end);
    completed={base,doc:{hashes,version,pids,fixture:path.basename(base),protocols,health:204,timeline,archive,
      directDenied:true,guestDenied:true,wrongVersionDenied:true,allAdmitted:names,menuInventory:'Rejoindre ma partie',nonHostDenied:true,
      hostAccepted:manifest.host,win:'CAPTURE red',allReturned:names,configPasses:bots.map(b=>b.configPasses),afterFinishDenied:true,worldTeleportsByConsole:true,
      slotLog:logs.split('\n').filter(l=>/FK_EVENT|FK_HTTP_ACK|FK_ATTESTED_HOST|Teleported ArcFKBot/.test(l)),
      proxyLog:raw(vc).split('\n').filter(l=>/ArcFKBot[0-9]+ -> (lobby|fk-1) has connected/.test(l))}};
  }finally{bots.forEach(b=>b.close());}
}
async function run(){
  try{await trial(process.argv[4]);}finally{try{await stop();}finally{await closeApi();}}
  assert.ok(completed&&!process.exitCode);
  for(const port of [...Object.values(ports),apiPort])await available(port);
  const {base,doc}=completed;
  doc.allRecipeChildrenExited=true;doc.portsReleased=true;
  const proof=JSON.stringify(doc,null,2);assert.ok(!proof.includes('SYNTHETIC_'));write(join(base,'proof.json'),proof);
  console.log('PASS isolated 26.3 proof',path.basename(base),'all child processes exited cleanly and ports released');
}
if(process.argv[2]==='--self-test'){selfTest();validate();}
else if(process.argv[2]==='--run-isolated'&&process.argv[3]==='--eula-reviewed'&&process.argv[4]==='26.3')run().catch(e=>{process.exitCode=1;console.error(String(e.stack).replace(/SYNTHETIC_[A-Za-z0-9_-]+/g,'[hidden]'))});
else{console.error('Expected --self-test or --run-isolated --eula-reviewed 26.3');process.exitCode=2;}
