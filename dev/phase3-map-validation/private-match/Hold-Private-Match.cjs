'use strict'
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{spawn}=require('node:child_process')
const join=path.join,root='C:/MinecraftFK',host='127.0.0.1',ports={Velocity:35920,Lobby:35921,Panda:35922}
const java25=join(root,'runtime/jdk-25/bin/java.exe'),java8='C:/Program Files (x86)/Common Files/Oracle/Java/java8path/java.exe'
const jars={Velocity:'velocity-4.4.1-1.jar',Lobby:'paper-26.3-277.jar',Panda:'pandaspigot-227.jar'}
const sha=s=>crypto.createHash('sha256').update(s).digest('hex')
const read=f=>fs.readFileSync(f,'utf8')
const lines=s=>s.split(/\r?\n/)
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
function signedRoster(white,allow,game){
 const r=JSON.parse(white),ids=r.map(p=>p.uuid),names=r.map(p=>p.name.toLowerCase())
 assert(r.length>=3&&r.length<=8&&r.every(p=>/^[a-z0-9_]{3,16}$/i.test(p.name)&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(p.uuid)))
 assert.equal(new Set(ids).size,r.length);assert.equal(new Set(names).size,r.length)
 assert.deepEqual(lines(allow).filter(Boolean).sort(),[...ids].sort())
 assert.equal(game.map.id,'lisiere');assert.equal(game.map.world,'lisiere');assert.equal(game.map.borderRadius,600);assert.equal(game.version,'1.8.9');assert.equal(game.paid,false);assert(ids.includes(game.host))
 assert(game.teams.length===2&&game.teams.every(t=>t.members.length>0))
 assert(Math.abs(game.teams[0].members.length-game.teams[1].members.length)<=1)
 assert.deepEqual(game.teams.flatMap(t=>t.members).sort(),[...ids].sort())
 return r
}
function matchLine(s,n){return new RegExp('(?:^|\\s)'+esc(n)+'\\[/127\\.0\\.0\\.1:\\d+\\] logged in with entity id \\d+ at \\(\\[lisiere\\]0\\.5, 70\\.0, 0\\.5\\)$','m').test(s)}
function arriving(velocity,panda,roster){
 return roster.filter(p=>new RegExp(esc(p.name)+' -> fk-1 has connected(?:\\s|$)').test(velocity)&&matchLine(panda,p.name)&&!panda.split('\n').slice(panda.split('\n').findLastIndex(l=>matchLine(l,p.name))+1).some(l=>l.includes(p.name+' lost connection:')||l.includes(p.name+' left the game'))).length
}
function profile(arg){
 assert(/^protected-[A-Za-z0-9_-]+$/.test(arg||''),'Only protected-* target by basename, never a fixture or arbitrary path')
 const p=join(__dirname,arg)
 assert.equal(path.dirname(fs.realpathSync(p)),fs.realpathSync(__dirname))
 assert(fs.statSync(p).isDirectory())
 return p
}
function verify(p,approved=true){
 const at=(...f)=>join(p,...f)
 const texts={white:read(at('Panda','whitelist.json')),allow:read(at('Velocity','lisiere-allowlist.txt')),game:read(at('Panda','game.json'))}
 const game=JSON.parse(texts.game),r=signedRoster(texts.white,texts.allow,game)
 assert.deepEqual(JSON.parse(read(at('Lobby','whitelist.json'))),r)
 const tpl=JSON.parse(read(at('Velocity','arcadia-qa-slots.template.json')))
 assert.equal(tpl.expiresAt,null);assert.deepEqual(tpl.slots,{'fk-1':'1.8.9'});assert.deepEqual(tpl.players.sort(),r.map(p=>p.uuid).sort())
 const velocity=read(at('Velocity','velocity.toml'))
 for(const [k,v] of Object.entries({bind:'"'+host+':'+ports.Velocity+'"',lobby:'"'+host+':'+ports.Lobby+'"','fk-1':'"'+host+':'+ports.Panda+'"','online-mode':'true','player-info-forwarding-mode':'"BUNGEEGUARD"'})){
  assert.deepEqual(lines(velocity).map(s=>s.trim()).filter(s=>s.startsWith(k+' = ')),[k+' = '+v],k)
 }
 for(const a of ['Lobby','Panda']){
  const props=lines(read(at(a,'server.properties')))
  for(const [k,v] of Object.entries({'server-ip':host,'server-port':ports[a],'online-mode':'false','white-list':'true','enable-rcon':'false','enable-query':'false','management-server-enabled':'false'}))assert.deepEqual(props.filter(s=>s.startsWith(k+'=')),[k+'='+v])
  if(a==='Panda')assert.deepEqual(props.filter(s=>s.startsWith('level-name=')),['level-name=lisiere'])
 }
 const seal=sha(JSON.stringify({white:texts.white,allow:texts.allow,game:texts.game}))
 if(approved){
  const approval=JSON.parse(read(at('approval.json')))
  assert.deepEqual(Object.keys(approval).sort(),['eulaReviewed','rosterSha256'])
  assert.equal(approval.eulaReviewed,true)
  assert.equal(approval.rosterSha256,seal,'Roster/game changed since approval')
  for(const a of ['Lobby','Panda'])assert.deepEqual(lines(read(at(a,'eula.txt'))).filter(l=>l.startsWith('eula=')),['eula=true'])
 }
 return {r,seal,tpl,game}
}
const canListen=port=>new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(port,host,()=>s.close(resolve));})
async function run(p){
 const at=(...f)=>join(p,...f)
 const {r,tpl,game}=verify(p)
 assert.equal(process.env.ARCADIA_START_PRIVATE_MATCH,'approved','Explicit start approval missing')
 assert(os.freemem()>=7*1024**3,'Need 7 GiB of RAM free')
 for(const v of Object.values(ports))await canListen(v)
 const runPath=at('run.active'), token=crypto.randomBytes(16).toString('hex')
 fs.writeFileSync(runPath,JSON.stringify({runner:process.pid,token}),{flag:'wx'})
 let quit=false,joined=false,notBefore=Date.now(),lastCount=-1
 const vm=[],out={};const route=at('Velocity','arcadia-qa-slots.json')
 let routeOwned=false
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>quit=true)
 const stopRequested=()=>quit||(fs.existsSync(at('stop.request'))&&read(at('stop.request')).trim()===token)
 const watchdog=()=>{for(const child of vm)if(child.error||child.p.exitCode!==null||child.p.signalCode!==null)throw Error(child.area+' stopped unexpectedly');if(stopRequested())throw Error('Local stop requested');}
 try{
  fs.writeFileSync(route,JSON.stringify({...tpl,expiresAt:new Date(Date.now()+16*60000).toISOString()}),{flag:'wx'});routeOwned=true
  for(const a of ['Lobby','Panda','Velocity']){
   watchdog()
   const fd=fs.openSync(at(a,'launcher.log'),'wx')
   const flags=['-XX:+UseSerialGC','-Xms128m','-Xmx'+(a==='Velocity'?384:768)+'m','-Dterminal.jline=false','-Dterminal.ansi=false']
   flags.push(a==='Velocity'?'-Darcadia.qa.slots.file='+route:'-Darcadia.forwarding.file='+at('Velocity','forwarding.secret'))
   const child=spawn(a==='Panda'?java8:java25,[...flags,'-jar',join(root,'downloads',jars[a]),...(a==='Velocity'?[]:['nogui'])],{cwd:at(a),stdio:['pipe',fd,fd],windowsHide:true})
   fs.closeSync(fd);const item={area:a,p:child};vm.push(item)
   child.on('error',e=>item.error=e);child.stdin.on('error',()=>{})
   const logfile=at(a,'launcher.log');out[a]=logfile
   const until=Date.now()+100000
   while(Date.now()<until){watchdog();const s=read(logfile);if(/Done \(/.test(s)&&s.includes(host+':'+ports[a])){
     if(a==='Velocity'){assert.match(s,/Loaded plugin lisiere-roster/i);assert.match(s,/Loaded plugin arcadiaproxy/i);assert.doesNotMatch(s,/running in offline mode/i)}
     if(a==='Panda'){assert.match(s,/FK_BINDING_READY/);assert.match(s,/Enabling FKSpawn/i)}
     break
   }await sleep(350)}
   assert(Date.now()<until,'Readiness timeout: '+a)
  }
  console.log('READY for authorized local Java 1.8.9 sessions on '+host+':'+ports.Velocity+'; /fkqa fk-1; do not share outside machine')
  notBefore=Date.now()
  while(Date.now()-notBefore<10*60000){
   watchdog();const count=arriving(read(out.Velocity),read(out.Panda),r)
   if(count!==lastCount){console.log(count+'/'+r.length+' authorized safe spawns currently observed');lastCount=count}
   if(count===r.length){joined=true;break}
   await sleep(600)
  }
  assert(joined,'Join timeout; actual correlated connections required')
  console.log('MATCH READY: full authorized roster on Lisiere; host may use /fk start')
  const expiry=Date.now()+Math.min(2*60*60,game.rules.maxSeconds+120)*1000
  while(Date.now()<expiry&&!stopRequested()){
   watchdog()
   if(/FK_EVENT state=FINISHED/.test(read(out.Panda))){console.log('Native match FINISHED');break}
   await sleep(800)
  }
 }finally{
  for(const {area,p:child} of vm.reverse())if(child.pid&&child.exitCode===null&&!child.signalCode){
   child.stdin.write(area==='Velocity'?'shutdown\n':'stop\n')
   for(let i=0;i<80&&child.exitCode===null&&!child.signalCode;i++)await sleep(250)
   if(child.exitCode===null&&!child.signalCode){child.kill();for(let i=0;i<20&&child.exitCode===null&&!child.signalCode;i++)await sleep(150)}
   console.log(area+' exit '+child.exitCode+' '+(child.signalCode||''))
  }
  const clean=vm.every(c=>!c.p.pid||c.p.exitCode!==null||!!c.p.signalCode)
  if(clean&&routeOwned)fs.unlinkSync(route)
  if(clean)fs.renameSync(runPath,at('run.closed'))
  else console.error('Child exit uncertain; run.active retained, do not restart')
 }
}
function self(){
 const roster=[{name:'SampleHost'},{name:'SampleAlly'},{name:'SampleOther'}]
 const v=roster.map(p=>p.name+' -> fk-1 has connected').join('\n')
 const w=roster.map((p,i)=>p.name+'[/127.0.0.1:23456] logged in with entity id '+i+' at ([lisiere]0.5, 70.0, 0.5)').join('\n')
 assert.equal(arriving(v,w,roster),3)
 assert.equal(arriving(v,w+'\nSampleAlly lost connection: bye',roster),2)
 assert.equal(arriving('',w,roster),0);assert.equal(arriving(v,w.replace('70.0','-1.0'),roster),2)
 assert.throws(()=>profile('fixture-static-denied'))
  for(const entry of fs.readdirSync(__dirname,{withFileTypes:true}).filter(i=>i.isDirectory()&&i.name.startsWith('fixture-static-'))){
   const f=join(__dirname,entry.name);verify(f,false);assert.throws(()=>verify(f,true));assert(!fs.existsSync(join(f,'run.active')))
 }
 console.log('PASS assembled held-profile preflight, missing-approval denial, mock correlation/unsafe spawn/disconnection and profile pinning; no socket started')
}
const [action,arg]=process.argv.slice(2)
;(async()=>{
 if(action==='--self-test')return self()
 const p=profile(arg)
 if(action==='--approval-digest')return console.log(verify(p,false).seal)
 if(action==='--check'){verify(p);console.log('PASS checks; no bind attempted');return}
 if(action==='--stop'){
  const r=JSON.parse(read(join(p,'run.active')));assert(/^[a-f0-9]{32}$/.test(r.token))
  fs.writeFileSync(join(p,'stop.request'),r.token,{flag:'wx'});console.log('Runner notified; verify exit, do not kill other JVMs');return
 }
 if(action==='--start')return run(p)
 throw Error('Usage: --self-test | --approval-digest | --check | --start | --stop <protected-profile>')
})().catch(e=>{console.error(e.message);process.exitCode=1})

