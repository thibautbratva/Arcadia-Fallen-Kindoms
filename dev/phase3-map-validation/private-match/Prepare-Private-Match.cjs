'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const join=path.join,root='C:/MinecraftFK',phase=join(root,'phase1'),home=__dirname,src=join(home,'..')
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const name=/^[A-Za-z0-9_]{3,16}$/
const checksum=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').toUpperCase()
function roster(spec){
 assert(spec&&typeof spec.host==='string'&&Array.isArray(spec.players))
 assert(spec.players.length>=3&&spec.players.length<=8)
 assert(spec.players.every(p=>name.test(p.name)&&uuid.test(p.uuid)&&['red','blue'].includes(p.team)))
 assert.equal(new Set(spec.players.map(p=>p.name.toLowerCase())).size,spec.players.length)
 assert.equal(new Set(spec.players.map(p=>p.uuid)).size,spec.players.length)
 const host=spec.players.find(p=>p.name===spec.host)
 assert(host)
 const teams=['red','blue'].map(id=>spec.players.filter(p=>p.team===id).map(p=>p.uuid))
 assert(teams.every(t=>t.length>0)&&Math.abs(teams[0].length-teams[1].length)<=1)
 return {host,teams,players:spec.players.map(({name,uuid})=>({name,uuid}))}
}
function recipe(r){
 const cfg=JSON.parse(fs.readFileSync(join(root,'dev/phase2-config-stats/fixtures/game.example.json'),'utf8'))
 cfg.host=r.host.uuid;cfg.paid=false;cfg.version='1.8.9';cfg.mode17=false
 cfg.map={id:'lisiere',world:'lisiere',borderRadius:600}
 for(const [i,b] of [[0,{x:-280,y:68,z:-280,radius:12}],[1,{x:280,y:77,z:-280,radius:12}]]){
  cfg.teams[i].base=b;cfg.teams[i].members=r.teams[i]
 }
 cfg.api={url:'http://127.0.0.1:35918',token:'QA_LOCAL_MATCH_NO_REAL_API_0123456789'}
 return cfg
}
const files=[
 ['Lobby','plugins/ArcadiaGuard.jar',join(phase,'plugins/arcadia-guard/modern/build/libs/ArcadiaGuard-Paper-0.1.0.jar')],
 ['Lobby','config/paper-global.yml',join(phase,'servers/lobby/config/paper-global.yml')],
 ['Panda','plugins/ArcadiaGuard.jar',join(phase,'plugins/arcadia-guard/legacy/build/libs/ArcadiaGuard-PandaSpigot-0.1.0.jar')],
 ['Panda','plugins/ArcadiaFK.jar',join(root,'dev/phase2-platform/proofs/03-equipes/ArcadiaFK-Legacy-QA-0.2.0-dev.jar')],
 ['Panda','plugins/FKSpawn.jar',join(src,'FKSpawn-QA.jar')],
 ['Velocity','plugins/LisiereRoster-QA.jar',join(home,'LisiereRoster-QA.jar')],
 ['Velocity','plugins/ArcadiaProxy.jar',join(root,'dev/route-slots/build/ArcadiaProxy-0.1.0.jar')],
 ...['ViaVersion-5.13.0.jar','ViaBackwards-5.13.0.jar','ViaRewind-4.2.1.jar'].map(f=>['Lobby','plugins/'+f,join(root,'downloads',f)])
]
const terrain=fs.readFileSync(join(src,'Lisiere.SHA256'),'utf8').trim().split(/\r?\n/).map(s=>s.split('  ',2))
function verify(){
 for(const [,f,p] of files)assert(fs.statSync(p).isFile(),f)
 assert.equal(checksum(files[3][2]),'8B8C5327DB48A44BCD17D991FEC711C7F6238A77734D7BB46AD845147E4848A8')
 for(const [h,p] of terrain)assert.equal(checksum(join(src,p)),h)
}
const pos={
 Velocity:35920,
 Lobby:35921,
 Panda:35922
}
function prepare(incoming,synthetic=false){
 const r=roster(incoming);verify()
 const dir=fs.mkdtempSync(join(home,synthetic?'fixture-static-':'protected-'))
 const write=(d,f,c)=>{const a=join(dir,d,f);fs.mkdirSync(path.dirname(a),{recursive:true});fs.writeFileSync(a,c,{flag:'wx'})}
 for(const [area,f,p] of files)write(area,f,fs.readFileSync(p))
 for(const [,p] of terrain)write('Panda',p,fs.readFileSync(join(src,p)))
 for(const [area,port] of Object.entries(pos))if(area!=='Velocity'){
  write(area,'server.properties',[
    'server-ip=127.0.0.1','server-port='+port,'online-mode=false','white-list=true','enforce-whitelist=true','enable-query=false','enable-rcon=false',
    'management-server-enabled=false','gamemode=survival','max-players='+r.players.length,'view-distance=4','spawn-protection=16','level-name='+(area==='Panda'?'lisiere':'world'),
    ...(area==='Panda'?['level-seed=2339247','level-type=DEFAULT']:['level-type=minecraft:normal'])
  ].join('\n')+'\n')
  write(area,'whitelist.json',JSON.stringify(r.players,null,2))
  write(area,'spigot.yml','settings:\n  bungeecord: true\n')
  write(area,'plugins/bStats/config.yml','enabled: false\n')
 }
 const v=fs.readFileSync(join(phase,'servers/velocity/velocity.toml'),'utf8')
  .replace(/^\s*bind\s*=.*$/m,'bind = "127.0.0.1:'+pos.Velocity+'"')
  .replace(/^\s*lobby\s*=.*$/m,'lobby = "127.0.0.1:'+pos.Lobby+'"')
  .replace(/^fk-[12] = .*\r?\n/gm,'')
  .replace('try = ["lobby"]','fk-1 = "127.0.0.1:'+pos.Panda+'"\ntry = ["lobby"]')
 assert.match(v,/^online-mode = true$/m)
 assert.match(v,/^player-info-forwarding-mode = "BUNGEEGUARD"$/m)
 assert.match(v,/^bind = "127.0.0.1:35920"$/m)
 write('Velocity','velocity.toml',v)
 write('Velocity','forwarding.secret',crypto.randomBytes(32).toString('hex'))
 write('Velocity','lisiere-allowlist.txt',r.players.map(p=>p.uuid).join('\n')+'\n')
 write('Velocity','arcadia-qa-slots.template.json',JSON.stringify({expiresAt:null,players:r.players.map(p=>p.uuid),slots:{'fk-1':'1.8.9'}},null,2))
 write('Velocity','plugins/bStats/config.yml','enabled: false\n')
 write('Panda','game.json',JSON.stringify(recipe(r),null,2))
 write('','STAGING.txt','Prepared only. Deliberately no eula.txt and no live expiring route grant. Never change online-mode on Velocity.\n')
 return dir
}
function self(){
 const ps=['QAHost','QAAlly','QAOther'].map((name,i)=>({name,uuid:'00000000-0000-4000-8000-00000000000'+(i+1),team:i<2?'red':'blue'}))
 const r=roster({host:'QAHost',players:ps})
 const c=recipe(r);assert.equal(c.host,ps[0].uuid);assert.equal(c.map.borderRadius,600);assert.equal(c.teams[0].members.length,2)
 assert.equal(c.teams[1].base.y,77);assert.equal(c.paid,false)
 for(const bad of [{host:'QAHost',players:ps.slice(0,2)},{host:'Unknown',players:ps},{host:'QAHost',players:[ps[0],ps[0],ps[2]]}])assert.throws(()=>roster(bad))
 verify()
 console.log('PASS roster, configurations, 2 camps, no payment, SHA256 verified; no socket or Java process launched')
}
if(process.argv[2]==='--check')self()
else if(process.argv[2]==='--check-assembled'){
 const ps=['QAHost','QAAlly','QAOther'].map((name,i)=>({name,uuid:'00000000-0000-4000-8000-00000000000'+(i+1),team:i<2?'red':'blue'}))
 const dir=prepare({host:'QAHost',players:ps},true)
 const read=(...p)=>fs.readFileSync(join(dir,...p),'utf8')
 for(const area of ['Lobby','Panda']){
  assert.match(read(area,'server.properties'),/^server-ip=127\.0\.0\.1$/m)
  assert.match(read(area,'server.properties'),/^white-list=true$/m)
  assert.equal(JSON.parse(read(area,'whitelist.json')).length,3)
  assert(!fs.existsSync(join(dir,area,'eula.txt')))
 }
 const v=read('Velocity','velocity.toml')
 for(const ls of ['bind = "127.0.0.1:35920"','lobby = "127.0.0.1:35921"','fk-1 = "127.0.0.1:35922"','online-mode = true','player-info-forwarding-mode = "BUNGEEGUARD"'])assert(v.includes(ls),ls)
 assert(!fs.existsSync(join(dir,'Velocity','arcadia-qa-slots.json')))
 assert.equal(JSON.parse(read('Velocity','arcadia-qa-slots.template.json')).expiresAt,null)
 for(const [h,p] of terrain)assert.equal(checksum(join(dir,'Panda',p)),h)
 const g=JSON.parse(read('Panda','game.json'))
 assert.equal(g.map.id,'lisiere');assert.equal(g.paid,false);assert.equal(g.host,ps[0].uuid)
 assert.equal(g.teams[0].members.length,2);assert.equal(g.teams[1].members.length,1)
 console.log('PASS actual staging file assembly with synthetic roster; loopback, online-only gate, no EULA, no route grant, no listeners: '+path.basename(dir))
}
else if(process.argv[2]==='--prepare-protected'){
 assert(process.argv[3],'An operator-verified official roster JSON is required')
 assert(process.env.ARCADIA_ROSTER_OFFICIAL_VERIFIED==='yes','No official roster verified by operator')
 console.log(prepare(JSON.parse(fs.readFileSync(process.argv[3],'utf8'))))
}else throw Error('Usage: node Prepare-Private-Match.cjs --check | --prepare-protected <verified roster.json>')


