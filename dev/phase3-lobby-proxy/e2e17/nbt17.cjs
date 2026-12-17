const z=require('node:zlib');
module.exports=function has(buf,label){
 try{
 let pos=1,found=false;
 const read=()=>{const v=buf.readInt16BE(pos);pos+=2;return v};
 const n=read();if(n<1||n>256)return false;
 for(let i=0;i<n;i++){
 const id=read();if(id===-1)continue;if(id<0)return false;pos+=3;
 const size=read();if(size===-1)continue;if(size<1||pos+size>buf.length)return false;
 const bytes=z.gunzipSync(buf.subarray(pos,pos+size),{maxOutputLength:65536});
 if(bytes.includes(Buffer.from(label)))found=true;pos+=size;
 }return found&&pos===buf.length;
 }catch{return false}
};
