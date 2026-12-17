// Phase 1 legacy receipt; interactive authenticated tester only. No firewall changes.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process'),crypto=require('node:crypto'),os=require('node:os'),assert=require('node:assert/strict');
const home=__dirname,source='C:\\MinecraftFK', snapshot=path.join(source,'phase1'),join=path.join, IP='127.0.0.1', PUBLIC='141.94.98.217';
const java=join(source,'runtime/jdk-25/bin/java.exe'), java8='C:\\Program Files (x86)\\Common Files\\Oracle\\Java\\java8path\\java.exe', downloads=join(source,'downloads');
const via=['ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'];
const versions={'1.7.10':{protocol:5,via:true,bin:java},'1.8.9':{protocol:47,via:false,bin:java8}};
const routeJar=join(source,'dev/route-slots/build/ArcadiaProxy-0.1.0.jar');
let base,proxy,paper,panda,expectedProtocol,requestedStop=false;
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{requestedStop=true});
function stopRequested(){return requestedStop||(base&&fs.existsSync(join(base,'stop.request')))}
const a=25565,b=35842,c=35843;
function plan(version,mode){
  assert.ok(Object.hasOwn(versions,version),'Required version is 1.7.10 or 1.8.9');
  assert.ok(mode==='lobby'||mode==='slot','Required mode is lobby or slot');
  return {...versions[version],version,slot:mode==='slot'};
}
const gib=1073741824;
const files=[
  java,
  ...['velocity-4.4.1-1.jar','paper-26.3-277.jar','ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'].map(f=>join(downloads,f)),
  ...['servers/velocity/velocity.toml','servers/lobby/server.properties','servers/lobby/spigot.yml',
      'servers/lobby/config/paper-global.yml','plugins/arcadia-proxy/build/libs/ArcadiaProxy-0.1.0.jar',
      'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'].map(f=>join(snapshot,f)),
  join(source,'dev/recette-versions/build/ArcadiaRecetteVersions.jar')
];
function preflight(spec){
  if(spec.slot){for(const f of [spec.bin,routeJar,join(downloads,'pandaspigot-227.jar'),join(snapshot,'plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar')]){
    assert.ok(fs.statSync(f).isFile(),'Missing slot build prerequisite: '+path.basename(f));
  }}
  assert.ok(Object.values(os.networkInterfaces()).flat().some(n=>n.family==='IPv4'&&n.address===PUBLIC&&!n.internal),'Authorized machine IPv4 missing');
  for(const f of files){assert.ok(fs.statSync(f).isFile(),'Invalid artifact '+path.basename(f))}
  const disk=fs.statfsSync(home), ram=os.freemem();
  assert.ok(disk.bavail*disk.bsize>=4*gib,'4 GiB available disk required');
  const floor=spec.slot?7:5;
  assert.ok(ram>=floor*gib,`${floor} GiB free RAM required`);
  console.log(`Available: ${(ram/gib).toFixed(1)} GiB RAM, ${(disk.bavail*disk.bsize/gib).toFixed(1)} GiB disk`);
}
function loginObserved(proxyLog,paperLog,expected,server='lobby'){
  // Correlate a new proxy session, a backend connection to lobby, and Paper join for the same player.
  // Never emit names, addresses, identifiers or raw lines.
  const proxyPlayers=new Set(Array.from(proxyLog.matchAll(/\[connected player\]\s+([A-Za-z0-9_]{3,16})\s+\([^\r\n)]*\)\s+has connected\b/gi),m=>m[1]));
  const routed=new Set(Array.from(proxyLog.matchAll(/\[server connection\]\s+([A-Za-z0-9_]{3,16})\s*->\s*(lobby|fk-1)\s+has connected\b/gi)).filter(m=>m[2].toLowerCase()===server).map(m=>m[1]));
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
function finalSpawn(log,expected){
  const n=expected.toLowerCase();
  const lines=Array.from(log.matchAll(/([A-Za-z0-9_]{3,16})\[[^\r\n\]]*\]\s+logged in with entity id\s+\d+\s+at\s+\(\[minecraft:overworld\]([^,]+),\s*([^,]+),\s*([^)\r\n]+)\)/g));
  const m=lines.filter(x=>x[1].toLowerCase()===n).at(-1);
  if(!m)return null;
  const xyz=m.slice(2,5).map(Number);
  return xyz.every(Number.isFinite)?xyz:null;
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
  assert.deepEqual(finalSpawn(logged.replace('(world)','([minecraft:overworld]0.5, 68.0, 0.5)'),'sampleplayer'),[0.5,68,0.5]);
  assert.equal(finalSpawn(logged,'SamplePlayer'),null);
  assert.equal(plan('1.7.10','slot').protocol,5);assert.equal(plan('1.8.9','lobby').protocol,47);
  assert.throws(()=>plan('26.3','lobby'));assert.throws(()=>plan('1.8.9','production'));
  assert.ok(loginObserved(joined+'\n'+routed.replace('lobby','fk-1'),logged,'SamplePlayer','fk-1'));
  console.log('PASS 20 synthetic checks (correlation, profile, spawn parser, protocols); not a Minecraft login');
}
async function waitForLogin(expected,spec){
  const timeout=600, pv=join(proxy,'smoke.log'), pp=join(paper,'smoke.log');
  const sp=spec.slot?join(panda,'smoke.log'):null;
  const offsets=[fs.statSync(pv).size,fs.statSync(pp).size,sp?fs.statSync(sp).size:0];
  function since(f,i){const bytes=fs.readFileSync(f); return bytes.subarray(offsets[i]).toString('utf8')}
  console.log(`READY 141.94.98.217:${a} (Java ${spec.version}, protocole ${spec.protocol}, ${timeout}s; identify expected tester in chat)`);
  const deadline=Date.now()+timeout*1000;
  let reported=false, slotReported=false;
  while(Date.now()<deadline&&!stopRequested()){
    await sleep(900);
    for(const [child,{name}] of running)if(child.exitCode!==null||child.signalCode!==null)throw Error(name+' has stopped before login');
    const vRead=since(pv,0);
    const gate=vRead.includes('ARCADIA_EXPECTED_CLIENT_PROTOCOL_'+spec.protocol);
    if(gate&&!reported&&loginObserved(vRead,since(pp,1),expected)){
      reported=true;
      const xyz=finalSpawn(since(pp,1),expected);
      if(xyz&&xyz[1]>0) console.log('OBSERVED expected Java account reached native-overworld spawn at positive Y='+xyz[1]+'; await player visual confirmation');
      else console.log('OBSERVED expected Java account reached Paper; safe spawn not verified ('+(xyz?'Y='+xyz[1]:'no coordinates')+')');
      if(spec.slot)console.log('READY for expected client command /fkqa fk-1 after confirming lobby rendered');
    }
    if(spec.slot&&gate&&reported&&!slotReported&&loginObserved(vRead,since(sp,2),expected,'fk-1')){
      slotReported=true;assert.match(since(sp,2),/LISIERE_FIRST_SPAWN_SAFE y=70/); assert.match(since(sp,2),/\[lisiere\]0\.5, 70\.0, 0\.5/);console.log('OBSERVED authenticated tester in Lisiere at 0.5,70,0.5; client rendering remains to confirm');
    }
  }
  if((!reported||(spec.slot&&!slotReported))&&!stopRequested())throw Error('Expected authenticated route not observed within 600s. Status checks alone do not count.');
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
        const body=Buffer.concat([varint(0),varint(expectedProtocol),varint(host.length),Buffer.from(host),Buffer.from([port>>8,port&255,1])]);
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
async function launch(name,dir,port,host,args,bin=java){
    const log=join(dir,'smoke.log'),out=fs.openSync(log,'wx');
    const p=spawn(bin,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms128m','-Dfile.encoding=UTF-8','-Djava.awt.headless=true','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true',...args],{cwd:dir,stdio:['pipe',out,out],windowsHide:true});
    fs.closeSync(out);running.set(p,{name,dir});
    p.stdin.on('error',()=>{});p.on('error',e=>console.error(name,e.message));
    console.log(name,'PID',p.pid);
    const start=Date.now();
    while(Date.now()-start<180000){
        if(stopRequested()) throw Error('Stop requested, shutting down test');
        await sleep(900);const logs=read(log);
        if(/Done \(/.test(logs)){
            const info=await status(port,host);
            console.log(name,'Done + status',JSON.stringify(info));
            if(name==='Paper'){
                for(const plugin of ['ArcadiaGuard','ViaVersion','ViaBackwards','ViaRewind'])assert.match(logs,new RegExp('Enabling '+plugin,'i'));
                assert.doesNotMatch(logs,/No key layers|Cle proxy absente|Error occurred while enabling/i,'Invalid flat world, key or plugin failed');
            }
            else if(name==='Panda'){
                assert.match(logs,/Enabling ArcadiaGuard/i);
                assert.doesNotMatch(logs,/Error occurred while enabling.*(ArcadiaGuard|Via)|Cle proxy absente/i);
                if(expectedProtocol===5)for(const plugin of via.map(f=>f.split('-')[0]))assert.match(logs,new RegExp('Enabling '+plugin,'i'));
            }
            else {assert.match(logs,/Loaded plugin arcadiaproxy/i);assert.match(logs,/Loaded plugin arcadiarecetteversions/i);}
            return;
        }
        if(p.exitCode!==null||p.signalCode!==null)throw Error(name+' exited '+p.exitCode);
    }throw Error(name+' startup timeout');
}
async function stop(){
    for(const [p,{name}] of [...running.entries()].reverse()){
        if(p.exitCode===null&&!p.signalCode&&p.pid){
            p.stdin.write(name==='Velocity'?'shutdown\n':'stop\n');
            for(let i=0;i<50&&p.exitCode===null&&!p.signalCode;i++)await sleep(500);
            if(p.exitCode===null&&!p.signalCode){p.kill();await sleep(1000);}
        }
        console.log(name,'exit',p.exitCode,p.signalCode);
        if(p.exitCode!==0)process.exitCode=1;
    }
}
async function main(name,spec){
    preflight(spec); expectedProtocol=spec.protocol;
    const allowed=await resolveProfile(name);
    if(stopRequested())return;
    await available(a,PUBLIC);await available(b,IP);if(spec.slot)await available(c,IP);
    fs.mkdirSync(join(home,'work'),{recursive:true});
    base=fs.mkdtempSync(join(home,'work/legacy-'+spec.version+'-'));
    proxy=join(base,'velocity'); paper=join(base,'lobby'); panda=join(base,'fk-1');
    console.log('Isolated profile',path.basename(base),'; request stop via work/'+path.basename(base)+'/stop.request');
    const toml=read(join(snapshot,'servers/velocity/velocity.toml')).replace('bind = "127.0.0.1:25565"','bind = "'+PUBLIC+':'+a+'"').replace(':30000"',':'+b+'"').replace(/^fk-[12] = .*\n/gm,'').replace('try = ["lobby"]',(spec.slot?'fk-1 = "127.0.0.1:35843"\n':'')+'try = ["lobby"]').replace('[advanced]','[advanced]\nlog-player-connections = true');
    const props=read(join(snapshot,'servers/lobby/server.properties')).split(/\r?\n/)
      .filter(line=>!/^\s*(white-list|enforce-whitelist|level-type|generator-settings|level-seed|gamemode|difficulty|force-gamemode|level-name|spawn-protection)\s*=/.test(line))
      .join('\n').replace('server-port=30000','server-port='+b)+
      '\nwhite-list=true\nenforce-whitelist=true\nlevel-name=world\nlevel-type=minecraft:normal\nlevel-seed=\ngamemode=survival\nforce-gamemode=true\ndifficulty=peaceful\nspawn-protection=16\nmanagement-server-enabled=false\n';
    const cfg=join(proxy,'velocity.toml'),pcfg=join(paper,'server.properties');
    write(cfg,toml);write(pcfg,props);
    for(const f of ['spigot.yml','config/paper-global.yml'])copy(join(snapshot,'servers/lobby',f),join(paper,f));
    const key=join(proxy,'forwarding.secret');write(key,crypto.randomBytes(32).toString('hex'));
    copy(spec.slot?routeJar:join(snapshot,'plugins/arcadia-proxy/build/libs/ArcadiaProxy-0.1.0.jar'),join(proxy,'plugins/ArcadiaProxy.jar'));
    copy(join(snapshot,'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),join(paper,'plugins/ArcadiaGuard.jar'));
    for(const f of via)copy(join(downloads,f),join(paper,'plugins',f));
    copy(join(source,'dev/recette-versions/build/ArcadiaRecetteVersions.jar'),join(proxy,'plugins/ArcadiaRecetteVersions.jar'));
    write(join(proxy,'arcadia-recette.properties'),'uuid='+allowed.uuid+'\nprotocol='+spec.protocol+'\n');
    const white=join(paper,'whitelist.json');write(white,JSON.stringify([allowed],null,2)+'\n');
    assert.deepEqual(JSON.parse(read(white)),[allowed]);
    write(join(paper,'eula.txt'),'eula=true\n');
    write(join(paper,'plugins/bStats/config.yml'),'enabled: false\n');
    const vc=read(cfg),pp=read(pcfg);
    assert.deepEqual(vc.match(/^\s*bind\s*=.*$/gm)?.map(s=>s.trim()),['bind = "'+PUBLIC+':25565"']);
    assert.deepEqual(vc.match(/^online-mode.*$/gm),['online-mode = true']);
    if(spec.slot)assert.deepEqual(vc.match(/^fk-\d\s*=.*$/gm),['fk-1 = "127.0.0.1:35843"']);
    else assert.doesNotMatch(vc,/^fk-\d\s*=/m);
    assert.match(vc,/^lobby = "127.0.0.1:35842"$/m);assert.match(vc,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);
    assert.deepEqual(pp.match(/^server-ip.*$/gm),['server-ip=127.0.0.1']);
    assert.deepEqual(pp.match(/^server-port.*$/gm),['server-port=35842']);
    for(const key of ['white-list','enforce-whitelist'])assert.deepEqual(pp.split(/\r?\n/).filter(line=>line.startsWith(key+'=')),[key+'=true']);
    const propsLines=pp.split(/\r?\n/);
    for(const expect of ['level-type=minecraft:normal', 'gamemode=survival', 'force-gamemode=true', 'difficulty=peaceful'])
       assert.ok(propsLines.includes(expect),'Invalid natural lobby setting');
    assert.doesNotMatch(pp,/^\s*generator-settings\s*=/m);
    assert.ok(!fs.existsSync(join(paper,'world')),'Fresh world required');
    for(const key of ['enable-query','enable-rcon','management-server-enabled'])assert.ok(pp.includes(key+'=false'));
    console.log('Preflight: Velocity 141.94.98.217:25565 online-mode; Paper 127.0.0.1:35842; no firewall changes by runner');
    await launch('Paper',paper,b,IP,['-Xmx1024m','-Darcadia.forwarding.file='+key,'-jar',join(downloads,'paper-26.3-277.jar'),'--nogui']);
    const routeVm=[];
    if(spec.slot){
      const originals=['level.dat',...fs.readdirSync(join(home,'lisiere','region')).map(f=>'region/'+f)];
      for(const f of originals)copy(join(home,'lisiere',f),join(panda,'lisiere',f));
      copy(join(home,'FKSpawn-Explore.jar'),join(panda,'plugins/FKSpawn.jar'));
      const pf=join(panda,'server.properties');
      write(pf,'server-ip=127.0.0.1\nserver-port=35843\nonline-mode=false\nenable-query=false\nenable-rcon=false\nwhite-list=true\ndifficulty=0\nlevel-name=lisiere\nlevel-seed=2339247\nlevel-type=DEFAULT\nspawn-protection=16\ngamemode=0\nmax-players=1\n');
      assert.deepEqual(read(pf).match(/^server-ip.*$/gm),['server-ip=127.0.0.1']);
      assert.deepEqual(read(pf).match(/^server-port.*$/gm),['server-port=35843']);
      write(join(panda,'spigot.yml'),'settings:\n  bungeecord: true\n');
      write(join(panda,'eula.txt'),'eula=true\n');
      write(join(panda,'whitelist.json'),JSON.stringify([allowed]));
      write(join(panda,'plugins/bStats/config.yml'),'enabled: false\n');
      copy(join(snapshot,'plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),join(panda,'plugins/ArcadiaGuard.jar'));
      if(spec.via)for(const f of via)copy(join(downloads,f),join(panda,'plugins',f));
      await launch('Panda',panda,c,IP,['-Xmx768m','-Darcadia.forwarding.file='+key,'-jar',join(downloads,'pandaspigot-227.jar'),'nogui'],spec.bin);
      const routeFile=join(proxy,'arcadia-qa-slots.json');
      write(routeFile,JSON.stringify({expiresAt:new Date(Date.now()+13*60000).toISOString(),players:[allowed.uuid],slots:{'fk-1':spec.version}}));
      routeVm.push('-Darcadia.qa.slots.file='+routeFile);
    }
    await launch('Velocity',proxy,a,PUBLIC,['-Xmx512m',...routeVm,'-jar',join(downloads,'velocity-4.4.1-1.jar')]);
    await waitForLogin(allowed.name,spec);
}
switch(process.argv[2]){
 case '--check':preflight(plan(process.argv[3],process.argv[4]));console.log('PASS read-only preflight; no process or socket started');break;
 case '--self-test':selfTest();break;
 case '--lookup': resolveProfile(process.argv[3]||'').then(()=>console.log('PASS matching canonical official Java profile; UUID withheld')).catch(e=>{process.exitCode=1;console.error(e.message)});break;
 case '--run-public-login':
  if(process.env.ARCADIA_LISIERE_STAGE_APPROVED!=='yes')throw Error('Explicit confirmation of public staging required'); if(process.argv[4]!=='1.8.9'||process.argv[5]!=='slot')throw Error('Lisiere explore only supports Java 1.8.9 slot');
  if(process.argv[3]!=='--isolated-eula-reviewed')throw Error('EULA confirmation required for the temporary Paper server');
  if(!process.argv[6])throw Error('Expected Java username is mandatory');
  main(process.argv[6],plan(process.argv[4],process.argv[5])).catch(e=>{process.exitCode=1;console.error(e.message)}).finally(stop);break;
 default:console.log('Usage: node legacy-receipt.cjs --check 1.7.10|1.8.9 lobby|slot | --self-test | --run-public-login --isolated-eula-reviewed VERSION lobby|slot PseudoJava');process.exitCode=2;
}


