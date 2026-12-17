import fs from 'node:fs/promises';import {spawn,execFileSync} from 'node:child_process';import {once} from 'node:events';
import path from 'node:path';import net from 'node:net';import os from 'node:os';import assert from 'node:assert/strict';import {createHash,randomBytes} from 'node:crypto';
const j=path.join,root='C:/MinecraftFK',dev=j(root,'dev'),home=import.meta.dirname;
const java8='C:/Program Files/Java/jre1.8.0_503/bin/java.exe';
const jar=j(root,'downloads/pandaspigot-227.jar');
const patched='C:/Users/admin/ArcadiaFK-Reprise-LegacyGuard/work/panda/cache/patched_1.8.8.jar';
const candidate=j(home,'build-aemy4h/ArcadiaFK-Legacy-0.3.0-panda-candidate.1.jar');
const port=30001,ip='127.0.0.1';
assert.deepEqual(process.argv.slice(2),['--private-smoke','--eula-reviewed']);
const sha=async p=>createHash('sha256').update(await fs.readFile(p)).digest('hex');
assert.equal(await sha(jar),'372f59e515aaf08fcdFA7501f600deFC09b986dfa22c535d364f9ac3681d07fa'.toLowerCase());
assert.equal(await sha(patched),'b1a5906eb249cbd400245671151c6dab6c4bff0b8326c994cdcba3c6502bd5aa');
const digest='0be60ca3991cbe24e61dc92fd8ba1d5abdb4d522eb3dc781d88920fa73bbda44';
assert.equal(await sha(candidate),digest);
assert.ok(os.freemem()>7*1024**3);
async function free(){const s=net.createServer();s.listen({host:ip,port,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
const env={...process.env};for(const key of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(key))delete env[key];
await free();
const run=await fs.mkdtemp(j(home,'smoke-'));
async function boot(label,optIn,version){
 const dir=j(run,label);await fs.mkdir(j(dir,'plugins/bStats'),{recursive:true});await fs.mkdir(j(dir,'cache'));
 const cfg=JSON.parse(await fs.readFile(j(dev,'phase2-config-stats/fixtures/game.example.json'),'utf8'));
 cfg.version=version;cfg.mode17=version==='1.7.10';cfg.gameCode='FKPRIVATE18';cfg.api.token='SYNTHETIC_ISOLATED_NO_API_ACCESS';
 await fs.writeFile(j(dir,'game.json'),JSON.stringify(cfg));await fs.writeFile(j(dir,'whitelist.json'),'[]');
 await fs.writeFile(j(dir,'eula.txt'),'eula=true\n');await fs.writeFile(j(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
 await fs.writeFile(j(dir,'plugins/bStats/config.yml'),'enabled: false\n');
 await fs.writeFile(j(dir,'forwarding.fixture'),randomBytes(42).toString('hex'));
 await fs.copyFile(patched,j(dir,'cache/patched_1.8.8.jar'));assert.equal(await sha(j(dir,'cache/patched_1.8.8.jar')),await sha(patched));
 await fs.copyFile(j(root,'phase1/plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar'),j(dir,'plugins/ArcadiaGuard.jar'));
 await fs.copyFile(candidate,j(dir,'plugins/ArcadiaFK.jar'));assert.equal(await sha(j(dir,'plugins/ArcadiaFK.jar')),digest);
 await fs.writeFile(j(dir,'server.properties'),['server-ip='+ip,'server-port='+port,'online-mode=false','white-list=true','enable-query=false','enable-rcon=false','network-compression-threshold=-1','level-name=world','level-type=FLAT','generate-structures=false','view-distance=3','spawn-protection=16','max-players=1',''].join('\n'));
 await free();
 const child=spawn(java8,['-XX:+UseSerialGC','-Xms96m','-Xmx640m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-Darcadia.forwarding.file='+j(dir,'forwarding.fixture'),...(optIn?['-Darcadia.slot.enable=true','-Darcadia.slot.port='+port]:[]),'-jar',jar,'nogui'],{cwd:dir,env,windowsHide:true,stdio:'pipe'});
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
 }finally{
  const offset=log.length,wasExited=exited;let forced=false;
  if(!exited)child.stdin.write('stop\n');
  const timeout=setTimeout(()=>{if(!exited){forced=true;child.kill();}},30000);
  try{const [code,signal]=await end;assert.equal(code,0);assert.equal(signal,null);assert.equal(forced,false);assert.equal(wasExited,false);assert.match(log.slice(offset),/Stopping server/);assert.match(log.slice(offset),/Saving players/);}finally{clearTimeout(timeout);await fs.writeFile(j(dir,'console.log'),log);}
 }
 await free();return {pid:child.pid,observed:optIn?cfg.mode17?'FK_BINDING_READY + FK_COMPAT17_READY':'FK_BINDING_READY only':'FK_NOT_READY; no READY marker'};
}
const disabled=await boot('default-refused',false,'1.8.9'),enabled=await boot('enabled-1.8.9',true,'1.8.9'),retro=await boot('enabled-1.7-profile',true,'1.7.10');
assert.equal(new Set([disabled.pid,enabled.pid,retro.pid]).size,3);
const receipt={scope:'same unpatched legacy candidate, PandaSpigot 1.8.8 build 227, real Java8 private boots; 1.7 policy loaded but no Via/client/gameplay/lifecycle test',disabled,enabled,retro,jarSha256:digest,gracefulExits:true,portReleased:true};
await fs.writeFile(j(run,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({run,...receipt}));