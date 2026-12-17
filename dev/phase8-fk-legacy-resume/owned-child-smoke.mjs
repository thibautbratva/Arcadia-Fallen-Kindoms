import * as fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {createOwnedLegacyChild} from './owned-child.mjs';
assert.deepEqual(process.argv.slice(2),['--isolated']);
const j=path.join, root=import.meta.dirname, source=j(root,'worker-proof-axAGqS','1.8.9-original'), stage=await fs.mkdtemp(j(root,'owned-smoke-'));
const exe='C:\\Program Files\\Java\\jre1.8.0_503\\bin\\java.exe', bind='127.0.0.1', port=30002, nonce=randomBytes(16).toString('hex');
const cfg=JSON.parse(await fs.readFile(j(source,'game.json'),'utf8')), lease={code:cfg.gameCode,slot:'fk-2',generation:11};
await fs.mkdir(j(stage,'checkpoint'));await fs.mkdir(j(stage,'plugins','bStats'),{recursive:true});
await fs.writeFile(j(stage,'plugins','bStats','config.yml'),'enabled: false\n');
for(const name of ['game.json','whitelist.json','spigot.yml','eula.txt'])await fs.copyFile(j(source,name),j(stage,name));
await fs.writeFile(j(stage,'server.properties'),(await fs.readFile(j(source,'server.properties'),'utf8')).replace(/^server-port=30001$/m,'server-port=30002'));
await fs.writeFile(j(stage,'forwarding.fixture'),randomBytes(42).toString('hex'));
await fs.cp(j(source,'cache'),j(stage,'cache'),{recursive:true});
await fs.copyFile(j(source,'plugins','ArcadiaGuard.jar'),j(stage,'plugins','ArcadiaGuard.jar'));
await fs.copyFile(j(root,'build-worker','ArcadiaFK-Legacy-Resume-worker-candidate.jar'),j(stage,'plugins','ArcadiaFK.jar'));
await fs.copyFile('C:\\MinecraftFK\\downloads\\pandaspigot-227.jar',j(stage,'server.jar'));
const child=await createOwnedLegacyChild({root,executables:[exe]});
const d=await child.spawn({exe,cwd:stage,shell:false,args:['-Xms96m','-Xmx640m','-Dfile.encoding=UTF-8','-Darcadia.forwarding.file='+j(stage,'forwarding.fixture'),'-Darcadia.slot.enable=true','-Darcadia.slot.port='+port,'-Darcadia.generationNonce='+nonce,'-Darcadia.checkpoint.enable=true','-Darcadia.checkpoint.newGame=true','-Darcadia.checkpoint.generation='+lease.generation,'-Darcadia.checkpoint.consumed=0','-jar','server.jar','nogui']},{lease,nonce,host:bind,port});
const p={lease,nonce,game:cfg,bind,port};
let hb,state;
try{
 const deadline=Date.now()+60000;
 while(Date.now()<deadline){
  assert.ok(await child.inspect(d.pid),'child exited before ready');
  hb=await child.heartbeat(p);state=await child.status(p);if(hb&&state)break;
  await new Promise(r=>setTimeout(r,300));
 }
 assert.equal(hb?.pid,d.pid);assert.equal(state?.ownerPid,d.pid);assert.equal(state?.protocol,47);
 await assert.rejects(child.stop({...d,bornAt:d.bornAt-1}),/unknown retained child/);
 await assert.rejects(child.console(d,'stop'),/unsupported console/);
}finally{if(await child.inspect(d.pid))await child.stop(d);assert.ok(await child.waitExit(d,16000),'owned JVM did not stop gracefully');}
const stopped=await child.gracefulExit(d);assert.equal(stopped.code,0);assert.equal(stopped.shutdownLogged,true);assert.equal(await child.inspect(d.pid),null);
const receipt={scope:'real owned Java 8/Panda startup, loopback status, guarded PID and safe stop; no player, deploy, or auth change',pid:d.pid,generation:lease.generation,protocol:state.protocol,gracefulExit:stopped.shutdownLogged,port};
await fs.writeFile(j(stage,'owner-smoke.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({stage,...receipt}));
