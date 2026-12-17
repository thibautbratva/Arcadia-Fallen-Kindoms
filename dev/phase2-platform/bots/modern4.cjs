'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const root='C:/MinecraftFK',home=__dirname, join=path.join, snap=join(root,'phase1'), dl=join(root,'downloads');
const IP='127.0.0.1',ports={velocity:35861,paper:35862,panda:35863};
const java=join(root,'runtime/jdk-25/bin/java.exe'),java8='C:/Program Files (x86)/Common Files/Oracle/Java/java8path/java.exe';
const players={5:'ArcFKBot7',47:'ArcFKBot8',777:'ArcFKBot26'}, modes={'26.3':777};
const via=['ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'];
const fixture=join(home,'three/build/ArcadiaProxy-LoopbackFixture.jar');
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
        if([0x32,0x54,0x7c].includes(id)||payload.includes(Buffer.from('ArcadiaFK')))this.items.push({id,payload});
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
     {cwd:dir,stdio:['pipe',fd,fd],windowsHide:true});
  fs.closeSync(fd);
  active.set(vm,name);vm.stdin.on('error',()=>{});
  vm.on('error',e=>{console.error(name,e.message);requestedStop=true});
  const end=Date.now()+180000;
  while(Date.now()<end&&!requestedStop){
    await sleep(600);const log=raw(filename);
    if(/\bDone \(/.test(log)){
      if(name==='velocity'){assert.match(log,/Listening on \/127\.0\.0\.1:35861/);assert.match(log,/Loaded plugin arcadiabotfixture/i);}
      else{assert.match(log,/Starting Minecraft server on 127\.0\.0\.1:/i);assert.match(log,/Enabling ArcadiaGuard/i);}
      console.log(name,'Done; PID',vm.pid);
      return filename;
    }
    if(vm.exitCode!==null||vm.signalCode!==null)break;
  }
  throw Error(name+' did not start; inspect its disposable cmd.log');
}
async function stop(){
  for(const [vm,name] of [...active].reverse()){
    if(vm.pid&&vm.exitCode===null&&!vm.signalCode){
      vm.stdin.write(name==='velocity'?'shutdown\n':'stop\n');
      for(let i=0;i<40&&vm.exitCode===null&&!vm.signalCode;i++)await sleep(250);
      if(vm.exitCode===null&&!vm.signalCode){vm.kill();await sleep(700);}
    }
    console.log(name,'exit',vm.exitCode,vm.signalCode);
    if(vm.exitCode!==0)process.exitCode=1;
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
async function trial(version){
  const v=release(version),wrong=47;
  check();
  for(const port of Object.values(ports))await available(port);
  fs.mkdirSync(join(home,'work'),{recursive:true});
  const base=fs.mkdtempSync(join(home,'work/'+version+'-'));
  const paper=join(base,'paper'),panda=join(base,'panda'),proxy=join(base,'velocity');
  console.log('Fixture workspace',path.basename(base));
  config(paper,ports.paper,via,true);config(panda,ports.panda,via,true);
  const g=JSON.parse(raw(join(root,'dev/phase2-config-stats/fixtures/game.example.json')));
  const [red,blue,ally]=Object.values(players);console.log('Whitelisted profiles:',red,blue,ally);
  g.version=version;g.mode17=version==='1.7.10';g.host=uuidOf(red);g.teams[0].members=[g.host,uuidOf(ally)];g.teams[1].members=[uuidOf(blue)];
  const height=v===777?-60:4;
  Object.assign(g.rules,{daySeconds:3,maxSeconds:32,pvpDay:2,netherDay:3,assaultDay:4,endDay:6,captureSeconds:4});
  Object.assign(g.teams[1].base,{x:0,y:height,z:0});
  write(join(panda,'game.json'),JSON.stringify(g));
  copy(join(home,'../proofs/03-equipes/ArcadiaFK-Modern-QA-0.2.0-dev.jar'),join(panda,'plugins/ArcadiaFK.jar'));
  const digest=crypto.createHash('sha256').update(fs.readFileSync(join(panda,'plugins/ArcadiaFK.jar'))).digest('hex').toUpperCase();
  assert.equal(digest,'4C4B21968C22C82C8330480621F76529F941F3C0C57B11BCFD96E29E21253AE0');console.log('QA JAR',digest);
  const key=join(proxy,'forwarding.secret');write(key,crypto.randomBytes(32).toString('hex'));
  const cfg=join(proxy,'velocity.toml');
  write(cfg,raw(join(snap,'servers/velocity/velocity.toml'))
    .replace('bind = "127.0.0.1:25565"','bind = "127.0.0.1:'+ports.velocity+'"').replace('online-mode = true','online-mode = false')
    .replace(':30000"',':'+ports.paper+'"').replace(':30001"',':'+ports.panda+'"').replace(/^fk-2 = .*\n/gm,'')
    .replace('[advanced]','[advanced]\ncompression-threshold = -1\nlog-player-connections = true'));
  assert.deepEqual(raw(cfg).match(/^\s*bind.*$/gm),['bind = "127.0.0.1:35861"']);
  assert.match(raw(cfg),/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);
  assert.match(raw(cfg),/^online-mode = false$/m);assert.doesNotMatch(raw(cfg),/^fk-2/m);
  copy(fixture,join(proxy,'plugins/ArcadiaProxy-LoopbackFixture.jar'));
  write(join(proxy,'plugins/bStats/config.txt'),'enabled=false\n');
  const lc=await launch('paper',paper,java,768,'paper-26.3-277.jar',['-Darcadia.forwarding.file='+key]);
  const pc=await launch('panda',panda,java,768,'paper-26.3-277.jar',['-Darcadia.forwarding.file='+key]);
  if(!raw(pc).includes('FK_BINDING_READY'))throw Error('slot did not enable FK, inspect plugin log');
  assert.equal(raw(pc).includes('FK_COMPAT17_READY'),v===5);console.log('compat17 registered:',v===5);
  const acl=join(proxy,'arcadia.qa.json');
  write(acl,JSON.stringify({expiresAt:new Date(Date.now()+8*60000).toISOString(),players:Object.values(players).map(uuidOf),slots:{'fk-1':version}}));
  const vc=await launch('velocity',proxy,java,384,'velocity-4.4.1-1.jar',['-Darcadia.qa.slots.file='+acl]);
  console.log('Status received proxy / lobby Paper / slot Paper',await status(ports.velocity,v),await status(ports.paper,v),await status(ports.panda,v));
  const bots=[];
  const send=(b,m)=>v===777?b.send(0x07,str(m)):b.send(1,str('/'+m));
  const msg=(b,m,t=10000)=>b.wait(x=>(v===777||x.id===2)&&x.payload.includes(Buffer.from(m)),t);
  try{
    for(const name of [red,blue,ally]){
      if(bots.length>0)await sleep(4500);
      const bot=new Peer(ports.velocity,v);bots.push(bot);
      const paperOff=raw(lc).length, proxyOff=raw(vc).length, pandaOff=raw(pc).length;
      await bot.login(ports.velocity,name);
      await waitLine(lc,paperOff,s=>s.includes(name)&&s.includes('logged in with entity id'));
      await waitLine(vc,proxyOff,s=>s.includes(name+' -> lobby has connected'));
      await sleep(500);
      bot.items.length=0;
      send(bot,'fkqa fk-1');
      await waitLine(pc,pandaOff,s=>s.includes(name)&&s.includes('logged in with entity id'));
      await waitLine(vc,proxyOff,s=>s.includes(name+' -> fk-1 has connected'));
      await bot.wait(x=>v===777?(x.id===0x54||x.id===0x32):(x.id===7||x.id===8),20000);
      if(v===777)assert.ok(bot.configPasses>=2);
      console.log(name,v,'entered lobby then fk-1, client transfer packet confirmed');
    }
    await sleep(850);
    send(bots[0],'fk team '+token);
    await sleep(850);
    console.log('Private chat packets (host, enemy, ally)',bots.map(b=>b.privateIn));
    assert.deepEqual(bots.map(b=>b.privateIn.length),[1,0,1],'private delivery mismatch');
    send(bots[1],'fk start');await msg(bots[1],'commande refusee');
    console.log('PASS non-host start denied, client message received');
    send(bots[0],'fk start');await msg(bots[0],'commande acceptee');
    await waitLine(pc,0,s=>s.includes('FK_EVENT state=RUNNING'));
    console.log('PASS host start, client acceptance and running on slot');
    const slot=[...active].find(([vm,name])=>name==='panda')[0];
    if(v!==777){
      const xy=raw(pc).match(/logged in with entity id \d+ at \(\[world\](-?[.\d]+), ([-.\d]+), ([-.\d]+)/);
      if(!xy)throw new Error('missing spawn coordinates');
      const x=Math.floor(Number(xy[1])),y=Math.floor(Number(xy[2])),z=Math.floor(Number(xy[3])),off=raw(pc).length;
      slot.stdin.write('minecraft:summon Rabbit '+x+' '+y+' '+z+' {CustomName:"FKAuditRabbit"}\nminecraft:summon Cow '+x+' '+y+' '+z+' {CustomName:"FKAuditCow"}\n');
      await sleep(600);
      slot.stdin.write('minecraft:testfor @e[name=FKAuditRabbit]\nminecraft:testfor @e[name=FKAuditCow]\n');
      await sleep(400);
      console.log(raw(pc).slice(off).split('\n').filter(l=>/summon|FKAudit|match the selector|entity found|entity could/.test(l)).join('\n'));
    }
    slot.stdin.write('minecraft:tp '+blue+' 6.5 '+height+' 0.5\nminecraft:tp '+red+' 0.5 '+height+' 0.5\n');

    await waitLine(pc,0,s=>s.includes('FK_EVENT state=FINISHED'),45000);
    const logs=raw(pc);console.log(logs.split('\n').filter(l=>l.includes('FK_EVENT')||l.includes('FK_SPECTATOR')).join('\n'));
    assert.ok(logs.includes('reason=CAPTURE winner=red'),'expected red victory by capture');
    assert.ok(!logs.includes('FK_BINDING_FAULT'),'binding fault');
    for(const b of bots)await msg(b,'Fin CAPTURE / Vainqueur : red');
    console.log('PASS 3 clients received CAPTURE / red',version);
    await sleep(600);
    const rows=bots.map(x=>x.rows);
    const privatePackets=bots.map(b=>b.privateIn),tags=bots.map(b=>b.tags);
    console.log('Team tags',JSON.stringify(tags));
    assert.deepEqual(privatePackets.map(ids=>ids.length),[1,0,1]);
    for(const ids of [privatePackets[0],privatePackets[2]])assert.equal(ids[0],v===777?124:2);
    console.log('PASS token received exactly once by host and ally; not seen by opponent through final state');
    const evidence={digest,version,rows,privatePackets,tags,scoreboard:bots.map(x=>x.scores),fixture:path.basename(base),nonHostDenied:true,hostAccepted:true,allReceivedRedWin:true,
      events:logs.split('\n').filter(l=>l.includes('FK_EVENT')||l.includes('FK_SPECTATOR')||l.includes('FK_COMPAT17_READY')||l.includes('Teleported ArcFKBot'))};
    write(join(base,'proof.json'),JSON.stringify(evidence,null,2));
    console.log('Packets',JSON.stringify(rows));console.log('Rows',JSON.stringify(bots[0].scores));
    assert.ok(logs.includes(v===5?'FK_SPECTATOR mode=ADVENTURE allowFlight=true':'FK_SPECTATOR mode=SPECTATOR allowFlight=true'));
    for(const row of rows)for(const word of ['Reste 00:','Equipes','Assaut','Rouges WIN','Bleus OUT'])assert.ok(word in row,'missing '+word);
    assert.ok(!logs.includes('Could not pass event')&&!logs.includes('generated an exception'));
    console.log('PASS 3 clients received countdown, teams, assault and final status');
  }finally{bots.forEach(b=>b.close());}
}
if(process.argv[2]==='--self-test')selfTest();
else if(process.argv[2]==='--check')check();
else if(process.argv[2]==='--run-isolated'&&process.argv[3]==='--eula-reviewed'){
  trial(process.argv[4]).catch(e=>{process.exitCode=1;console.error(e.message)}).finally(stop);
}else{console.error('Usage: node loopback-bot.cjs --check | --self-test | --run-isolated --eula-reviewed 26.3');process.exitCode=2;}
