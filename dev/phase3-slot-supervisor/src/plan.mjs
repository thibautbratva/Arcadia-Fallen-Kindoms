import path from 'node:path';

export const versions=Object.freeze({
 '1.7.10':Object.freeze({major:25,xmx:2560,protocol:47,clientProtocol:5}),
 '1.8.9':Object.freeze({major:8,xmx:2560,protocol:47,clientProtocol:47}),
 '26.3':Object.freeze({major:25,xmx:4096,protocol:777,clientProtocol:777}),
});
export const slotPorts=Object.freeze({'fk-1':30001,'fk-2':30002});
const colors=new Set('BLACK DARK_BLUE DARK_GREEN DARK_AQUA DARK_RED DARK_PURPLE GOLD GRAY DARK_GRAY BLUE GREEN AQUA RED LIGHT_PURPLE YELLOW WHITE'.split(' '));
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const code=/^[A-Z0-9]{4,16}$/;
const segment=/^[a-zA-Z0-9_-]{1,64}$/;
export function need(ok,message){if(!ok)throw new TypeError(message);}
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const keys=(v,...k)=>object(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const text=(v,re)=>typeof v==='string'&&re.test(v);
const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const bool=v=>typeof v==='boolean';
const id=v=>text(v,uuid)&&v!=='00000000-0000-0000-0000-000000000000';
const reserved=/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9]|plugins|config|logs|cache|quarantine|phase1|secrets|staging)$/i;
const safeName=v=>text(v,segment)&&!reserved.test(v);
function plain(value,depth=0){
 need(depth<=12,'Invalid game.json depth');
 if(Array.isArray(value)){
   need(value.length<=128,'Invalid game.json array size');
   return value.map(v=>plain(v,depth+1));
 }
 if(object(value))return Object.fromEntries(Object.keys(value).map(k=>{
  const d=Object.getOwnPropertyDescriptor(value,k);
  need(d&&Object.hasOwn(d,'value'),'Invalid game.json data property');return [k,plain(d.value,depth+1)];
 }));
 need(value===null||['number','string','boolean'].includes(typeof value),'Invalid game.json value');
 return value;
}
export function validateGame(input){
 const g=plain(input);
 const check=(ok,key)=>need(ok,'Invalid game.json: '+key);
 check(keys(g,'schema','gameCode','version','mode17','host','paid','map','rules','teams','api'),'root');
 check(g.schema===1&&text(g.gameCode,code)&&Object.hasOwn(versions,g.version),'schema/game/version');
 check(bool(g.paid)&&bool(g.mode17)&&g.mode17===(g.version==='1.7.10')&&id(g.host),'identity/profile');
 const m=g.map,r=g.rules;
 check(keys(m,'id','world','borderRadius')&&safeName(m.id)&&safeName(m.world)&&int(m.borderRadius,4,29999984),'map');
 check(keys(r,'daySeconds','maxSeconds','pvpDay','netherDay','assaultDay','endDay','captureSeconds','allowTnt','vehicleBuffer'),'rules');
 check(int(r.maxSeconds,1,g.paid?21600:7200)&&int(r.daySeconds,1,86400)&&int(r.pvpDay,1,100000)
   &&int(r.netherDay,r.pvpDay,100000)&&int(r.assaultDay,r.netherDay,100000)&&int(r.endDay,r.assaultDay,100000)
   &&int(r.captureSeconds,1,r.maxSeconds)&&int(r.vehicleBuffer,0,128)&&bool(r.allowTnt),'rule values');
 check(Array.isArray(g.teams)&&g.teams.length>=2&&g.teams.length<=4,'teams');
 const ids=new Set(),names=new Set(),usedColors=new Set(),roster=new Set(),bases=[];
 for(const t of g.teams){
  check(keys(t,'id','name','color','members','base')&&text(t.id,/^[a-z][a-z0-9_-]{0,15}$/)
   &&text(t.name,/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,23}$/u)&&t.name===t.name.trim()&&colors.has(t.color),'team fields');
  const label=t.name.toLowerCase();
  check(!ids.has(t.id)&&!names.has(label)&&!usedColors.has(t.color),'duplicate team');
  ids.add(t.id);names.add(label);usedColors.add(t.color);
  const b=t.base;
  check(keys(b,'x','y','z','radius')&&int(b.radius,1,m.borderRadius-1),'base');
  const reach=m.borderRadius-b.radius-1;
  check(int(b.x,-reach,reach)&&int(b.z,-reach,reach)&&int(b.y,g.version==='26.3'?-64:0,g.version==='26.3'?317:253),'base boundaries');
  for(const a of bases)check(Math.max(Math.abs(a.x-b.x),Math.abs(a.z-b.z))>a.radius+b.radius+r.vehicleBuffer,'overlapping bases');
  bases.push(b);
  check(Array.isArray(t.members)&&t.members.length>=1&&t.members.length<=16,'members');
  for(const p of t.members){check(id(p)&&!roster.has(p.toLowerCase()),'duplicate/invalid UUID');roster.add(p.toLowerCase());}
 }
 check(roster.has(g.host.toLowerCase())&&roster.size<=(g.paid?16:8),'roster');
 check(keys(g.api,'url','token')&&g.api.url==='http://127.0.0.1:30100'&&text(g.api.token,/^[A-Za-z0-9_-]{32,128}$/),'loopback API');
 check(Buffer.byteLength(JSON.stringify(g),'utf8')<=65536,'size');
 return freeze(g);
}
const freeze=o=>{for(const v of Object.values(o))if(v&&typeof v==='object')freeze(v);return Object.freeze(o);};
export function validLease(lease){
 return keys(lease,'code','slot','generation')&&text(lease.code,code)&&Object.hasOwn(slotPorts,lease.slot)
 &&int(lease.generation,1,Number.MAX_SAFE_INTEGER);
}
export const equalLease=(a,b)=>validLease(a)&&validLease(b)&&a.code===b.code&&a.slot===b.slot&&a.generation===b.generation;
const plans=new WeakSet();
export function assertPlan(p){need(plans.has(p),'Untrusted slot plan');}
const absoluteDrive=(p)=>typeof p==='string'&&/^[a-zA-Z]:[\\/]/.test(p)&&!p.slice(3).includes(':')&&!/[\x00-\x1f]/.test(p);
export function createPlan({root,lease,game,freeMiB,java8Path,nonce,profiles}={}){
 need(validLease(lease),'Invalid lease');
 need(absoluteDrive(root),'Invalid workspace root');
 const w=path.win32;
 root=w.resolve(root);
 need(root!==w.parse(root).root,'Workspace root cannot be a drive');
 const g=validateGame(game),spec=versions[g.version];
 need(lease.code===g.gameCode,'game/lease mismatch');
 need(int(freeMiB,spec.xmx+1536,1048576),'Insufficient free memory for slot + 1536 MiB margin');
 need(text(nonce,/^[a-f0-9]{32}$/),'Invalid process nonce');
 if(spec.major===8)need(absoluteDrive(java8Path)&&w.basename(java8Path).toLowerCase()==='java.exe','Absolute java8 executable required');
 const mk=(...t)=>w.join(root,...t);
 const name=lease.code+'-g'+lease.generation;
 const bind='127.0.0.1', port=slotPorts[lease.slot], destination=mk('slot-work',lease.slot,name);
 const exe=spec.major===8?w.normalize(java8Path):mk('runtime','jdk-25','bin','java.exe');
 let whitelist=null;
 if(profiles!==undefined){
  const roster=new Set(g.teams.flatMap(t=>t.members.map(s=>s.toLowerCase())));
  const names=new Set();const ids=new Set();
  need(Array.isArray(profiles)&&profiles.length===roster.size,'Whitelist must match roster');
  whitelist=profiles.map(x=>{
   need(keys(x,'uuid','name')&&id(x.uuid)&&text(x.name,/^[A-Za-z0-9_]{3,16}$/),'Invalid verified Java profile');
   const uuid=x.uuid.toLowerCase(),name=x.name;
   need(roster.has(uuid)&&!ids.has(uuid)&&!names.has(name.toLowerCase()),'Invalid verified Java profile roster');
   ids.add(uuid);names.add(name.toLowerCase());return {uuid,name};
  });
 }
 // API token is held outside serializable plan data and is never placed on the command line.
 const gameView={...g,api:{url:g.api.url}};
 const p=freeze({root,lease:{...lease},game:gameView,nonce,bind,port,destination,whitelist,javaMajor:spec.major,xmxMiB:spec.xmx,
  nativeProtocol:spec.protocol,clientProtocol:spec.clientProtocol,readyTimeoutMs:180000,
  template:mk('templates','fk-base',g.version),mapSource:mk('templates','maps',g.version,g.map.id),
  quarantine:mk('slot-quarantine',lease.slot,name+'-'+nonce),
  command:{exe,cwd:destination,args:[
    '-Xms512m','-Xmx'+spec.xmx+'m','-Darcadia.generationNonce='+nonce,
    '-Darcadia.forwarding.file='+mk('secrets','forwarding.secret'),
    '-jar','server.jar',g.version==='26.3'?'--nogui':'nogui'
  ],shell:false}});
 plans.add(p); configs.set(p,g);return p;
}
const configs=new WeakMap();
export function serializeGame(p){assertPlan(p);return JSON.stringify(configs.get(p),null,2)+'\n';}
export function slotProperties(p){
 assertPlan(p);
 return ['server-ip=127.0.0.1','server-port='+p.port,'level-name='+p.game.map.world,
  'online-mode=false','white-list=true','enforce-whitelist=true','enable-rcon=false','enable-query=false',
  'enforce-secure-profile=false','management-server-enabled=false','max-players='+(p.game.paid?16:8)].join('\n')+'\n';
}
