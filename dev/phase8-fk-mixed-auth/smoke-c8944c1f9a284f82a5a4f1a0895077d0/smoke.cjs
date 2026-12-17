const cp=require("node:child_process");
const p=cp.spawn("C:/MinecraftFK/runtime/jdk-25/bin/java.exe",["-Xmx512m","-Darcadia.mixed.qa=true","-Darcadia.edge.enabled=true","-jar","C:/MinecraftFK/downloads/velocity-4.4.1-1.jar"], {windowsHide:true,env:{...process.env,ARCADIA_MIXED_PROXY_BEARER:require("crypto").randomBytes(32).toString("hex")}});
let asked=false;
let out="";
const stop=()=>{if(!asked){asked=true;p.stdin.write("shutdown\n");}};
const timer=setTimeout(stop,34000);
const kill=setTimeout(()=>p.kill(),47000);
for(const stream of [p.stdout,p.stderr])stream.on("data",chunk=>{process.stdout.write(chunk);out+=chunk;if(/Listening on \/127\.0\.0\.1:36340/.test(out))setTimeout(stop,4000)});
p.on("exit",(c)=>{clearTimeout(timer);clearTimeout(kill);if(c!==0||!/Listening on \/127\.0\.0\.1:36340/.test(out))process.exitCode=1;});
