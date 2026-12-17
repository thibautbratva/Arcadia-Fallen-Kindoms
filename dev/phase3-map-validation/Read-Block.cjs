'use strict'
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict')
module.exports=function block(world,x,y,zz){
 const cx=Math.floor(x/16),cz=Math.floor(zz/16),mod=(n,i)=>(n%i+i)%i
 const f=fs.readFileSync(path.join(world,'region','r.'+Math.floor(cx/32)+'.'+Math.floor(cz/32)+'.mca'))
 const idx=4*(mod(cx,32)+32*mod(cz,32)),offset=f.readUIntBE(idx,3)*4096
 assert(offset>=8192,'chunk not saved in candidate')
 const len=f.readUInt32BE(offset),type=f[offset+4],buf=(type===2?z.inflateSync:z.gunzipSync)(f.subarray(offset+5,offset+4+len))
 let p=0; const u=()=>buf[p++],i=()=>{const r=buf.readInt32BE(p);p+=4;return r},str=()=>{const n=buf.readUInt16BE(p);p+=2;const r=buf.subarray(p,p+n).toString();p+=n;return r}
 function parse(t){
  if(t===1)return u()
  if(t===8)return str()
  if(t===7){const n=i(),r=buf.subarray(p,p+n);p+=n;return r}
  if(t===9){const tt=u(),n=i(),r=[];for(let j=0;j<n;j++)r.push(parse(tt));return r}
  if(t===10){const r=Object.create(null);for(let t=u();t;t=u()){const k=str();r[k]=parse(t)}return r}
  if(t===11||t===12){const n=i();p+=n*(t===11?4:8);return null}
  const sizes={2:2,3:4,4:8,5:4,6:8};assert(sizes[t],String(t));p+=sizes[t];return null
 }
 assert.equal(u(),10);str();const data=parse(10)
 const s=data.Level.Sections.find(s=>s.Y===Math.floor(y/16));return s?s.Blocks[mod(y,16)*256+mod(zz,16)*16+mod(x,16)]:0
}

