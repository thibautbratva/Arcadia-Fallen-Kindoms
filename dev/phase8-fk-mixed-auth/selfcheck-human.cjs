const crypto=require('crypto'),fs=require('fs'),cp=require('child_process');
const name=()=> 'AA'+crypto.randomBytes(5).toString('hex');
const host=name();
const input={schema:1,scope:'lisiere-private-mixed',host,players:[
 {name:host,type:'official',team:'red',officialUuid:crypto.randomUUID(),verifiedSessionProfile:true},
 {name:name(),type:'guest',team:'red',preEnrollmentConfirmed:true},
 {name:name(),type:'guest',team:'blue',preEnrollmentConfirmed:true}
]};
const temp=fs.mkdtempSync(process.cwd()+'/human-drycheck-')+'/synthetic.json';
fs.writeFileSync(temp,JSON.stringify(input,null,2));
const result=cp.spawnSync(process.execPath,['prepare-human.cjs','--check',temp],{encoding:'utf8',windowsHide:true});
if(result.stdout)process.stdout.write(result.stdout);
if(result.stderr)process.stderr.write(result.stderr);
process.exit(result.status??1);
