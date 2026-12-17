import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,timingSafeEqual} from 'node:crypto';
const hash = b => createHash('sha256').update(b).digest('hex');
const valid = n => /^[a-z0-9_][a-z0-9_.-]{0,127}$/i.test(n) && !n.endsWith('.') && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(n);
function need(ok,msg){if(!ok) throw Error(msg);}
async function scan(root){
 root=path.resolve(root);
 const canonical=await fs.realpath(root);
 need(canonical.toLowerCase()===root.toLowerCase()&&(await fs.lstat(root)).isDirectory(),'root escaped or not a directory');
 const records=[], names=new Set();
 async function visit(parts){
  const dir=path.join(root,...parts);
  need((await fs.realpath(dir)).toLowerCase()===dir.toLowerCase(),'directory escaped');
  for(const name of (await fs.readdir(dir)).sort()){
   need(valid(name),'unsafe name');
   const p=[...parts,name], key=p.join('/'), full=path.join(root,...p);
   need(!names.has(key.toLowerCase()),'duplicate path');
   names.add(key.toLowerCase());
   const s=await fs.lstat(full);
   need(!s.isSymbolicLink()&&(s.isFile()||s.isDirectory()),'unsafe file type');
   need((await fs.realpath(full)).toLowerCase()===full.toLowerCase(),'path escaped');
   if(s.isDirectory()) {records.push({path:key,type:'dir'});await visit(p);}
   else {need(s.nlink===1,'hard link');const b=await fs.readFile(full);records.push({path:key,type:'file',size:b.length,sha256:hash(b)});}
  }
 }
 await visit([]);
 return records;
}
export async function makeManifest(root, identity){
 need(typeof identity==='string'&&/^[a-z0-9_-]{1,128}$/i.test(identity),'invalid identity');
 const json=JSON.stringify({schema:1,identity,records:await scan(root)});
 return {json,sha256:hash(json)};
}
export async function restore(source,destination,{identity,sha256}){
 // Only for a trusted private, quiescent staging tree with no concurrent writers.
 need(typeof sha256==='string'&&/^[a-f0-9]{64}$/.test(sha256),'invalid trusted hash');
 source=path.resolve(source);destination=path.resolve(destination);
 const parent=path.dirname(destination);
 need((await fs.realpath(parent)).toLowerCase()===parent.toLowerCase(),'destination parent escaped');
 const rel=path.relative(source,destination);
 need(rel.startsWith('..'+path.sep)||rel==='..'||path.isAbsolute(rel),'destination overlaps source');
 const manifest=await makeManifest(source,identity);
 need(timingSafeEqual(Buffer.from(manifest.sha256),Buffer.from(sha256)),'source manifest mismatch');
 // Fresh directory is required. Any partial target is left for quarantine, never published.
 await fs.mkdir(destination);
 for(const entry of JSON.parse(manifest.json).records){
  const p=entry.path.split('/'), to=path.join(destination,...p);
  if(entry.type==='dir') await fs.mkdir(to);
  else {
   const b=await fs.readFile(path.join(source,...p));
   need(b.length===entry.size&&hash(b)===entry.sha256,'source changed while copying');
   const output=await fs.open(to,'wx');
   try {await output.writeFile(b);await output.sync();} finally {await output.close();}
  }
 }
 need((await makeManifest(destination,identity)).sha256===sha256,'destination mismatch');
 return {verified:true,sha256};
}
