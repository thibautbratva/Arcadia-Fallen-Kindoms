const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root='C:\\MinecraftFK',dev=path.join(root,'dev'),p=path.join(dev,'phase2-platform');
assert.equal(__dirname,path.join(dev,'phase2-product-build'));assert.equal(fs.realpathSync.native(__dirname).toLowerCase(),__dirname.toLowerCase());
const out=fs.mkdtempSync(path.join(__dirname,'build-')),jdk=path.join(root,'runtime/jdk-25/bin');
const files=(dir,end)=>fs.readdirSync(dir,{recursive:true}).filter(x=>x.endsWith(end)).sort().map(x=>path.join(dir,x));
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function run(bin,args){const env={...process.env};for(const k of Object.keys(env))if(/^(?:JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS|CLASSPATH)$/i.test(k))delete env[k];const r=cp.spawnSync(path.isAbsolute(bin)?bin:path.join(jdk,bin+'.exe'),args,{env,cwd:out,windowsHide:true,encoding:'utf8'});if(r.error)throw r.error;if(r.status!==0)throw Error(r.stderr+r.stdout);return r.stdout.trim()}
function compile(rel,dest,libs,src){fs.mkdirSync(dest,{recursive:true});run('javac',['-J-Xmx256m','-J-XX:ActiveProcessorCount=2','--release',rel,'-encoding','UTF-8','-proc:none','-Xlint:-options','-d',dest,'-cp',libs.join(';'),...src]);}
const common=['phase2-platform/core-spi','phase2-rules','phase2-config-stats','phase2-rules/integration'].flatMap(x=>files(path.join(dev,x,'src/main/java'),'.java')).concat(path.join(root,'phase1/plugins/common/src/main/java/shop/arcadialife/fk/common/Json.java'));
const core=path.join(out,'core'),checks=path.join(out,'checks');compile('8',core,[],common);
compile('8',checks,[core],[path.join(p,'checks/AssemblyChecks.java')]);
const service='META-INF/services/shop.arcadialife.fk.platform.GameBinding$Factory',provider='shop.arcadialife.fk.core.binding.FkFactory';
const spi=path.join(dev,'phase2-rules/integration/src/qa/resources',service);assert.equal(fs.readFileSync(spi,'utf8').trim(),provider);
for(const label of ['Legacy','Modern']){
const legacy=label==='Legacy',type=label.toLowerCase(),classes=path.join(out,type);
fs.cpSync(core,classes,{recursive:true});const src=files(path.join(p,'shared/src/main/java'),'.java');
const libs=legacy?['C:\\Users\\admin\\ArcadiaFK-Reprise-LegacyGuard\\work\\panda\\cache\\patched_1.8.8.jar']:files(path.join(dev,'recette-versions/bot-loopback/work/1.8.9-MjHQXc/paper/libraries'),'.jar');
if(legacy)src.push(...files(path.join(dev,'phase2-compat17/src'),'.java'));
assert(libs.every(fs.existsSync));compile(legacy?'8':'25',classes,[classes,...libs],src);
fs.mkdirSync(path.join(classes,'META-INF/services'),{recursive:true});fs.copyFileSync(spi,path.join(classes,service));fs.copyFileSync(path.join(p,'platform-'+type,'src/main/resources/plugin.yml'),path.join(classes,'plugin.yml'));
const jar=path.join(out,'ArcadiaFK-'+label+'-offline-QA.jar');
run('jar',['--create','--file',jar,'--date=2026-01-01T00:00:00Z','--no-manifest','-C',classes,'.']);
const list=run('jar',['tf',jar]).split(/\r?\n/);for(const n of [service,'plugin.yml','shop/arcadialife/fk/platform/SlotPlugin.class',provider.replaceAll('.','/')+'.class'])assert(list.includes(n));
assert(!list.some(x=>/MatchEvents|Checks\.class|game\.json|^org\/bukkit/.test(x)));
for(const vm of legacy?['C:\\Program Files\\Java\\jre1.8.0_503\\bin\\java.exe','java']:['java']){
console.log(run(vm,['-Xmx96m','-cp',checks+';'+jar,'shop.arcadialife.fk.platform.AssemblyChecks',type,path.join(dev,'phase2-config-stats/fixtures/game.example.json'),path.join(out,'example-'+type)]));}
console.log(jar,hash(jar));
}