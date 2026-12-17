const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
// This wrapper only copies the known synthetic fixture and never accepts a path/roster from its caller.
assert.deepEqual(process.argv.slice(2),['--qa-synthetic-only']);
const home=__dirname, original=path.join(home,'lisiere-e2e-sffKrP');
const base=fs.mkdtempSync(path.join(home,'qa-human-'));
const proxy=path.join(original,'proxy');
const roster=fs.readFileSync(path.join(proxy,'mixed-roster.csv'),'utf8');
assert.ok(roster.startsWith('Staff1,official,')&&roster.includes('ArcGuest8Qa47,guest,')&&roster.includes('GuestOther,guest,'));
const files={auth:path.join(proxy,'plugins/librelogin/user-data.db'),eula:path.join(original,'match/eula.txt')};
assert.equal(fs.readFileSync(files.eula,'utf8').trim(),'eula=true');
const rows=roster.trim().split(/\r?\n/).map(x=>x.split(','));
const host=rows[0][2], name='GuestOther', expected=(()=>{const b=require('crypto').createHash('md5').update('OfflinePlayer:'+name).digest();b[6]=(b[6]&15)|48;b[8]=(b[8]&63)|128;return b.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');})();
rows[2][2]=expected;
assert.ok(rows[2][0]===name);
fs.writeFileSync(path.join(base,'mixed-roster.csv'),rows.map(r=>r.join(',')).join('\n')+'\n',{flag:'wx'});
const actor={stage:base,auth:files.auth,eula:files.eula,minutes:5,game:{host,players:rows.map((r,i)=>({uuid:r[2],team:i===2?'blue':'red'})),whitelist:rows.map(r=>({name:r[0],uuid:r[2]}))}};
const replacement='const actor='+JSON.stringify(actor)+';';
let src=fs.readFileSync(path.join(home,'human-launch.cjs'),'utf8');
const anchor="const actor=require('./human-gate.cjs').verify(profile,action,explicit);";
assert.ok(src.includes(anchor));src=src.replace(anchor,replacement).replace("'human-session-'","'qa-human-session-'");
const callback=`
 assert.doesNotMatch(proxy.p.spawnargs.join(' '),/signup=true/);
 console.log('PASS actual launcher ready with public in-game signup disabled');
 const authPath=join(p,'plugins/librelogin/user-data.db');
 let sqlite=new DatabaseSync(authPath,{readOnly:true});
 const query="SELECT count(*) AS ok FROM librepremium_data WHERE uuid=? AND last_nickname=? AND hashed_password IS NOT NULL AND premium_uuid IS NULL";
 const count=()=>Number(sqlite.prepare(query).get(${JSON.stringify(expected)},${JSON.stringify(name)}).ok);
 assert.equal(count(),0);
 const syntheticPassword='ArcadiaQA#'+crypto.randomBytes(16).toString('hex');
 proxy.p.stdin.write('librelogin user register '+${JSON.stringify(name)}+' '+syntheticPassword+'\\n');
 try{await wait(()=>count()===1,15000);}finally{sqlite.close();proxy.log=proxy.log.replaceAll(syntheticPassword,'[QA_REDACTED]');}
 assert.doesNotMatch(proxy.log,/Exception.*register/i);
 console.log('PASS console-only guest enrollment created expected UUID plus a password hash, without returning or logging credentials');
 return;
`;
const mark=" const input=require('node:readline').createInterface({input:process.stdin,terminal:false});";
assert.ok(src.includes(mark));src=src.replace(mark,callback+'\n'+mark);
// The copy resides beside the original for relative module imports; it is never used for a human stage.
const qascript=path.join(home,path.basename(base)+'-runtime.cjs');
fs.writeFileSync(qascript,src,{flag:'wx'});
const child=cp.spawn(process.execPath,[qascript,'--start-local',path.basename(base),'--qa-synthetic-only'],{windowsHide:true,stdio:'inherit'});
child.on('close',(code)=>{process.exitCode=code??1;});child.on('error',()=>{process.exitCode=1;});
