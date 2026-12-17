import path from 'node:path';
import {opendir, lstat, mkdir, writeFile, copyFile, realpath, readFile, rename} from 'node:fs/promises';
import {constants,createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {assertPlan,equalLease,need,serializeGame,slotProperties} from './plan.mjs';

const w=path.win32;
const MAX_FILES=30000,MAX_TOTAL=8*1024**3,MAX_SINGLE=2*1024**3;
const safePart=s=>['.slot-lock.json','.slot-ready.json'].includes(s)||/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(s)&&!/[. ]$/.test(s)
 &&!/^(con|aux|nul|prn|com[0-9]|lpt[0-9])(?:\.|$)/i.test(s);
function relation(root,target){
 const r=w.relative(root,target);
 need(r!==''&&!w.isAbsolute(r)&&!r.startsWith('..\\')&&r!=='..','Path escaped slot workspace');
 need(r.split('\\').every(safePart),'Unsafe relative entry');
 return r.split('\\');
}
export async function assertDirectory(root,target=root){
 const st=await lstat(root);
 need(st.isDirectory()&&!st.isSymbolicLink(),'Invalid workspace root/link');
 need(w.resolve(await realpath(root)).toLowerCase()===w.resolve(root).toLowerCase(),'Workspace redirected by link');
 let cur=root;
 for(const part of target===root?[]:relation(root,target)){
  cur=w.join(cur,part);const e=await lstat(cur);
  need(e.isDirectory()&&!e.isSymbolicLink(),'Invalid source/destination directory or link');
  need(w.resolve(await realpath(cur)).toLowerCase()===w.resolve(cur).toLowerCase(),'Redirected directory/link');
 }
}
async function mkdirInside(root,target){
 let cur=root;
 for(const part of relation(root,target)){
  cur=w.join(cur,part);
  try{await mkdir(cur);}catch(e){if(e.code!=='EEXIST')throw e;}
  await assertDirectory(root,cur);
 }
}
async function optional(path){
 try{return await lstat(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function file(root,src){
 await assertDirectory(root,w.dirname(src));
 relation(root,src);
 const s=await lstat(src);
 need(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1,'Refusing special file, symlink or hard link');
 need(s.size<=MAX_SINGLE,'Slot source file too large');
 return s.size;
}
async function copy(ctx,from,to){
 const size=await file(ctx.root,from);
 ctx.count++;ctx.bytes+=size;
 need(ctx.count<=MAX_FILES&&ctx.bytes<=MAX_TOTAL,'Slot source exceeds copy budget');
 await mkdirInside(ctx.root,w.dirname(to));relation(ctx.root,to);
 await copyFile(from,to,constants.COPYFILE_EXCL);
}
async function digest(root,path){
 await file(root,path);
 const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);
 return h.digest('hex');
}
async function seals(p){
 const entries=['game.json','server.properties','whitelist.json','eula.txt','spigot.yml','server.jar','plugins/ArcadiaFK.jar','plugins/ArcadiaGuard.jar'];
 if(p.game.version==='26.3')entries.push('config/paper-global.yml');
 // Measure every whitelisted plugin after the copy, not just required names.
 for await(const entry of await opendir(w.join(p.destination,'plugins'))){
  const k='plugins/'+entry.name;
  if(!entries.includes(k))entries.push(k);
 }
 const out={};
 for(const entry of entries.sort())out[entry]=await digest(p.root,w.join(p.destination,entry));
 return out;
}
async function generate(ctx,target,text){
 const path=w.join(ctx.dst,target);
 relation(ctx.root,path);await assertDirectory(ctx.root,w.dirname(path));
 await writeFile(path,text,{flag:'wx',mode:0o600});
}
const mayHave=new Set(['bukkit.yml','spigot.yml','paper.yml']);
async function template(ctx,p){
 const required=new Set(['server.jar','eula.txt','spigot.yml','plugins']);
 for await(const e of await opendir(p.template)){
  need(safePart(e.name),'Unsafe template entry');
  const src=w.join(p.template,e.name);
  if(e.name==='plugins'||e.name==='config'){
   await assertDirectory(ctx.root,src);
   for await(const child of await opendir(src)){
    const eligible=e.name==='plugins'?/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,120}\.jar$/:/^paper-(global|world-defaults)\.yml$/;
    need(eligible.test(child.name),'Unapproved template entry');
    await copy(ctx,w.join(src,child.name),w.join(p.destination,e.name,child.name));
   }
  }else if(required.has(e.name)||mayHave.has(e.name)){
   if(e.name==='eula.txt'){
    const size=await file(ctx.root,src);
    need(size<=4096,'Invalid template EULA');
    const data=(await readFile(src,'utf8')).split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!x.startsWith('#'));
    need(data.length===1&&data[0]==='eula=true','Template EULA is not already accepted');
   }
   await copy(ctx,src,w.join(p.destination,e.name));
  }else throw new Error('Unapproved template entry');
  required.delete(e.name);
 }
 need(required.size===0,'Incomplete template');
 for(const name of ['ArcadiaFK.jar','ArcadiaGuard.jar'])await file(ctx.root,w.join(p.destination,'plugins',name));
 const config=w.join(p.destination,'spigot.yml');
 need(await file(ctx.root,config)<=131072,'Spigot config too large');
 const raw=await readFile(config,'utf8');
 // This is a conservative structural check, not a YAML parser. Templates must be pre-audited.
 need(/^\s*bungeecord:\s*true\s*$/m.test(raw)&&!/^\s*bungeecord:\s*false\b/m.test(raw),'Template must keep BungeeGuard routing');
 if(p.game.version==='26.3')await file(ctx.root,w.join(p.destination,'config','paper-global.yml'));
}
const mapDirs=new Set(['region','entities','poi','DIM-1','DIM1','dimensions','minecraft','overworld','the_nether','the_end']);
const skipDirs=new Set(['playerdata','players','stats','advancements','data','datapacks']);
const skipFiles=new Set(['uid.dat','session.lock','level.dat_old']);
async function mapTree(ctx,src,dst,depth=0){
 need(depth<=8,'Map nesting too deep');
 await assertDirectory(ctx.root,src);
 for await(const e of await opendir(src)){
  need(safePart(e.name),'Unsafe map entry');
  const a=w.join(src,e.name), b=w.join(dst,e.name);
  if(e.isSymbolicLink())throw new Error('Refusing map link');
  if(e.isDirectory()){
   if(skipDirs.has(e.name))continue;
   need(mapDirs.has(e.name),'Unapproved map folder');
   await mapTree(ctx,a,b,depth+1);
  }else if(skipFiles.has(e.name))continue;
  else if((depth===0&&e.name==='level.dat')||/^r\.-?\d+\.-?\d+\.mca$/.test(e.name))await copy(ctx,a,b);
  else throw new Error('Unapproved map file');
 }
}
async function selectedMap(p){
 const manifest=w.join(p.mapSource,'map.json');
 if(!await optional(manifest))return p.mapSource;
 need(await file(p.root,manifest)<=16384,'Map manifest too large');
 const m=JSON.parse(await readFile(manifest,'utf8'));
 need(m&&m.schema===1&&m.id===p.game.map.id&&m.world===p.game.map.world&&m.version===p.game.version,'Map manifest does not match game');
 const world=w.join(p.mapSource,m.world);
 await assertDirectory(p.root,world);
 for await(const e of await opendir(p.mapSource)){need(e.name==='map.json'||e.name===m.world,'Unexpected map sibling');}
 return world;
}
export async function stage(p){
 assertPlan(p);need(p.whitelist!==null,'Verified Java whitelist required for effectful stage');
 await assertDirectory(p.root);await assertDirectory(p.root,p.template);await assertDirectory(p.root,p.mapSource);
 await mkdirInside(p.root,w.dirname(p.destination));
 await mkdir(p.destination); // exclusive by path; never replaces a prior slot.
 const ctx={root:p.root,dst:p.destination,count:0,bytes:0};
 await generate(ctx,'.slot-lock.json',JSON.stringify({lease:p.lease,nonce:p.nonce}));
 await template(ctx,p);
 const world=w.join(p.destination,p.game.map.world);
 await mapTree(ctx,await selectedMap(p),world);
 await file(ctx.root,w.join(world,'level.dat'));
 const content=serializeGame(p);
 await generate(ctx,'game.json',content);
 await generate(ctx,'server.properties',slotProperties(p));
 await generate(ctx,'whitelist.json',JSON.stringify(p.whitelist,null,2)+'\n');
 const seal={lease:p.lease,nonce:p.nonce,cwd:p.destination,count:ctx.count,bytes:ctx.bytes,
   gameDigest:createHash('sha256').update(content).digest('hex'),digests:await seals(p)};
 await generate(ctx,'.slot-ready.json',JSON.stringify(seal));
 return Object.freeze({kind:'PREPARED',...seal});
}
export async function assertStaged(p,proof){
 assertPlan(p);await assertDirectory(p.root,p.destination);
 need(proof?.kind==='PREPARED'&&equalLease(proof.lease,p.lease)&&proof.nonce===p.nonce&&proof.cwd===p.destination,'Wrong sealed generation');
 const marker=w.join(p.destination,'.slot-ready.json');
 need(await file(p.root,marker)<4096,'Corrupt seal');
 const disk=JSON.parse(await readFile(marker,'utf8'));
 need(equalLease(disk.lease,p.lease)&&disk.nonce===p.nonce&&disk.gameDigest===proof.gameDigest
   &&JSON.stringify(disk.digests)===JSON.stringify(proof.digests),'Wrong sealed generation');
 const config=w.join(p.destination,'game.json');
 need(await file(p.root,config)<=65536,'Invalid staged game.json');
 const bytes=await readFile(config);
 need(createHash('sha256').update(bytes).digest('hex')===disk.gameDigest,'Staged game config changed');
 need(JSON.stringify(await seals(p))===JSON.stringify(disk.digests),'Staged launch inputs changed');
 return true;
}
export async function markForCleanup(p,stopProof){
 assertPlan(p);
 need(stopProof?.kind==='STOPPED'&&stopProof.verified===true&&equalLease(p.lease,stopProof.lease)&&p.nonce===stopProof.nonce,
  'Slot is not verified stopped');
 await assertDirectory(p.root);
 relation(p.root,p.destination);relation(p.root,p.quarantine);
 async function checkIdentity(dir){
  await assertDirectory(p.root,dir);
  const marker=w.join(dir,'.slot-lock.json');
  need(await file(p.root,marker)<4096,'Corrupt slot identity');
  const id=JSON.parse(await readFile(marker,'utf8'));
  need(equalLease(id.lease,p.lease)&&id.nonce===p.nonce,'Wrong cleanup generation identity');
 }
 const source=await optional(p.destination), dest=await optional(p.quarantine);
 need(!!source!==!!dest,'Missing or ambiguous cleanup directories');
 if(source){
  await checkIdentity(p.destination);
  await mkdirInside(p.root,w.dirname(p.quarantine));
  try{await rename(p.destination,p.quarantine);}
  catch(e){
   // A concurrent retry may have won the same rename. Prove the final pair below.
   if(!['ENOENT','EEXIST','ENOTEMPTY','EPERM','EACCES'].includes(e.code))throw e;
  }
 }
 need(!await optional(p.destination)&&!!await optional(p.quarantine),'Missing or ambiguous cleanup directories');
 await checkIdentity(p.quarantine);
 return Object.freeze({kind:'QUARANTINED_FILES',lease:p.lease,path:p.quarantine});
}
