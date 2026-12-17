
import {spawn,execFile} from 'node:child_process';
import {once} from 'node:events';
import {promisify} from 'node:util';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
const exec=promisify(execFile), need=(v,m)=>{if(!v)throw Error(m);};
const match=(a,b)=>a?.pid===b?.pid&&a?.bornAt===b?.bornAt&&a?.nonce===b?.nonce;
const lease=(a,b)=>a?.slot===b?.slot&&a?.code===b?.code&&a?.generation===b?.generation;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function vi(n){const x=[];do{const b=n&127;n>>>=7;x.push(b|(n?128:0));}while(n);return Buffer.from(x);}
function unvi(buf,at=0){let n=0;for(let i=0;i<5;i++){if(at>=buf.length)return;const b=buf[at++];n|=(b&127)<<(7*i);if(!(b&128))return [n,at];}throw Error('oversized VarInt');}
function packet(b){return Buffer.concat([vi(b.length),b]);}
function status(host,port){
 return new Promise((resolve,reject)=>{
  const s=net.createConnection({host,port});let buf=Buffer.alloc(0), settled=false;
  const finish=(err,result)=>{if(settled)return;settled=true;s.destroy();err?reject(err):resolve(result);};
  s.setTimeout(2500,()=>finish(Error('Minecraft status timeout')));
  s.on('error',e=>finish(e));s.on('close',()=>finish(Error('status closed before response')));
  s.once('connect',()=>{
   const h=Buffer.from(host), p=Buffer.from([port>>8,port&255]);
   s.write(Buffer.concat([packet(Buffer.concat([vi(0),vi(47),vi(h.length),h,p,vi(1)])),packet(vi(0))]));
  });
  s.on('data',b=>{try{
   buf=Buffer.concat([buf,b]);need(buf.length<=65536,'status too large');const frame=unvi(buf);if(!frame)return;
   const [n,i]=frame;need(n>0&&n<65536,'invalid status frame');if(buf.length<i+n)return;
   const body=buf.subarray(i,i+n);const type=unvi(body);need(type?.[0]===0,'unexpected status packet');
   const len=unvi(body,type[1]);need(len&&len[1]+len[0]===body.length,'unexpected status length');
   const protocol=JSON.parse(body.subarray(len[1]).toString('utf8'))?.version?.protocol;
   need(Number.isInteger(protocol),'unknown native protocol');finish(null,protocol);
  }catch(e){finish(e);}});
 });
}
async function assertFree(host,port){
 const srv=net.createServer();srv.listen({host,port,exclusive:true});
 await once(srv,'listening');await new Promise((ok,no)=>srv.close(e=>e?no(e):ok()));
}
export async function createOwnedLegacyChild({root,executables,clock=Date.now,prepareRuntime}={}){
 root=path.resolve(root);need((await fs.realpath(root)).toLowerCase()===root.toLowerCase(),'fixture root redirected');
 const allowed=new Set((executables??[]).map(e=>path.resolve(e).toLowerCase())), children=new Map();
 const netstat=path.join(process.env.SystemRoot??'C:\\Windows','System32','netstat.exe');
 const key=id=>{const v=children.get(id?.pid);need(v&&match(v.id,id),'unknown retained child identity');return v;};
 const planChild=p=>[...children.values()].find(c=>!c.exited&&lease(c.meta.lease,p.lease)&&c.meta.nonce===p.nonce);
 const trusted=/^\[[^\]\r\n]{1,40}\]:?\s+\[ArcadiaFK\]\s+(FK_[A-Z_]+(?: [^\r\n]{0,280})?)$/;
 function consume(c,line){
  const tag=trusted.exec(line)?.[1];
  if(tag==='FK_BINDING_READY'){c.ready=true;c.witnessAt=clock();}
  if(tag?.startsWith('FK_CHECKPOINT_RESTORED '))c.restored=true;
  if(tag?.startsWith('FK_NOT_READY:')||/\[ArcadiaFK\] FK_(?:NOT_READY|BINDING_FAULT)/.test(line))c.ready=false;
  if(c.stopping&&/^\[[^\]]{1,40}\]:? Stopping server\s*$/.test(line))c.shutdown=true;
  if(c.stopping&&/^\[[^\]]{1,40}\]:? Saving players\s*$/.test(line))c.saved=true;
  if(tag&&c.expect?.test(tag)){c.resolve?.(tag);c.resolve=null;}
 }
 return {
  async spawn(cmd,meta){
   const cwd=path.resolve(cmd.cwd), relative=path.relative(root,cwd);
   need(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative)&&eq(await fs.realpath(cwd),cwd)&&
      cmd.shell===false&&allowed.has(path.resolve(cmd.exe).toLowerCase())&&meta.host==='127.0.0.1'&&[30001,30002].includes(meta.port)&&
      cmd.args.includes('-Darcadia.slot.port='+meta.port)&&cmd.args.includes('-Darcadia.generationNonce='+meta.nonce)&&
      cmd.args.slice(-3).join(' ')==='-jar server.jar nogui','unsupported native child launch');
   await assertFree(meta.host,meta.port);
   if(prepareRuntime)await prepareRuntime(cwd,meta);
   const env={...process.env};for(const variable of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(variable))delete env[variable];
   const bornAt=clock();
   const p=spawn(cmd.exe,['-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true',...cmd.args],{cwd,env,shell:false,windowsHide:true,stdio:'pipe'});
   const c={p,meta,ready:false,restored:false,restoreExpected:cmd.args.some(x=>x.startsWith('-Darcadia.restore.markerSha256='))};
   c.exit=new Promise(ok=>p.once('close',(code,signal)=>{c.exited=true;c.code=code;c.signal=signal;ok(true);}));
   for(const stream of [p.stdout,p.stderr]){
    let pending='';stream.setEncoding('utf8');stream.on('data',chunk=>{
     pending+=chunk;let e;while((e=pending.indexOf('\n'))!==-1){consume(c,pending.slice(0,e).trim());pending=pending.slice(e+1);}
     if(pending.length>4096)pending='';
    });
   }
   p.stdin.on('error',()=>{c.ready=false;});await once(p,'spawn');
   const id=Object.freeze({pid:p.pid,bornAt,nonce:meta.nonce,exe:cmd.exe,cwd,port:meta.port,bind:meta.host});
   need(!children.has(id.pid),'process ID unexpectedly reused');c.id=id;children.set(id.pid,c);return id;
  },
  async inspect(pid){
   const c=children.get(pid);need(c,'unknown child (no ownership adoption)');
   return c.exited?null:c.id;
  },
  async status(p){
   const c=planChild(p);if(!c?.ready)return null;
   try{
    const {stdout}=await exec(netstat,['-ano','-p','tcp'],{windowsHide:true,timeout:3000,maxBuffer:2*1024*1024});
    const owned=stdout.split(/\r?\n/).map(x=>x.trim().split(/\s+/)).filter(x=>x[0]==='TCP'&&x[3]==='LISTENING'&&x[4]===String(c.id.pid));
    if(owned.length!==1||owned[0][1]!=='127.0.0.1:'+p.port)return null;
    return {ok:true,host:p.bind,port:p.port,ownerPid:c.id.pid,protocol:await status(p.bind,p.port)};
   }catch{return null;}
  },
  async heartbeat(p){
   const c=planChild(p);if(!c?.ready||(c.restoreExpected&&!c.restored))return null;
   const at=c.witnessAt;c.witnessAt=clock();return {lease:p.lease,nonce:p.nonce,version:p.game.version,pid:c.id.pid,at,ready:true,authenticated:true};
  },
  async console(id,command){
   const c=key(id), m=/^fkctl pause ([a-f0-9]{32}) ([a-f0-9-]{36})$/.exec(command);
   need(!c.exited&&!c.stopping&&!c.expect&&m?.[1]===id.nonce&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(m[2]),'unsupported console action');
   c.expect=new RegExp('^FK_CHECKPOINT_PAUSED id='+m[2]+' generation='+c.meta.lease.generation+' elapsed=\\d+$');
   try{
    const action=new Promise(ok=>{c.resolve=ok;});c.p.stdin.write(command+'\n');
    const line=await Promise.race([action,c.exit,sleep(11000)]);need(typeof line==='string','no authenticated checkpoint ACK');
    return {...id,line};
   }finally{c.expect=null;c.resolve=null;}
  },
  async stop(id){const c=key(id);if(c.exited)return false;if(!c.stopping){c.stopping=true;c.p.stdin.write('stop\n');}return true;},
  async waitExit(id,ms){const c=key(id);return c.exited||await Promise.race([c.exit,sleep(ms).then(()=>false)]);},
  async shutdownOwnedChildren(){for(const c of children.values())if(!c.exited){if(!c.stopping){c.stopping=true;c.p.stdin.write("stop\n");} need(await Promise.race([c.exit,sleep(16000).then(()=>false)]),"owned child shutdown unconfirmed");} },
  async gracefulExit(id){const c=key(id);need(c.exited,'exit not yet observed');return {...id,code:c.code,signal:c.signal,forced:false,shutdownLogged:!!(c.shutdown&&c.saved)};}
 };
}
function eq(a,b){return path.resolve(a).toLowerCase()===path.resolve(b).toLowerCase();}

