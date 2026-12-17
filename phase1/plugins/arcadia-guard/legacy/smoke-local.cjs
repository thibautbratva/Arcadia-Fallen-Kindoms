'use strict';
const fs = require('node:fs');
const os = require('node:os');
const {join, resolve} = require('node:path');
const assert = require('node:assert/strict');
const {spawn, execFileSync} = require('node:child_process');
const net = require('node:net');
const {randomBytes} = require('node:crypto');

const workspace = resolve(__dirname, '..', '..', '..');
const panda = join(workspace,'work','panda','cache','patched_1.8.8.jar');
const java25 = 'C:\\MinecraftFK\\runtime\\jdk-25\\bin\\java.exe';
const vanilla = 'C:\\MinecraftFK\\downloads';
const java8 = 'C:\\Program Files\\Java\\jre1.8.0_503\\bin\\java.exe';
const guard = resolve(process.argv[2] || '');
assert(fs.statSync(guard).isFile());
const profiles = [{name:'1.8.9', java:java8, port:35787, via:false},{name:'1.7.10', java:java25,port:35788,via:true}];

function tcp() {
    return execFileSync('netstat.exe',['-ano','-p','tcp'],{windowsHide:true,encoding:'utf8'}).split(/\r?\n/)
        .map(l=>l.trim().split(/\s+/)).filter(fields=>fields[0]==='TCP');
}
function varInt(n) {
    const bytes=[];
    do { let next=n&127; n >>>= 7; bytes.push(n?next|128:next); } while(n);
    return Buffer.from(bytes);
}
function getInt(b,i=0) {
    let n=0,shift=0;
    for (;i<b.length;i++,shift+=7) {
        if(shift>=35) throw new Error('varint');
        n |= (b[i]&127)<<shift;
        if(!(b[i]&128)) return [n,i+1];
    }
    return [];
}
function status(port) {
    return new Promise((ok,fail)=>{
        const client=net.connect({host:'127.0.0.1',port});
        client.setTimeout(3000,()=>client.destroy(new Error('status timeout')));
        client.on('error',fail);
        let b=Buffer.alloc(0);
        client.on('end',()=>fail(new Error('status disconnected')));
        client.on('connect',()=>{
            const host=Buffer.from('127.0.0.1');
            const tail=Buffer.from([port>>8,port&255,1]);
            const handshake=Buffer.concat([Buffer.from([0,47]),varInt(host.length),host,tail]);
            client.write(Buffer.concat([varInt(handshake.length),handshake,Buffer.from([1,0])]));
        });
        client.on('data',d=>{
            try {
                b=Buffer.concat([b,d]);
                const [size,body]=getInt(b);
                assert(b.length<=65536,'status oversized');
                if(size===undefined || b.length<size+body) return;
                const [id,offset]=getInt(b,body);
                assert.equal(id,0);
                const [len,start]=getInt(b,offset);
                assert.equal(len,b.length-start);
                ok(JSON.parse(b.subarray(start).toString('utf8')));
                client.destroy();
            } catch(e) {client.destroy(e);}
        });
    });
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function run(profile) {
    assert(os.freemem()>=4*1024**3,'Not enough free memory');
    assert(!tcp().some(x=>x[1].endsWith(':'+profile.port)),'Port already bound');
    const dir=fs.mkdtempSync(join(workspace,'work','smoke-'+profile.name+'-'));
    const plugs=join(dir,'plugins');
    fs.mkdirSync(plugs);
    fs.copyFileSync(guard,join(plugs,'ArcadiaGuard.jar'));
    const key=join(dir,'proxy-fixture.txt');
    fs.writeFileSync(key,randomBytes(32).toString('hex'));
    fs.writeFileSync(join(dir,'eula.txt'),'eula=true\n');
    fs.writeFileSync(join(dir,'server.properties'),[
        'server-ip=127.0.0.1','server-port='+profile.port,'online-mode=false','white-list=true',
        'max-players=2','enable-query=false','enable-rcon=false','snooper-enabled=false','view-distance=3',
        'generate-structures=false','level-type=FLAT','allow-nether=false','motd=Arcadia local smoke '+profile.name,'',
    ].join('\n'));
    fs.writeFileSync(join(dir,'spigot.yml'),'settings:\n  bungeecord: true\n');
    fs.writeFileSync(join(dir,'bukkit.yml'),'settings:\n  allow-end: false\n');
    if(profile.via) {
        for(const name of ['ViaVersion-5.13.0','ViaBackwards-5.13.0','ViaRewind-4.2.1']){
            fs.copyFileSync(join(vanilla,name+'.jar'),join(plugs,name+'.jar'));
        }
        const via=join(plugs,'ViaVersion');
        fs.mkdirSync(via);
        fs.writeFileSync(join(via,'config.yml'),'check-for-updates: false\n');
    }
    const p=spawn(profile.java,['-Xms256m','-Xmx768m','-Darcadia.forwarding.file='+key,'-jar',panda,'nogui'],
        {cwd:dir,windowsHide:true,stdio:['pipe','pipe','pipe']});
    let log='', outcome, force=false;
    const file=fs.openSync(join(dir,'smoke.log'),'a');
    p.stdout.on('data',d=>{log+=d.toString();fs.writeSync(file,d);});
    p.stderr.on('data',d=>{log+=d.toString();fs.writeSync(file,d);});
    p.stdin.on('error',()=>{});
    const closed=new Promise((done)=>{p.once('close',(code,signal)=>{outcome={code,signal};done();});
        p.once('error',error=>{outcome={error:error.message};done();});});
    try {
        const deadline=Date.now()+95000;
        while(!log.includes('Done (') && !outcome && Date.now()<deadline) {
            assert(!/Starting Minecraft server on (?!127\.0\.0\.1:)/.test(log),'Unexpected bind reported');
            await sleep(250);
        }
        assert(!outcome && log.includes('Done ('),'Server did not reach Done: '+JSON.stringify(outcome)+'; '+dir);
        const sockets=tcp();
        const listeners=sockets.filter(x=>x.at(-1)===String(p.pid)&&x[2].endsWith(':0')).map(x=>x[1]);
        if (!listeners.length) console.log({pid:p.pid, found:sockets.filter(x=>x[1].endsWith(':'+profile.port))});
        assert.deepEqual(listeners,['127.0.0.1:'+profile.port],'Expected loopback-only bind; got '+JSON.stringify(listeners));
        assert(log.includes('Garde legacy active'),'Guard not enabled');
        assert(!/Could not load|Error occurred while enabling/.test(log),'Plugin load error; '+dir);
        if(profile.via) {
            for(const name of ['ViaVersion','ViaBackwards','ViaRewind']) {
                assert(log.includes('['+name+'] Enabling'),'Missing '+name+'; '+dir);
            }
        }
        const ping=await status(profile.port);
        assert.equal(ping.players.online,0);
        assert(JSON.stringify(ping.description).includes('Arcadia local smoke'),'Unexpected status description');
        assert(typeof ping.version.protocol==='number','No advertised protocol');
        console.log(profile.name+': Done, '+listeners[0]+', ArcadiaGuard'+(profile.via?' + ViaVersion/Backwards/Rewind':'')+', status '+ping.version.name+' protocol '+ping.version.protocol+'; '+dir);
    } finally {
        if (!outcome) p.stdin.end('stop\n');
        const timer=setTimeout(()=>{if(!outcome){force=true;p.kill();}},35000);
        await closed;
        clearTimeout(timer);
        fs.closeSync(file);
        fs.unlinkSync(key);
    }
    assert(!force && outcome.code===0 && log.includes('Stopping server'),'Unclean stop: '+JSON.stringify(outcome));
    assert(!tcp().some(x=>x.at(-1)===String(p.pid)&&x[2].endsWith(':0')),'Process still owns listeners');
    console.log(profile.name+': graceful stop exit 0');
}
(async()=>{
    for(const profile of profiles) await run(profile);
})().catch(err=>{console.error(err.message);process.exitCode=1;});
