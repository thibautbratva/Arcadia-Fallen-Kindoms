const net=require("node:net");
function vi(n){let a=[];do{let b=n&127;n>>>=7;a.push(b|(n?128:0));}while(n);return Buffer.from(a);}
function txt(s){const b=Buffer.from(s);return Buffer.concat([vi(b.length),b]);}
function packet(...args){const b=Buffer.concat(args);return Buffer.concat([vi(b.length),b]);}
function ping(name){
 return new Promise((ok,fail)=>{
 const socket=net.createConnection({host:"127.0.0.1",port:36340},()=>{
 const port=Buffer.alloc(2);port.writeUInt16BE(36340);
 socket.write(Buffer.concat([packet(vi(0),vi(47),txt("localhost"),port,vi(2)),packet(vi(0),txt(name))]));
 });
 let b=Buffer.alloc(0);
 socket.on("data",x=>{b=Buffer.concat([b,x]);let i=0,n=0;while(i<b.length){const v=b[i];n+=(v&127)*2**(7*i);i++;if(v<128){if(b.length>=i+n){ok({id:b[i],payload:b.subarray(i+1,i+n).toString()});socket.destroy();}break;}}});
 socket.on("error",fail);socket.setTimeout(8000,()=>{socket.destroy();fail(Error("timeout"));});socket.on("close",()=>fail(Error("closed")));
 });
}
async function run(){
 if(began)return;began=true;
 try{
 const unlisted=await ping("UnknownQATest");
 if(unlisted.id!==0||!unlisted.payload.includes("invitation"))throw Error("unexpected unlisted response "+unlisted.id);
 console.log("PASS protocol-47 rejects unlisted player before lobby");
 const official=await ping("Staff1");
 if(official.id!==1)throw Error("official did not require a Mojang encryption handshake: "+official.id);
 console.log("PASS reserved official account requires encryption handshake in mixed mode; no real authentication attempted");
 passed=true;
 }catch(e){console.error(e.message);}
 finally{stop();}
}
