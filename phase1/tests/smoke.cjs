// Run node tests/smoke.cjs --isolated-eula-reviewed only after approval.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
if(process.argv[2]!=='--isolated-eula-reviewed') throw Error('EULA confirmation required for the temporary Paper server');
const home=path.resolve(__dirname,'..'),source='C:\\MinecraftFK',join=path.join, IP='127.0.0.1';
const java=join(source,'runtime/jdk-25/bin/java.exe'), downloads=join(source,'downloads');
fs.mkdirSync(join(home,'work'),{recursive:true});
const base=fs.mkdtempSync(join(home,'work/smoke-')), proxy=join(base,'velocity'), paper=join(base,'lobby');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function write(f,s){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,s,{flag:'wx'});}
function copy(f,d){fs.mkdirSync(path.dirname(d),{recursive:true});fs.copyFileSync(f,d,fs.constants.COPYFILE_EXCL);}
function read(f){return fs.readFileSync(f,'utf8');}
function varint(n){const a=[];do{const b=n&127;n>>>=7;a.push(n?b|128:b)}while(n);return Buffer.from(a);}
function decode(buf,start){let n=0;for(let i=0;i<5;i++){if(start>=buf.length)return null;const v=buf[start++];n|=(v&127)<<(7*i);if(!(v&128))return [n,start];}throw Error('VarInt overflow');}
function status(port){return new Promise((ok,fail)=>{
    const s=net.connect({port,host:IP});
    let buf=Buffer.alloc(0);
    s.setTimeout(5000,()=>s.destroy(Error('Status timeout')));s.on('error',fail);s.on('end',()=>fail(Error('No status')));
    s.on('connect',()=>{
        const body=Buffer.concat([varint(0),varint(777),varint(IP.length),Buffer.from(IP),Buffer.from([port>>8,port&255,1])]);
        s.write(Buffer.concat([varint(body.length),body,Buffer.from([1,0])]));
    });
    s.on('data',chunk=>{
        try{
            buf=Buffer.concat([buf,chunk]);if(buf.length>524288)throw Error('Too long');
            const total=decode(buf,0);if(!total||buf.length<total[1]+total[0])return;
            const [type,idx]=decode(buf,total[1]);assert.equal(type,0);
            const [len,i]=decode(buf,idx);assert.equal(i+len,total[0]+total[1]);
            const data=JSON.parse(buf.subarray(i,i+len).toString('utf8'));
            assert.equal(typeof data.version.protocol,'number');assert.ok(data.description);
            s.destroy();ok({version:data.version.name,protocol:data.version.protocol});
        }catch(e){s.destroy();fail(e);}
    });
});}
async function available(port){await new Promise((ok,fail)=>{const s=net.createServer();s.once('error',fail);s.listen(port,IP,()=>s.close(ok));});}
const running=new Map();
async function launch(name,dir,port,args){
    const log=join(dir,'smoke.log'),out=fs.openSync(log,'wx');
    const p=spawn(java,['-XX:ActiveProcessorCount=2','-XX:+UseSerialGC','-Xms128m','-Dfile.encoding=UTF-8','-Djava.awt.headless=true','-Dterminal.jline=false','-Dterminal.ansi=false','-Djava.net.preferIPv4Stack=true',...args],{cwd:dir,stdio:['pipe',out,out],windowsHide:true});
    fs.closeSync(out);running.set(p,{name,dir});
    p.stdin.on('error',()=>{});p.on('error',e=>console.error(name,e.message));
    console.log(name,'PID',p.pid);
    const start=Date.now();
    while(Date.now()-start<125000){
        await sleep(900);const logs=read(log);
        if(/Done \(/.test(logs)){
            const info=await status(port);
            console.log(name,'Done + status',JSON.stringify(info));
            if(name==='Paper'){
                for(const plugin of ['ArcadiaGuard','ViaVersion','ViaBackwards','ViaRewind'])assert.match(logs,new RegExp('Enabling '+plugin,'i'));
                assert.doesNotMatch(logs,/No key layers|Cle proxy absente|Error occurred while enabling/i,'Invalid flat world, key or plugin failed');
            }
            else assert.match(logs,/Loaded plugin arcadiaproxy/i);
            return;
        }
        if(p.exitCode!==null||p.signalCode!==null)throw Error(name+' exited '+p.exitCode);
    }throw Error(name+' startup timeout');
}
async function stop(){
    for(const [p,{name}] of [...running.entries()].reverse()){
        if(p.exitCode===null&&!p.signalCode&&p.pid){
            p.stdin.write(name==='Paper'?'stop\n':'shutdown\n');
            for(let i=0;i<50&&p.exitCode===null&&!p.signalCode;i++)await sleep(500);
            if(p.exitCode===null&&!p.signalCode){p.kill();await sleep(1000);}
        }
        console.log(name,'exit',p.exitCode,p.signalCode);
        if(p.exitCode!==0)process.exitCode=1;
    }
}
async function main(){
    console.log('Isolated profile',path.basename(base));
    const a=35831,b=35832; await available(a);await available(b);
    const toml=read(join(home,'servers/velocity/velocity.toml')).replace(':25565"',':'+a+'"').replace(':30000"',':'+b+'"').replace(/^fk-[12] = .*\n/gm,'');
    const props=read(join(home,'servers/lobby/server.properties')).replace('server-port=30000','server-port='+b)+'\nlevel-type=minecraft:flat\ngenerator-settings={"biome":"minecraft:plains","layers":[{"height":1,"block":"minecraft:bedrock"},{"height":2,"block":"minecraft:dirt"},{"height":1,"block":"minecraft:grass_block"}]}\ngenerate-structures=false\nmanagement-server-enabled=false\n';
    const cfg=join(proxy,'velocity.toml'),pcfg=join(paper,'server.properties');
    write(cfg,toml);write(pcfg,props);
    for(const f of ['spigot.yml','config/paper-global.yml'])copy(join(home,'servers/lobby',f),join(paper,f));
    const key=join(proxy,'forwarding.secret');write(key,crypto.randomBytes(32).toString('hex'));
    copy(join(home,'plugins/arcadia-proxy/build/libs/ArcadiaProxy-0.1.0.jar'),join(proxy,'plugins/ArcadiaProxy.jar'));
    copy(join(home,'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar'),join(paper,'plugins/ArcadiaGuard.jar'));
    for(const f of ['ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'])copy(join(downloads,f),join(paper,'plugins',f));
    write(join(paper,'eula.txt'),'eula=true\n');
    write(join(paper,'plugins/bStats/config.yml'),'enabled: false\n');
    const vc=read(cfg),pp=read(pcfg);
    assert.deepEqual(vc.match(/^\s*bind\s*=.*$/gm)?.map(s=>s.trim()),['bind = "127.0.0.1:35831"']);
    assert.deepEqual(vc.match(/^online-mode.*$/gm),['online-mode = true']);
    assert.match(vc,/^lobby = "127.0.0.1:35832"$/m);assert.match(vc,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m);
    assert.deepEqual(pp.match(/^server-ip.*$/gm),['server-ip=127.0.0.1']);
    assert.deepEqual(pp.match(/^server-port.*$/gm),['server-port=35832']);
    for(const key of ['enable-query','enable-rcon','management-server-enabled'])assert.ok(pp.includes(key+'=false'));
    console.log('Preflight: both bind 127.0.0.1 only, online proxy, status checks only');
    try{await launch('Velocity',proxy,a,['-Xmx512m','-jar',join(downloads,'velocity-4.4.1-1.jar')]);}
    catch(e){process.exitCode=1;console.log('Velocity:',e.message);}
    try{await launch('Paper',paper,b,['-Xmx1024m','-Darcadia.forwarding.file='+key,'-jar',join(downloads,'paper-26.3-277.jar'),'--nogui']);}
    catch(e){process.exitCode=1;console.log('Paper:',e.message);}
}
main().catch(e=>{process.exitCode=1;console.error(e.message)}).finally(stop);
