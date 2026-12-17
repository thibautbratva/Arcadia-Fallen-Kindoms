const cp=require("node:child_process");
const p=cp.spawn("C:/MinecraftFK/runtime/jdk-25/bin/java.exe",["-Xmx512m","-Darcadia.mixed.qa=true","-Darcadia.edge.enabled=true","-jar","C:/MinecraftFK/downloads/velocity-4.4.1-1.jar"], {windowsHide:true,env:{...process.env,ARCADIA_MIXED_PROXY_BEARER:require("crypto").randomBytes(32).toString("hex")}});
let asked=false;
let out=""; let passed=false; let began=false;
const stop=()=>{if(!asked){asked=true;p.stdin.write("shutdown\n");}};
const timer=setTimeout(stop,34000);
const kill=setTimeout(()=>p.kill(),47000);
for(const stream of [p.stdout,p.stderr])stream.on("data",chunk=>{process.stdout.write(chunk);out+=chunk;if(/Listening on \/127\.0\.0\.1:36340/.test(out))run()});
p.on("exit",(c)=>{clearTimeout(timer);clearTimeout(kill);if(!passed||c!==0||!/Listening on \/127\.0\.0\.1:36340/.test(out))process.exitCode=1;});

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
 await new Promise(r=>setTimeout(r,4500)); const official=await ping("Staff1");
 if(official.id!==1)throw Error("official did not require a Mojang encryption handshake: "+official.id+" "+official.payload);
 console.log("PASS reserved official account requires encryption handshake in mixed mode; no real authentication attempted");
 passed=true;
 }catch(e){console.error(e.message);}
 finally{stop();}
}



