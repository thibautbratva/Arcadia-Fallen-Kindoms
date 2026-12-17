import * as fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createLegacyResumePort} from './legacy-port.mjs';
import {createOwnedLegacyChild} from './owned-child.mjs';

export const legacyResumeSha256='ec13a7c802a137cd9ff6238a0787946fa1660c392cba4d3f17f1553a063dcfbd';
const cacheSha='b1a5906eb249cbd400245671151c6dab6c4bff0b8326c994cdcba3c6502bd5aa';
const serverSha='372f59e515aaf08fcdfa7501f600defc09b986dfa22c535d364f9ac3681d07fa';
const digest=b=>createHash('sha256').update(b).digest('hex');

export async function createWindowsLegacyDispatch(options){
 const root=path.resolve(options.root), cache=path.resolve(options.pandaCache);
 const file=await fs.lstat(cache);
 if(!file.isFile()||file.isSymbolicLink()||file.nlink!==1||file.size<1||file.size>64*1024*1024)throw Error('invalid Panda cache');
 const bytes=await fs.readFile(cache);
 if(digest(bytes)!==cacheSha)throw Error('Panda runtime cache fingerprint mismatch');
 const child=await createOwnedLegacyChild({
  root,clock:options.clock,executables:[options.java8Path,path.join(root,'runtime','jdk-25','bin','java.exe')],
  async prepareRuntime(cwd){
   if(digest(await fs.readFile(path.join(cwd,'server.jar')))!==serverSha)throw Error('Panda launcher fingerprint mismatch');
   const dst=path.join(cwd,'cache');await fs.mkdir(dst);await fs.writeFile(path.join(dst,'patched_1.8.8.jar'),bytes,{flag:'wx'});
  }
 });
 const service=await createLegacyResumePort({...options,root,child,legacyCandidateSha256:legacyResumeSha256}); return new Proxy(service,{get(target,key){if(key==="shutdownOwnedChildren")return ()=>child.shutdownOwnedChildren(); return Reflect.get(target,key);}});
}
