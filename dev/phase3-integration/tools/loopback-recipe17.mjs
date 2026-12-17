import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {APIGateway,credential} from '../../phase3-local-contract/gateway.mjs';
import {SqliteStore} from '../../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../../phase3-orchestrator/src/orchestrator.mts';
import {SqliteRecipeRepository} from '../src/repository.mjs';
import {createLocalServer,LOCAL_ADDRESS,DEFAULT_PORT} from '../src/listener.mjs';

const gameCode='FKCONTROL17', version='1.7.10', slot='fk-1';
const names=['ArcFKBot7','ArcFKBot8','ArcFKBot26'];
const durationMs=15000;
function offlineUUID(name){
 const bytes=createHash('md5').update('OfflinePlayer:'+name).digest();
 bytes[6]=(bytes[6]&15)|48;bytes[8]=(bytes[8]&63)|128;
 const hex=bytes.toString('hex');return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
const players=names.map(offlineUUID);
const output=(message)=>process.stdout.write(JSON.stringify(message)+'\n');
const must=(v)=>{if(!v)throw Error('control rejected');};

function fixture(){
 return {gameCode,version,slot,durationMs,host:players[0],players:names.map((name,i)=>({name,uuid:players[i],team:i===2?'blue':'red'})),
  guest:{name:'ArcFKGuest',uuid:offlineUUID('ArcFKGuest')}, listener:LOCAL_ADDRESS+':'+DEFAULT_PORT};
}
if(process.argv.length===3&&process.argv[2]==='--print-fixture'){output(fixture());}
else if(process.argv.length===3&&process.argv[2]==='--controlled-recipe'){run();}
else{process.stderr.write('Refusing listener without an explicit recipe mode.\n');process.exitCode=2;}

function run(){
 const byScope=['lobby','proxy','game'].map(scope=>[scope,process.env['FK_RECIPE_'+scope.toUpperCase()+'_TOKEN']??'']);
 if(byScope.some(([,token])=>!/^SYNTHETIC_[A-Za-z0-9_-]{22,118}$/.test(token))||new Set(byScope.map(([,v])=>v)).size!==3){
  process.stderr.write('Use distinct synthetic fixture tokens only.\n');process.exitCode=2;return;
 }
 const gToken=byScope.find(([s])=>s==='game')[1];
 const work=join(import.meta.dirname,'..','build');
 mkdirSync(work,{recursive:true});const scratch=mkdtempSync(join(work,'controlled-'));
 const db=new DatabaseSync(join(scratch,'fixture.db'));
 let repo;
 const clock=Date.now;
 const queue=new Orchestrator(new SqliteStore(db,2),clock,id=>repo.linked(id));
 repo=new SqliteRecipeRepository(db,{queue,modernProtocol:777});
 for(let i=0;i<players.length;i++)db.prepare('INSERT INTO recipe_links VALUES(?,?)').run(players[i],(12765432101234567n+BigInt(i)).toString());
 const host=players[0];
 queue.book({code:gameCode,host,players,paid:false,version,map:'vallee',durationMs});
 const lease=queue.tryAssign();must(lease&&lease.slot===slot);
 const seeded={gameCode,version,host,paid:false,map:{id:'vallee'},rules:{maxSeconds:durationMs/1000},
   teams:[{id:'red',members:players.slice(0,2)},{id:'blue',members:players.slice(2)}]};
 repo.prepareConfig(lease,seeded);
 queue.prepared(lease);
 const credentials=byScope.map(([scope,token])=>credential(token,scope==='game'?{scope,gameCode,generation:lease.generation}:{scope}));
 // The domain never receives a live credential. Channel secrets are held by APIGateway's digest map only.
 must(gToken.length>=32);
 const api=new APIGateway({repo,credentials});
 let listening=false, closed=false;
 const server=createLocalServer(api,{health:()=>listening&&!closed&&db.prepare('SELECT 1 AS ok').get().ok===1});
 const input=createInterface({input:process.stdin,terminal:false,crlfDelay:Infinity});
 const sendStatus=(kind)=>{
  const game=queue.game(gameCode), observed=repo.events(gameCode);
  output({kind,gameCode,slot,generation:lease.generation,phase:game.phase,free:queue.lease(slot)===null,
   events:observed.map(x=>({kind:x.event,sequence:x.document.sequence}))});
 };
 let timer;
 const end=(code)=>{
  if(closed)return;
  closed=true;listening=false;clearInterval(timer);input.close();
  if(server.listening){server.close(()=>{db.close();process.exitCode=code;});server.closeAllConnections();}
  else{db.close();process.exitCode=code;}
 };
 const seen=kind=>repo.events(gameCode).some(x=>x.generation===lease.generation&&x.event===kind);
 const onCommand=cmd=>{
  if(cmd==='close'){end(0);return;}
  if(!listening)return;
  try{
   switch(cmd){
    // Runner sends these after independent checks, out of band from HTTP.
    case 'ready':must(seen('ready'));queue.ready(lease);break;
    case 'host-connected':queue.join(lease,host);break;
    case 'host-start':must(seen('started'));queue.start(lease,host);break;
    case 'game-end':
     must(seen('ended'));if(queue.game(gameCode).phase==='RUNNING')queue.finish(lease,host);
     else must(queue.game(gameCode).phase==='ARCHIVING');break;
    case 'archived':must(seen('ended'));queue.archived(lease);break;
    case 'cleaned':queue.cleaned(lease);break;
    case 'status':break;
    default:throw Error('unknown');
   }
   sendStatus('STATE');
  }catch{output({kind:'REJECTED'});}
 };
 input.on('line',line=>onCommand(line));
 input.on('close',()=>end(0));
 server.on('error',()=>{process.stderr.write('Fixture listener failed to bind.\n');end(3);});
 server.listen(DEFAULT_PORT,LOCAL_ADDRESS,()=>{
  listening=true;
  timer=setInterval(()=>{try{queue.tick();}catch{end(4);}},1000);timer.unref();
  output({kind:'LISTENING',host:LOCAL_ADDRESS,port:DEFAULT_PORT,gameCode,slot,generation:lease.generation});
 });
}
