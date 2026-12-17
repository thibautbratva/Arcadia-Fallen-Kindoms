'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{execFileSync:exec}=require('node:child_process');
const root='C:/MinecraftFK',join=path.join,edge=path.dirname(__dirname),p2=join(root,'dev/phase2-platform');
const jdk=join(root,'runtime/jdk-25/bin'), velocity=join(root,'downloads/velocity-4.4.1-1.jar');

const modernJar=join(p2,'proofs/03-equipes/ArcadiaFK-Modern-QA-0.2.0-dev.jar');
const common=join(root,'phase1/plugins/common/src/main/java/shop/arcadialife/fk/common');
const libs=join(p2,'bots/work/26.3-bgy6kF/paper/libraries');
const out=join(__dirname,'build');fs.mkdirSync(out,{recursive:true});
const src=fs.mkdtempSync(join(out,'src-'));
const read=p=>fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n');
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').toUpperCase();
assert.equal(digest(modernJar),'4C4B21968C22C82C8330480621F76529F941F3C0C57B11BCFD96E29E21253AE0');
function save(file,content){const f=join(src,file);fs.writeFileSync(f,content,{flag:'wx'});return f;}
function patch(str,from,to){assert.equal(str.split(from).length,2,'patch rejected: '+from);return str.replace(from,()=>to);}
function tool(t,...args){exec(join(jdk,t+'.exe'),args,{cwd:src,stdio:'inherit',windowsHide:true});}
const classes=join(src,'common');
const dir=read(join(edge,'shared/Directory.java')).replaceAll('port==30000','port==35862').replaceAll('port==30001','port==35863').replaceAll('port==30002','port==35865');
assert.ok(dir.includes('port==35862')&&dir.includes('port==35863')&&!dir.includes('port==3000'));
const opts=['-J-Xmx192m','-encoding','UTF-8','-proc:none','--release'];
tool('javac',...opts,'25','-d',classes,join(common,'AccessPolicy.java'),join(common,'Json.java'),save('Directory.java',dir),join(edge,'shared/LocalWire.java'));
const guard=read(join(__dirname,'fixture-guard.inc'));
let proxy=read(join(edge,'proxy/ArcadiaProxy.java'));
proxy=patch(proxy,'private boolean trusted(Player p){',guard+'\n    private boolean trusted(Player p){');
proxy=patch(proxy,'server.getConfiguration().isOnlineMode()&&p.isOnlineMode()&&p.isActive()','onlineProxy()&&synthetic(p)&&p.isActive()');
proxy=patch(proxy,'if(!server.getConfiguration().isOnlineMode())return;','if(server.getConfiguration().isOnlineMode())return;');
proxy=proxy.replaceAll('arcadiaproxy','arcadiaedgefixture');
const hashes={};
const copyDate='--date=2026-01-01T00:00:00Z';
for(const module of ['proxy','lobby']){
  const isP=module==='proxy',dst=join(src,module),file=join(out,module+'-fixture.jar');
  const cp=isP?velocity:fs.readdirSync(libs,{recursive:true}).filter(x=>x.endsWith('.jar')).map(x=>join(libs,x)).join(';');
  tool('javac',...opts,'25','-cp',classes+';'+cp,'-d',dst,isP?save('ArcadiaProxy.java',proxy):join(edge,'lobby/ArcadiaLobby.java'));
  const desc=isP?'velocity-plugin.json':'plugin.yml';
  fs.writeFileSync(join(dst,desc),read(join(edge,module,desc)).replaceAll('arcadiaproxy','arcadiaedgefixture'));
  tool('jar','--create',copyDate,'--file',file,'-C',dst,'.','-C',classes,'.');
  hashes[module]=digest(file);
}
let slot=read(join(p2,'shared/src/main/java/shop/arcadialife/fk/platform/SlotPlugin.java'));
slot=patch(slot,'private GameBinding game;','private GameBinding game; private MatchEvents events;');
slot=patch(slot,'getLogger().info("FK_BINDING_READY");','events=new MatchEvents(this,shop.arcadialife.fk.core.config.GameConfig.read(config));\n            getLogger().info("FK_BINDING_READY");');
slot=patch(slot,'publish();','publish(); events.observe(game);');
slot=patch(slot,'sender.sendMessage(ok?', 'if(ok) events.accepted((Player)sender,args,game);\n        sender.sendMessage(ok?');
slot=patch(slot,'bridge=null;','if(events!=null)events.close();\n        bridge=null;');
const cc=join(src,'slot'),file=join(out,'slot-fixture.jar');
tool('javac',...opts,'25','-cp',modernJar+';'+fs.readdirSync(libs,{recursive:true}).filter(x=>x.endsWith('.jar')).map(x=>join(libs,x)).join(';'),'-d',cc,save('SlotPlugin.java',slot),join(__dirname,'MatchEvents.java'));
fs.copyFileSync(modernJar,file);tool('jar','--update',copyDate,'--file',file,'-C',cc,'.');
hashes.slot=digest(file);
fs.writeFileSync(join(out,'SHA256.json'),JSON.stringify(hashes,null,2));
console.log('PASS profile assembly, fixture-only, API unchanged 30100',hashes);
