// External test for one named Java account; no firewall changes.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process'),crypto=require('node:crypto'),os=require('node:os'),assert=require('node:assert/strict');
const home=path.resolve(__dirname,'..'),source='C:\\MinecraftFK',join=path.join, IP='127.0.0.1', PUBLIC='141.94.98.217';
const java=join(source,'runtime/jdk-25/bin/java.exe'), downloads=join(source,'downloads');
let base,proxy,paper,requestedStop=false;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{requestedStop=true});
function stopRequested(){return requestedStop||(base&&fs.existsSync(join(base,'stop.request')))}
const a=25565,b=35842;
const gib=1073741824;
const files=[
  java,
  ...['velocity-4.4.1-1.jar','paper-26.3-277.jar','ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'].map(f=>join(downloads,f)),
  ...['servers/velocity/velocity.toml','servers/lobby/server.properties','servers/lobby/spigot.yml',
      'servers/lobby/config/paper-global.yml','plugins/arcadia-proxy/build/libs/ArcadiaProxy-0.1.0.jar',
      'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'].map(f=>join(home,f))
];
function preflight(){
  assert.ok(Object.values(os.networkInterfaces()).flat().some(n=>n.family==='IPv4'&&n.address===PUBLIC&&!n.internal),'Authorized machine IPv4 missing');
  for(const f of files){assert.ok(fs.statSync(f).isFile(),'Invalid artifact '+path.basename(f))}
  const disk=fs.statfsSync(home), ram=os.freemem();
  assert.ok(disk.bavail*disk.bsize>=4*gib,'4 GiB available disk required');
  assert.ok(ram>=5*gib,'5 GiB free RAM required (two servers + margin; client on personal PC)');
  console.log(`Available: ${(ram/gib).toFixed(1)} GiB RAM, ${(disk.bavail*disk.bsize/gib).toFixed(1)} GiB disk`);
}
function loginObserved(proxyLog,paperLog,expected){
  // Correlate a new proxy session, a backend connection to lobby, and Paper join for the same player.
  // Never emit names, addresses, identifiers or raw lines.
  const proxyPlayers=new Set(Array.from(proxyLog.matchAll(/\[connected player\]\s+([A-Za-z0-9_]{3,16})\s+\([^\r\n)]*\)\s+has connected\b/gi),m=>m[1]));
  const routed=new Set(Array.from(proxyLog.matchAll(/\[server connection\]\s+([A-Za-z0-9_]{3,16})\s*->\s*lobby\s+has connected\b/gi),m=>m[1]));
  for(const m of paperLog.matchAll(/(?:^|:\s+)([A-Za-z0-9_]{3,16})\[[^\r\n\]]*\]\s+logged in with entity id\s+\d+\b/gm)) {
    if(proxyPlayers.has(m[1])&&routed.has(m[1])&&(!expected||expected.toLowerCase()===m[1].toLowerCase()))return true;
  }
  return false;
}
function profile(p,name){
  assert.match(name,/^[a-zA-Z0-9_]{3,16}$/,'Exact Java gamer name required');
  assert.ok(p&&typeof p.name==='string'&&typeof p.id==='string'&&/^[a-f0-9]{32}$/i.test(p.id)&&p.name.toLowerCase()===name.toLowerCase(),'Mojang profile mismatch');
  const id=p.id.toLowerCase();
  return {uuid:id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5'),name:p.name};
}
async function resolveProfile(name){
  assert.match(name,/^[a-zA-Z0-9_]{3,16}$/,'Exact Java gamer name required');
  const request=async u=>{
    const r=await fetch(u,{signal:AbortSignal.timeout(8000),redirect:'error',headers:{accept:'application/json'}});
    if(!r.ok||r.status===204)throw Error('Profile lookup HTTP '+r.status);
    const raw=await r.text();
    if(raw.length>4096)throw Error('Invalid profile response');
    return profile(JSON.parse(raw),name);
  };
  try{return await request('https://api.minecraftservices.com/minecraft/profile/lookup/name/'+encodeURIComponent(name));}
  catch(e1){
    try{return await request('https://api.mojang.com/users/profiles/minecraft/'+encodeURIComponent(name));}
    catch(e2){throw Error('Official profile lookup failed; no server started ('+e1.message+' / '+e2.message+')');}
  }
}
function selfTest(){
  const joined='[04:00:00 INFO]: [connected player] SamplePlayer (/127.0.0.1:53217) has connected';
  const routed='[04:00:01 INFO]: [server connection] SamplePlayer -> lobby has connected';
  const logged='[04:00:02 INFO]: SamplePlayer[/127.0.0.1:53217] logged in with entity id 1 at (world)';
  for(const [v,p,want] of [[joined+'\n'+routed,logged,true],[joined,logged,false],
    [routed,logged,false],[joined+'\n'+routed,logged.replace('SamplePlayer','OtherPlayer'),false],
    [joined+'\n'+routed.replace('lobby','fk-1'),logged,false],[joined+'\n'+routed,logged.replace('logged in','disconnected'),false]])
    assert.equal(loginObserved(v,p),want);
  assert.equal(loginObserved(joined+'\n'+routed,logged,'OtherPlayer'),false);
  assert.equal(loginObserved(joined+'\n'+routed,logged,'sampleplayer'),true);
  const x={name:'SamplePlayer',id:'bc7f38c6d1424fb993bfef098b421f74'};
  assert.deepEqual(profile(x,'sampleplayer'),{name:'SamplePlayer',uuid:'bc7f38c6-d142-4fb9-93bf-ef098b421f74'});
  for(const [bad,name] of [[x,'OtherPlayer'],[{...x,id:'not-a-uuid'},'SamplePlayer'],[x,'SamplePlayer/insert'],[null,'SamplePlayer']])assert.throws(()=>profile(bad,name));
  console.log('PASS 13 synthetic checks (correlation and profile validation); not a Minecraft login');
}
async function waitForLogin(expected){
  const timeout=600, pv=join(proxy,'smoke.log'), pp=join(paper,'smoke.log');
  const offsets=[fs.statSync(pv).size,fs.statSync(pp).size];
  function since(f,i){const bytes=fs.readFileSync(f); return bytes.subarray(offsets[i]).toString('utf8')}
  console.log(`READY 141.94.98.217:${a} (Java 26.3, ${timeout}s; identify expected tester in chat)`);
  const deadline=Date.now()+timeout*1000;
  let reported=false;
  while(Date.now()<deadline&&!stopRequested()){
    await sleep(900);
    for(const [child,{name}] of running)if(child.exitCode!==null||child.signalCode!==null)throw Error(name+' has stopped before login');
    if(!reported&&loginObserved(since(pv,0),since(pp,1),expected)){
      reported=true;
      console.log('PASS expected Java account reached Paper via authenticated proxy; lobby visual still unconfirmed');
    }
  }
  if(!reported&&!stopRequested())throw Error('No correlated authenticated login to lobby within 600s. Status checks alone do not count.');
  console.log('Public lease ended. Shutting down only launched servers.');
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function write(f,s){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s,{flag:'wx'});}
function copy(f,d){fs.mkdirSync(path.dirname(d),{recursive:true});fs.copyFileSync(f,d,fs.constants.COPYFILE_EXCL);}
function read(f){return fs.readFileSync(f,'utf8');}
function varint(n){const a=[];do{const b=n&127;n>>>=7;a.push(n?b|128:b)}while(n);return Buffer.from(a);}
function decode(buf,start){let n=0;for(let i=0;i<5;i++){if(start>=buf.length)return null;const v=buf[start++];n|=(v&127)<<(7*i);if(!(v&128))return [n,start];}throw Error('VarInt overflow');}
function status(port,host){return new Promise((ok,fail)=>{
    const s=net.connect({port,host});
    let buf=Buffer.alloc(0);
    s.setTimeout(5000,()=>s.destroy(Error('Status timeout')));s.on('error',fail);s.on('end',()=>fail(Error('No status')));
    s.on('connect',()=>{
        const body=Buffer.concat([varint(0),varint(777),varint(host.length),Buffer.from(host),Buffer.from([port>>8,port&255,1])]);
        s.write(Buffer.concat([varint(body.length),body,Buffer.from([1,0])]));
    });
    s.on('data',chunk=>{
        try{
            buf=Buffer.concat([buf,chunk]);if(buf.length>524288)throw Error('Too long');
            const total=decode(buf,0);if(!total||buf.length<total[1]+total[0])return;
            const [type,idx]=decode(buf,total[1]);assert.equal(type,0);
            const [len,i]=decode(buf,idx);assert.equal(i+len,total[0]+total[1]);
            const data=JSON.parse(buf.subarray(i,i+len).toString('utf8'));
            assert.equal(typeof data.version.protocol,'number');assert.ok(data.description);
            s.destroy();ok({version:data.version.name,protocol:data.version.protocol});
        }catch(e){s.destroy();fail(e);}
    });
});}
async function available(port,host){await new Promise((ok,fail)=>{const s=net.createServer();s.once('error',fail);s.listen(port,host,()=>s.close(ok));});}
const running=new Map();
async function launch(name,dir,port,host,args){
    const log=join(dir,'smoke.log'),out=fs.openSync(log,'wx');
    const p=spawn(java,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms128m','-Dfile.encoding=UTF-8','-Djava.awt.headless=true','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true',...args],{cwd:dir,stdio:['pipe',out,out],windowsHide:true});
    fs.closeSync(out);running.set(p,{name,dir});
    p.stdin.on('error',()=>{});p.on('error',e=>console.error(name,e.message));
    console.log(name,'PID',p.pid);
    const start=Date.now();
    while(Date.now()-start<125000){
        if(stopRequested()) throw Error('Stop requested, shutting down test');
        await sleep(900);const logs=read(log);
        if(/Done \(/.test(logs)){
            const info=await status(port,host);
            console.log(name,'Done + status',JSON.stringify(info));
            if(name==='Paper'){
                for(const plugin of ['ArcadiaGuard','ViaVersion','ViaBackwards','ViaRewind'])assert.match(logs,new RegExp('Enabling '+plugin,'i'));
                assert.doesNotMatch(logs,/No key layers|Cle proxy absente|Error occurred while enabling/i,'Invalid flat world, key or plugin failed');
            }
            else assert.match(logs,/Loaded plugin arcadiaproxy/i);
            return;
        }
        if(p.exitCode!==null||p.signalCode!==null)throw Error(name+' exited '+p.exitCode);
    }throw Error(name+' startup timeout');
}
async function stop(){
    for(const [p,{name}] of [...running.entries()].reverse()){
        if(p.exitCode===null&&!p.signalCode&&p.pid){
            p.stdin.write(name==='Paper'?'stop\n':'shutdown\n');
            for(let i=0;i<50&&p.exitCode===null&&!p.signalCode;i++)await sleep(500);
            if(p.exitCode===null&&!p.signalCode){p.kill();await sleep(1000);}
        }
        console.log(name,'exit',p.exitCode,p.signalCode);
        if(p.exitCode!==0)process.exitCode=1;
    }
}
async function main(name){
    preflight();
    const allowed=await resolveProfile(name);
    if(stopRequested())return;
    await available(a,PUBLIC);await available(b,IP);
    fs.mkdirSync(join(home,'work'),{recursive:true});
    base=fs.mkdtempSync(join(home,'work/login-public-'));
    proxy=join(base,'velocity'); paper=join(base,'lobby');
    console.log('Isolated profile',path.basename(base),'; request stop via work/'+path.basename(base)+'/stop.request');
    const toml=read(join(home,'servers/velocity/velocity.toml')).replace('bind = "127.0.0.1:25565"','bind = "'+PUBLIC+':'+a+'"').replace(':30000"',':'+b+'"').replace(/^fk-[12] = .*\n/gm,'').replace('[advanced]','[advanced]\nlog-player-connections = true');
    const props=read(join(home,'servers/lobby/server.properties')).replace('server-port=30000','server-port='+b).replace('gamemode=adventure','gamemode=survival').replace(/^\s*(white-list|enforce-whitelist)\s*=.*$/gm,'')+'\nwhite-list=true\nenforce-whitelist=true\nlevel-type=minecraft:normal\ngenerate-structures=false\nmanagement-server-enabled=false\n';
    const cfg=join(proxy,'velocity.toml'),pcfg=join(paper,'server.properties');
    write(cfg,toml);write(pcfg,props);
    for(const f of ['spigot.yml','config/paper-global.yml'])copy(join(home,'servers/lobby',f),join(paper,f));
    const key=join(proxy,'forwarding.secret');write(key,crypto.randomBytes(32).toString('hex'));
    copy(join(home,'plugins/arcadia-proxy/build/libs/ArcadiaProxy-0.1.0.jar'),join(proxy,'plugins/ArcadiaProxy.jar'));
    copy(join(home,'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),join(paper,'plugins/ArcadiaGuard.jar'));
    for(const f of ['ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'])copy(join(downloads,f),join(paper,'plugins',f));
    const white=join(paper,'whitelist.json');write(white,JSON.stringify([allowed],null,2)+'\n');
    assert.deepEqual(JSON.parse(read(white)),[allowed]);
    write(join(paper,'eula.txt'),'eula=true\n');
    write(join(paper,'plugins/bStats/config.yml'),'enabled: false\n');
    const vc=read(cfg),pp=read(pcfg);
    assert.deepEqual(vc.match(/^\s*bind\s*=.*$/gm)?.map(s=>s.trim()),['bind = "'+PUBLIC+':25565"']);
    assert.deepEqual(vc.match(/^online-mode.*$/gm),['online-mode = true']);
    assert.doesNotMatch(vc,/^fk-\d\s*=/m);
    assert.match(vc,/^lobby = "127.0.0.1:35842"$/m);assert.match(vc,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);
    assert.deepEqual(pp.match(/^server-ip.*$/gm),['server-ip=127.0.0.1']);
    assert.deepEqual(pp.match(/^server-port.*$/gm),['server-port=35842']);
    for(const key of ['white-list','enforce-whitelist'])assert.deepEqual(pp.split(/\r?\n/).filter(line=>line.startsWith(key+'=')),[key+'=true']);
    for(const key of ['enable-query','enable-rcon','management-server-enabled'])assert.ok(pp.includes(key+'=false'));
    console.log('Preflight: Velocity 141.94.98.217:25565 online-mode; Paper 127.0.0.1:35842; no firewall changes by runner');
    await launch('Paper',paper,b,IP,['-Xmx1024m','-Darcadia.forwarding.file='+key,'-jar',join(downloads,'paper-26.3-277.jar'),'--nogui']);
    await launch('Velocity',proxy,a,PUBLIC,['-Xmx512m','-jar',join(downloads,'velocity-4.4.1-1.jar')]);
    await waitForLogin(allowed.name);
}
switch(process.argv[2]){
 case '--check':preflight();console.log('PASS read-only preflight; no process or socket started');break;
 case '--self-test':selfTest();break;
 case '--lookup': resolveProfile(process.argv[3]||'').then(()=>console.log('PASS matching canonical official Java profile; UUID withheld')).catch(e=>{process.exitCode=1;console.error(e.message)});break;
 case '--run-public-login':
  if(process.argv[3]!=='--isolated-eula-reviewed')throw Error('EULA confirmation required for the temporary Paper server');
  if(!process.argv[4])throw Error('Expected Java username is mandatory');
  main(process.argv[4]).catch(e=>{process.exitCode=1;console.error(e.message)}).finally(stop);break;
 default:console.log('Usage: node login.cjs --check | --self-test | --lookup PseudoJava | --run-public-login --isolated-eula-reviewed PseudoJava');process.exitCode=2;
}
