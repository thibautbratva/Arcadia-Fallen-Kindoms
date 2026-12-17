'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const dev=path.dirname(__dirname),root=path.dirname(dev),p=path.join(dev,'phase2-platform');
assert.equal(__dirname,'C:\\MinecraftFK\\dev\\phase4-gameplay-panda-candidate');
assert.equal(fs.realpathSync.native(__dirname).toLowerCase(),__dirname.toLowerCase());
const out=fs.mkdtempSync(path.join(__dirname,'build-')),jdk=path.join(root,'runtime/jdk-25/bin');
const java8='C:\\Program Files\\Java\\jre1.8.0_503\\bin\\java.exe';
const panda='C:\\Users\\admin\\ArcadiaFK-Reprise-LegacyGuard\\work\\panda\\cache\\patched_1.8.8.jar';
const files=(dir,end)=>fs.readdirSync(dir,{recursive:true}).filter(x=>x.endsWith(end)).sort().map(x=>path.join(dir,x));
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
assert.equal(hash(panda),'b1a5906eb249cbd400245671151c6dab6c4bff0b8326c994cdcba3c6502bd5aa');
function run(bin,args){
 const env={...process.env};for(const k of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(k))delete env[k];
 const r=cp.spawnSync(path.isAbsolute(bin)?bin:path.join(jdk,bin+'.exe'),args,{env,cwd:out,windowsHide:true,encoding:'utf8'});
 if(r.error)throw r.error;if(r.status!==0)throw Error(r.stderr+r.stdout);return r.stdout.trim();
}
function compile(dest,libs,src){fs.mkdirSync(dest,{recursive:true});run('javac',['-J-Xmx256m','-J-XX:ActiveProcessorCount=2','--release','8','-encoding','UTF-8','-proc:none','-Xlint:-options','-d',dest,'-cp',libs.join(';'),...src]);}
function replaceOnce(body,a,b){assert.equal(body.split(a).length,2,a);return body.replace(a,()=>b);}
const common=['phase2-platform/core-spi','phase2-rules','phase2-config-stats','phase2-rules/integration'].flatMap(x=>files(path.join(dev,x,'src/main/java'),'.java')).concat(path.join(root,'phase1/plugins/common/src/main/java/shop/arcadialife/fk/common/Json.java'));
const core=path.join(out,'core'),checks=path.join(out,'checks');compile(core,[],common);
const service='META-INF/services/shop.arcadialife.fk.platform.GameBinding$Factory',provider='shop.arcadialife.fk.core.binding.FkFactory';
const classes=path.join(out,'classes');fs.cpSync(core,classes,{recursive:true});
const src=files(path.join(p,'shared/src/main/java'),'.java');
const target=src.find(x=>path.basename(x)==='SlotPlugin.java'), overlay=path.join(out,'SlotPlugin.java');
let entry=fs.readFileSync(target,'utf8');
entry=replaceOnce(entry,'Path config=Paths.get("game.json")','SlotPermission.require(Boolean.getBoolean("arcadia.slot.enable"), System.getProperty("arcadia.slot.port"), getServer().getIp(), getServer().getPort(), getServer().getOnlineMode(), getServer().getPluginManager().isPluginEnabled("ArcadiaGuard"));\n            Path config=Paths.get("game.json")');
entry=replaceOnce(entry,'if(!legacy && !modernApi(api))','if(!legacy)');
fs.writeFileSync(overlay,entry);
const compat=path.join(dev,'phase2-compat17');
compile(classes,[classes,panda],src.filter(x=>x!==target).concat(overlay,path.join(__dirname,'SlotPermission.java'),...files(path.join(compat,'src'),'.java')));
fs.mkdirSync(path.join(classes,'META-INF/services'),{recursive:true});fs.writeFileSync(path.join(classes,service),provider+'\n');
const desc=replaceOnce(fs.readFileSync(path.join(p,'platform-legacy/src/main/resources/plugin.yml'),'utf8'),"version: '0.2.0-dev'","version: '0.3.0-panda-candidate.1'");
assert.match(desc,/depend: \[ArcadiaGuard\]/);assert.doesNotMatch(desc,/api-version/);fs.writeFileSync(path.join(classes,'plugin.yml'),desc);
const classFiles=files(classes,'.class');
for(const f of classFiles){const b=fs.readFileSync(f);assert.equal(b.readUInt32BE(0),0xcafebabe);assert.equal(b.readUInt16BE(6),52);}
const jar=path.join(out,'ArcadiaFK-Legacy-0.3.0-panda-candidate.1.jar');
run('jar',['--create','--file',jar,'--date=2026-01-01T00:00:00Z','--no-manifest','-C',classes,'.']);
const list=run('jar',['tf',jar]).split(/\r?\n/);
for(const n of [service,'plugin.yml','shop/arcadialife/fk/platform/SlotPlugin.class',provider.replaceAll('.','/')+'.class','shop/arcadialife/fk/compat17/Legacy17Listener.class'])assert(list.includes(n));
assert(!list.some(x=>/MatchEvents|Checks\.class|game\.json|^org\/bukkit|NativeCheckpoint|fixture|^net\/minecraft|^net\/md_5|^com\/viaversion/i.test(x)));
compile(checks,[jar,panda],[path.join(__dirname,'SlotPermissionTest.java'),path.join(p,'checks/AssemblyChecks.java'),...['PolicyChecks.java','HookChecks.java'].map(x=>path.join(compat,'tests',x))]);
const cpArg=checks+';'+jar+';'+panda;
const proofs=[
 run(java8,['-Xmx96m','-cp',cpArg,'shop.arcadialife.fk.platform.AssemblyChecks','legacy',path.join(dev,'phase2-config-stats/fixtures/game.example.json'),path.join(out,'example')]),
 run(java8,['-Xmx96m','-cp',cpArg,'shop.arcadialife.fk.platform.SlotPermissionTest']),
 ...['PolicyChecks','HookChecks'].map(c=>run(java8,['-Xmx128m','-cp',cpArg,'shop.arcadialife.fk.compat17.'+c]))
];
const receipt={scope:'Private guarded PandaSpigot 1.8.8 / Java 8 candidate; offline pure tests, not live protocol proof',jar,sha256:hash(jar),pandaApiSha256:hash(panda),classMajor:52,classCount:classFiles.length,proofs};
fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));