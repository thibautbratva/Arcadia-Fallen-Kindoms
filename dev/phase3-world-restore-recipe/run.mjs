import fs from 'node:fs/promises';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import path from 'node:path';
import net from 'node:net';
import os from 'node:os';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {makeManifest,restore} from '../phase3-world-checkpoint/checkpoint.mjs';
const join=path.join,root='C:/MinecraftFK',java=join(root,'runtime/jdk-25/bin/java.exe'),jar=join(root,'downloads/paper-26.3-277.jar');
const cache=join(root,'dev/phase3-lobby-proxy/e2e26/work/fk-test-tUNwkd/paper');
const bind='127.0.0.1',port=35871, token='FK_World_Restore_Gold_37',identity='FK26_WORLD_G1';
assert.equal(createHash('sha256').update(await fs.readFile(jar)).digest('hex'),'7b1ede07ecd07adea3b6fa1f6438a4e05c9ad7884306f9f91529e702be66c425');
assert.ok(os.freemem()>7*1024**3,'less than 7 GiB free');
assert.ok(!/^"java\.exe"/im.test(execFileSync('tasklist.exe',['/NH','/FO','CSV'],{encoding:'utf8',windowsHide:true})),'Java already running');
async function free(){const s=net.createServer();s.listen({host:bind,port,exclusive:true});await once(s,'listening');await new Promise((ok,no)=>s.close(e=>e?no(e):ok()));}
await free();
const run=await fs.mkdtemp(join(import.meta.dirname,'fixture-'));
const a=join(run,'first'),b=join(run,'second'),archive=join(run,'archive');
for(const dir of [a,b]){
 await fs.mkdir(dir);
 for(const d of ['cache','libraries','versions']) await fs.cp(join(cache,d),join(dir,d),{recursive:true,errorOnExist:true,force:false});
 await fs.writeFile(join(dir,'eula.txt'),'eula=true\n');
 await fs.writeFile(join(dir,'server.properties'),['server-ip='+bind,'server-port='+port,'online-mode=false','white-list=true','enforce-whitelist=true','enable-query=false','enable-rcon=false','enable-jmx-monitoring=false','level-name=world','level-type=minecraft:flat','generate-structures=false','view-distance=3','simulation-distance=3','spawn-protection=0','max-players=1',''].join('\n'));
}
async function withServer(dir,fn){
 await free();
 const child=spawn(java,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms96m','-Xmx768m','-Dfile.encoding=UTF-8','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true','-jar',jar,'--universe','worlds','nogui'],{cwd:dir,windowsHide:true,stdio:'pipe'});
 const end=once(child,'exit');let log='', exited=false;
 child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);child.once('exit',()=>exited=true);
 const wait=async(re,from=0,ms=120000)=>{
  const limit=Date.now()+ms;while(Date.now()<limit&&!exited){const m=log.slice(from).match(re);if(m)return m[0];await new Promise(r=>setTimeout(r,150));}
  throw Error('not observed '+re+' '+log.slice(-1800));
 };
 const cmd=async(text,re)=>{const from=log.length;child.stdin.write(text+'\n');return wait(re,from,20000);};
 try{
  await wait(/Done \([^)]+\)!/);
  const binds=execFileSync('netstat.exe',['-ano','-p','tcp'],{encoding:'utf8',windowsHide:true}).split(/\r?\n/).filter(x=>x.trim().endsWith(' '+child.pid)&&/LISTENING/i.test(x));
  assert.equal(binds.length,1);assert.match(binds[0],new RegExp('127\\.0\\.0\\.1:'+port+'\\s'));
  assert.match(log,/26\.3.*277|277.*26\.3/);
  await fn(cmd);
 }finally{
  if(!exited)child.stdin.write('stop\n');
  const timeout=setTimeout(()=>{if(!exited)child.kill();},30000);
  try{const [code]=await end;assert.equal(code,0,'not a graceful exit');}finally{clearTimeout(timeout);await fs.writeFile(join(dir,'recipe-console.log'),log);}
 }
 await free();
}
await withServer(a,async cmd=>{
 await cmd('execute in minecraft:overworld run forceload add 0 0',/Marked chunk/);
 await cmd('execute in minecraft:overworld run setblock 0 100 0 minecraft:gold_block',/Changed the block/);
 await cmd('execute in minecraft:overworld run setblock 1 100 0 minecraft:chest',/Changed the block/);
 await cmd('execute in minecraft:overworld run item replace block 1 100 0 container.0 with minecraft:paper[minecraft:custom_name="'+token+'"] 37',/Replaced 1 slot/);
 await cmd('save-all flush',/Saved the game/);
});
const source=join(a,'worlds'),dest=join(b,'worlds');
const manifest=await makeManifest(source,identity);
const expected={identity,sha256:manifest.sha256};
await fs.writeFile(join(run,'archive-manifest.json'),manifest.json);
await restore(source,archive,expected);
await restore(archive,dest,expected);
assert.equal((await makeManifest(dest,identity)).sha256,manifest.sha256);
let gold,chest;
await withServer(b,async cmd=>{
 gold=await cmd('execute in minecraft:overworld if block 0 100 0 minecraft:gold_block run say FK_RESTORE_GOLD_PASS',/\[Not Secure\].*FK_RESTORE_GOLD_PASS|\[Server\] FK_RESTORE_GOLD_PASS/);
 chest=await cmd('execute in minecraft:overworld run data get block 1 100 0 Items',new RegExp('has the following block data:[^\\r\\n]*'+token+'[^\\r\\n]*'));
 assert.match(chest,/(?:count:\s*37|Count:\s*37b)/);
});
assert.equal((await makeManifest(source,identity)).sha256,manifest.sha256);
assert.equal((await makeManifest(archive,identity)).sha256,manifest.sha256);
await free();
const receipt={scope:'Paper 26.3 build 277 disposable loopback, world files only, no Arcadia state/player',gold,chest,manifestSha256:manifest.sha256,records:JSON.parse(manifest.json).records.length,gracefulExits:true,portReleased:true};
await fs.writeFile(join(run,'receipt.json'),JSON.stringify(receipt,null,2));
console.log(JSON.stringify({run,...receipt}));

