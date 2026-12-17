import fs from 'node:fs/promises';import {spawn,execFileSync} from 'node:child_process';import {once} from 'node:events';
import path from 'node:path';import net from 'node:net';import os from 'node:os';import assert from 'node:assert/strict';import {createHash,randomBytes} from 'node:crypto';
const j=path.join,root='C:/MinecraftFK',jdk=j(root,'runtime/jdk-25/bin'),dev=j(root,'dev'),home=import.meta.dirname;
const jar=j(root,'downloads/paper-26.3-277.jar'), base=j(dev,'phase3-lobby-proxy/e2e26/work/fk-test-tUNwkd/paper');
const candidate=j(home,'build-4F3K3F/ArcadiaFK-Modern-0.3.0-paper-candidate.1.jar');
const port=30002, ip='127.0.0.1';
assert.deepEqual(process.argv.slice(2),['--private-smoke','--eula-reviewed']);
const sha=async p=>createHash('sha256').update(await fs.readFile(p)).digest('hex');
assert.equal(await sha(jar),'7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425');
assert.equal(await sha(candidate),'aa6d8d054bfcebe2eeb1225dd6fbcf53cd718fc41b9c5683e2ae9769999313e6');
assert.ok(os.freemem()>7*1024**3);
function idle(){
 const found=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',"Get-Process | Where-Object Path -eq 'C:\\MinecraftFK\\runtime\\jdk-25\\bin\\java.exe' | Select-Object -ExpandProperty Id"],{encoding:'utf8',windowsHide:true}).trim();
 assert.equal(found,'','FK Java25 already running');
}
async function free(){const s=net.createServer();s.listen({host:ip,port,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
idle();await free();
const run=await fs.mkdtemp(j(home,'smoke-'));
const cfg=JSON.parse(await fs.readFile(j(dev,'phase2-config-stats/fixtures/game.example.json'),'utf8'));
cfg.version='26.3';cfg.gameCode='FKPRIVATE42';cfg.api.token='SYNTHETIC_ISOLATED_NO_API_ACCESS';
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
async function boot(label,optIn){
 const dir=j(run,label);await fs.mkdir(dir);await fs.mkdir(j(dir,'plugins/bStats'),{recursive:true});await fs.mkdir(j(dir,'config'));
 for(const item of ['cache','libraries','versions'])await fs.cp(j(base,item),j(dir,item),{recursive:true,force:false,errorOnExist:true});
 await fs.writeFile(j(dir,'game.json'),JSON.stringify(cfg));await fs.writeFile(j(dir,'whitelist.json'),'[]');
 await fs.writeFile(j(dir,'eula.txt'),'eula=true\n');await fs.writeFile(j(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
 await fs.writeFile(j(dir,'plugins/bStats/config.yml'),'enabled: false\n');
 await fs.writeFile(j(dir,'forwarding.fixture'),randomBytes(42).toString('hex'));
 await fs.copyFile(j(root,'phase1/servers/lobby/config/paper-global.yml'),j(dir,'config/paper-global.yml'));
 await fs.copyFile(j(root,'phase1/plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),j(dir,'plugins/ArcadiaGuard.jar'));
 await fs.copyFile(candidate,j(dir,'plugins/ArcadiaFK.jar'));assert.equal(await sha(j(dir,'plugins/ArcadiaFK.jar')),await sha(candidate));
 await fs.writeFile(j(dir,'server.properties'),['server-ip='+ip,'server-port='+port,'online-mode=false','white-list=true','enforce-whitelist=true','enable-query=false','enable-rcon=false','enable-jmx-monitoring=false','management-server-enabled=false','network-compression-threshold=-1','level-name=world','level-type=minecraft:flat','generate-structures=false','view-distance=3','simulation-distance=3','spawn-protection=16','max-players=1',''].join('\n'));
 idle();await free();
 const child=spawn(j(jdk,'java.exe'),['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx768m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-Darcadia.forwarding.file='+j(dir,'forwarding.fixture'),...(optIn?['-Darcadia.slot.enable=true','-Darcadia.slot.port='+port]:[]),'-jar',jar,'--universe','worlds','nogui'],{cwd:dir,env,windowsHide:true,stdio:'pipe'});
 const end=once(child,'exit');let log='', exited=false;
 child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);child.once('exit',()=>exited=true);
 try{
  const until=Date.now()+120000;while(Date.now()<until&&!exited&&!/Done \([^)]+\)!/.test(log))await new Promise(r=>setTimeout(r,150));
  assert.match(log,/Done \([^)]+\)!/);assert.match(log,/26\.3.*277|277.*26\.3/);
  const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+child.pid)&&/LISTENING/i.test(x));
  assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+port+'\\s'));
  if(optIn){assert.match(log,/FK_BINDING_READY/);assert.doesNotMatch(log,/FK_NOT_READY/);}
  else{assert.match(log,/FK_NOT_READY: IllegalStateException/);assert.doesNotMatch(log,/FK_BINDING_READY/);}
 }finally{
  if(!exited)child.stdin.write('stop\n');
  const timeout=setTimeout(()=>{if(!exited)child.kill();},30000);
  try{const [code]=await end;assert.equal(code,0);}finally{clearTimeout(timeout);await fs.writeFile(j(dir,'console.log'),log);}
 }
 await free();return {pid:child.pid,observed:optIn?'FK_BINDING_READY':'FK_NOT_READY; no READY marker'};
}
const disabled=await boot('default-refused',false),enabled=await boot('explicit-enabled',true);
assert.notEqual(disabled.pid,enabled.pid);
const receipt={scope:'same unpatched Paper 26.3 gameplay candidate, disposable local boots only; no player/API/proxy/match',disabled,enabled,jarSha256:await sha(candidate),gracefulExits:true,portReleased:true};
await fs.writeFile(j(run,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({run,...receipt}));
