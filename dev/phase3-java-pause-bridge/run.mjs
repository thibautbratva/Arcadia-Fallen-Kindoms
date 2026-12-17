import fs from 'node:fs/promises';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import path from 'node:path'; import net from 'node:net'; import os from 'node:os';
import {makeManifest,restore} from '../phase3-world-checkpoint/checkpoint.mjs';
import {createHash,randomBytes,randomUUID} from 'node:crypto'; import assert from 'node:assert/strict';
const join=path.join,root='C:/MinecraftFK',jdk=join(root,'runtime/jdk-25/bin'),dev=join(root,'dev');
const jar=join(root,'downloads/paper-26.3-277.jar');
const baseline=join(dev,'phase2-product-build/build-7wq6d1/ArcadiaFK-Modern-offline-QA.jar');
const porcelain=join(dev,'phase3-lobby-proxy/e2e26/work/fk-test-tUNwkd/paper');
const bind='127.0.0.1',port=35878,home=import.meta.dirname;
if(process.argv[2]==='--self-test'){assert.match(randomUUID(),/^[a-f0-9-]{36}$/);console.log('PASS isolated pause bridge arguments');process.exit(0);}
assert.deepEqual(process.argv.slice(2),['--isolated','--eula-reviewed']);
const sha=async file=>createHash('sha256').update(await fs.readFile(file)).digest('hex');
assert.equal(await sha(jar),'7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425');
assert.equal(await sha(baseline),'9833edb81fe8d7cc0d414c2b04bddd5a2e3d1d56a38ecd966e9b18eb408e7193');
assert.ok(os.freemem()>7*1024**3,'less than 7 GiB free');
const jdkActive=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Get-Process java -ErrorAction SilentlyContinue | Where-Object Path -eq 'C:\\MinecraftFK\\runtime\\jdk-25\\bin\\java.exe' | Select-Object -ExpandProperty Id; exit 0"],{encoding:'utf8',windowsHide:true}).trim();
assert.equal(jdkActive,'','FK Java 25 already running');
async function free(){const s=net.createServer();s.listen({host:bind,port,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
await free();
const run=await fs.mkdtemp(join(home,'native-')),classes=join(run,'classes'),patched=join(run,'ArcadiaFK-Checkpoint-QA.jar');
const slot=await fs.readFile(join(dev,'phase2-platform/shared/src/main/java/shop/arcadialife/fk/platform/SlotPlugin.java'),'utf8');
const anchor='game=Objects.requireNonNull(factory.open(config,legacy));';
assert.equal(slot.split(anchor).length,2);
await fs.writeFile(join(run,'SlotPlugin.java'),slot.replace(anchor,'game=Objects.requireNonNull(PauseBridge.open(this,factory,config));').replace('if(bridge==null || !(sender instanceof Player)', 'if("fkqa-pause".equalsIgnoreCase(command.getName())) return PauseBridge.command(sender,args);\n        if(bridge==null || !(sender instanceof Player)'),{flag:'wx'});
const mut=await fs.readdir(join(porcelain,'libraries'),{recursive:true});const libs=mut.filter(x=>x.endsWith('.jar')).map(x=>join(porcelain,'libraries',x));
const pause=join(dev,'phase2-pause-store/src/main/java/shop/arcadialife/fk/core/pause/PauseStore.java');
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
const opts={cwd:run,env,windowsHide:true,stdio:'inherit'};
execFileSync(join(jdk,'javac.exe'),['-J-Xmx256m','-J-XX:ActiveProcessorCount=2','--release','25','-encoding','UTF-8','-proc:none','-cp',[baseline,...libs].join(';'),'-d',classes,join(run,'SlotPlugin.java'),join(home,'PauseBridge.java'),pause],opts);
await fs.copyFile(baseline,patched);
const yml=await fs.readFile(join(dev,'phase2-platform/platform-modern/src/main/resources/plugin.yml'),'utf8');
await fs.writeFile(join(classes,'plugin.yml'),yml+'\n  fkqa-pause:\n    description: Private console / inherited stdin recipe only\n');
execFileSync(join(jdk,'jar.exe'),['--update','--date=2026-01-01T00:00:00Z','--file',patched,'-C',classes,'.'],opts);
const cfg=JSON.parse(await fs.readFile(join(dev,'phase2-config-stats/fixtures/game.example.json'),'utf8'));cfg.paid=true;cfg.version='26.3';
assert.equal(cfg.api.url,'http://127.0.0.1:30100');cfg.api.token='SYNTHETIC_OFFLINE_CHECKPOINT_NO_HTTP_TOKEN';
const data=join(root,'phase1');const a=join(run,'paper');
for(const dir of [a]){
 await fs.mkdir(dir);await fs.mkdir(join(dir,'plugins/bStats'),{recursive:true});await fs.mkdir(join(dir,'config'));await fs.mkdir(join(dir,'checkpoint'));
 for(const d of ['cache','libraries','versions']) await fs.cp(join(porcelain,d),join(dir,d),{recursive:true,errorOnExist:true,force:false});
 await fs.writeFile(join(dir,'game.json'),JSON.stringify(cfg));
 await fs.writeFile(join(dir,'eula.txt'),'eula=true\n');
 await fs.writeFile(join(dir,'whitelist.json'),'[]');
 await fs.writeFile(join(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
 await fs.writeFile(join(dir,'plugins/bStats/config.yml'),'enabled: false\n');
 await fs.writeFile(join(dir,'forwarding.fixture'),randomBytes(42).toString('hex'));
 await fs.copyFile(join(data,'servers/lobby/config/paper-global.yml'),join(dir,'config/paper-global.yml'));
 await fs.copyFile(join(data,'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),join(dir,'plugins/ArcadiaGuard.jar'));
 await fs.copyFile(patched,join(dir,'plugins/ArcadiaFK.jar'));
 await fs.writeFile(join(dir,'server.properties'),['server-ip='+bind,'server-port='+port,'online-mode=false','white-list=true','enforce-whitelist=true','enable-query=false','enable-rcon=false','enable-jmx-monitoring=false','management-server-enabled=false','level-name=world','level-type=minecraft:flat','generate-structures=false','view-distance=3','simulation-distance=3','spawn-protection=16','max-players=1',''].join('\n'));
}
const request=randomUUID(), nonce=randomBytes(16).toString('hex');
async function withServer(dir){
 await free();
 const child=spawn(join(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx768m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-Darcadia.forwarding.file='+join(dir,'forwarding.fixture'),'-Darcadia.qa.pauseBridge=true','-Darcadia.generationNonce='+nonce,'-Darcadia.fixture.generation=5','-jar',jar,'--universe','worlds','nogui'],{cwd:dir,env,windowsHide:true,stdio:'pipe'});
 const end=once(child,'exit');let log='', exited=false, line;
 child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);child.once('exit',()=>exited=true);
 try{
  const until=Date.now()+120000;while(Date.now()<until&&!exited&&!/Done \([^)]+\)!/.test(log))await new Promise(r=>setTimeout(r,150));
  assert.match(log,/Done \([^)]+\)!/);assert.match(log,/26\.3.*277|277.*26\.3/);
  const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+child.pid)&&/LISTENING/i.test(x));
  assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+port+'\\s'));
  assert.doesNotMatch(log,/FK_NOT_READY/);assert.match(log,/FK_BINDING_READY/);assert.match(log,new RegExp('FK_PAUSE_BRIDGE_READY generation=5 pid='+child.pid));
  const wait=async(re,offset=0,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end&&!exited){const m=log.slice(offset).match(re);if(m)return m[0];await new Promise(r=>setTimeout(r,80));}throw Error('Missing '+re+' '+log.slice(-1800));};
  const cmd=async(text,re)=>{assert.equal(exited,false);const offset=log.length;child.stdin.write(text+'\n');return wait(re,offset);};
  await cmd('execute in minecraft:overworld run forceload add 0 0',/Marked chunk/);
  await cmd('execute in minecraft:overworld run setblock 0 100 0 minecraft:gold_block',/Changed the block/);
  await cmd('fkqa-pause '+'0'.repeat(32)+' '+request,/FK_PAUSE_REJECTED/);
  assert.doesNotMatch(log,/FK_PAUSE_ACK/);assert.equal((await fs.readdir(join(dir,'checkpoint'))).length,0);
  const expected=new RegExp('FK_PAUSE_ACK request='+request+' generation=5 pid='+child.pid+' elapsed=[0-9]+ frozenTicks=45');
  line=await cmd('fkqa-pause '+nonce+' '+request,expected);
  assert.equal(await cmd('fkqa-pause '+nonce+' '+request,expected),line,'retry changed the acknowledgment');
  await cmd('fkqa-pause '+nonce+' '+randomUUID(),/FK_PAUSE_REJECTED/);
  await cmd('save-all flush',/Saved the game/);
  assert.equal(child.exitCode,null,'owned process no longer alive before stop');
 }finally{
  const exitedBeforeStop=exited,offset=log.length;
  if(!exited)child.stdin.write('stop\n');
  let forced=false;
  const timeout=setTimeout(()=>{if(!exited){forced=true;child.kill();}},30000);
  try{const [code,signal]=await end;assert.equal(code,0,'not a graceful exit');assert.equal(signal,null);assert.equal(forced,false);assert.equal(exitedBeforeStop,false);assert.match(log.slice(offset),/Stopping server/);assert.match(log.slice(offset),/Saving players/);assert.match(log.slice(offset),/All RegionFile I\/O tasks to complete/);}finally{clearTimeout(timeout);await fs.writeFile(join(dir,'recipe-console.log'),log);}
 }
 await free();return {pid:child.pid,line};
}
const stop=await withServer(a);
const cp=join(a,"checkpoint","FK7KQ2-"+request+".pause.json"), bytes=await fs.readFile(cp), state=JSON.parse(bytes).state;
assert.equal(state.checkpointId,request);assert.equal(state.generation,5);assert.equal(state.status,"PAUSED");assert.equal(state.worldManifestSha256,"a".repeat(64));assert.equal(state.elapsedSeconds,Number(stop.line.match(/elapsed=(\d+)/)[1]));
const source=join(a,"worlds"),id="FK7KQ2_GENERATION_5",manifest=await makeManifest(source,id);
await fs.writeFile(join(run,"archive-manifest.json"),manifest.json);await restore(source,join(run,"world-archive"),{identity:id,sha256:manifest.sha256});
const receipt={scope:"Controlled real Paper stdin pause bridge, synthetic match, no product endpoint",pid:stop.pid,ack:stop.line,request,nonceBoundByStdin:true,invalidNonceRejected:true,duplicateIdempotent:true,otherRequestRejected:true,gracefulExit:true,forced:false,portReleased:true,pendingCheckpointSha256:await sha(cp),stoppedWorldSha256:manifest.sha256};
await fs.writeFile(join(run,"receipt.json"),JSON.stringify(receipt,null,2));console.log(JSON.stringify({run,...receipt}));
