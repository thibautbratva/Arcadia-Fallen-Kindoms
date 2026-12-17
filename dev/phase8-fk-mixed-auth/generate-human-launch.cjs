const fs=require('fs');let s=fs.readFileSync('lisiere-e2e.cjs','utf8');
const replace=(a,b)=>{if(!s.includes(a))throw Error('Missing source anchor: '+a);s=s.replace(a,b);};
const a=s.indexOf('const reference='),b=s.indexOf('function output',a);if(a<0||b<a)throw Error('Unexpected base');
s=s.slice(0,a)+`
const [action,profile,explicit,...extra]=process.argv.slice(2);
assert.ok(extra.length===0&&['--check','--start-local'].includes(action),'Use --check or --start-local against one human-stage directory');
const actor=require('./human-gate.cjs').verify(profile,action,explicit);
if(!actor)process.exit(0);

`+s.slice(b);
replace("const guest='ArcGuest8Qa47';const staff='Staff1';","const staffId=actor.game.host;");
replace("password='Fk'+crypto.randomBytes(12).toString('hex')+'#1',","");
replace("o.log.replaceAll(password,'[TEST_PASSWORD_REMOVED]')","o.log.replace(/^.*(?:\\/(?:login|register)\\s+|[Bb]earer\\s+).*$/gm,'[redacted]')");
replace("'lisiere-e2e-'","'human-session-'");
replace("staffId=crypto.randomUUID(),","");
replace(",other=uuidOf('GuestOther')","");
replace("let current,serv,bot;let grants=0,queue,repo,lease,db;","let current,serv,queue,repo,lease,db;");
replace("const eula=fs.readFileSync(join(fixture,'panda/eula.txt'),'utf8');assert.equal(eula.trim(),'eula=true');","const eula=fs.readFileSync(actor.eula,'utf8');");
replace("JSON.stringify([{name:guest,uuid:uuidOf(guest)}])","JSON.stringify(actor.game.whitelist)");
replace("'max-players=5'","'max-players=8'");
replace("[staffId,uuidOf(guest)]","actor.game.players.filter(x=>x.team==='red').map(x=>x.uuid)");
replace("[other]","actor.game.players.filter(x=>x.team==='blue').map(x=>x.uuid)");
replace(s.split(/\r?\n/).find(x=>x.includes("wr(join(p,'mixed-roster.csv')")), " fs.copyFileSync(join(actor.stage,'mixed-roster.csv'),join(p,'mixed-roster.csv'),fs.constants.COPYFILE_EXCL);\n fs.copyFileSync(actor.auth,join(p,'plugins/librelogin/user-data.db'),fs.constants.COPYFILE_EXCL);");
replace("[staffId,uuidOf(guest),other]", "actor.game.players.map(x=>x.uuid)"); replace("[staffId,uuidOf(guest),other]", "actor.game.players.map(x=>x.uuid)");
replace("'-Darcadia.mixed.qa.signup=true',","");
replace(s.split(/\r?\n/).find(x=>x.includes('api.handle=req')),'');replace(' const handle=api.handle.bind(api);','');
replace("const fixture=join(root,'dev/phase2-platform/bots/work/1.8.9-AOANnD');"," fs.writeFileSync(join(actor.stage,'used.json'),JSON.stringify({startedUtc:new Date().toISOString(),scope:'loopback-only'}),{flag:'wx'});");
const tail=s.indexOf(' bot=new Peer');if(tail<0)throw Error('Unexpected base');
s=s.slice(0,tail)+`
 const exactMatch=active.find(x=>x.name==='match');
 await wait(()=>/FK_BINDING_READY/.test(exactMatch.log)&&/FK_EVENT state=WAITING/.test(exactMatch.log));
 queue.ready(lease);
 console.log('READY: only 127.0.0.1:36340 on Machine 141. Use /arcjoin fk-1 after login. Type stop to end.');
 const input=require('node:readline').createInterface({input:process.stdin,terminal:false});
 await new Promise(resolve=>{
  const timeout=setTimeout(done,actor.minutes*60_000);
  const poll=setInterval(()=>{if(active.some(x=>x.p.exitCode!==null))done();},1000);
  function done(){clearTimeout(timeout);clearInterval(poll);input.close();resolve();}
  input.on('line',line=>{if(line.trim()==='stop')done();});input.on('close',done);
 });
})().catch(e=>{console.error(e.message);process.exitCode=1;})
 .finally(async()=>{await stop();serv?.close();db?.close();console.log(current??'No session created');});
`;
fs.writeFileSync('human-launch.cjs',s);



