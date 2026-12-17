import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {APIGateway,credential} from './gateway.mjs';
import {SqliteStore} from '../phase3-orchestrator/src/sqlite-store.mts';
import {Orchestrator} from '../phase3-orchestrator/src/orchestrator.mts';
import {SqliteRecipeRepository} from '../phase3-integration/src/repository.mjs';

const P=['001','002','003','004'].map(s=>'10000000-0000-4000-8000-000000000'+s);
const ACC=['001','002','003','004'].map(s=>'12345678901234'+s);
const game='FK7KQ2', slot='fk-1';
const tok=role=>'cross_fixture_'+role+'_not_a_real_token_00000000';
const common=['lobby','proxy','identity'].map(scope=>credential(tok(scope),{scope}));
const r=(api,role,route,data,requestKey)=>{
    const headers={host:'127.0.0.1:30100',authorization:'Bearer '+tok(role)};
    if(requestKey!==undefined) headers['idempotency-key']=requestKey;
    if(data!==undefined) headers['content-type']='application/json; charset=utf-8';
    return api.handle({remoteAddress:'127.0.0.1',headers,path:route,method:requestKey===undefined?'GET':'POST',
        body:data===undefined?undefined:Buffer.from(JSON.stringify(data),'utf8')});
};
const issuePath=uuid=>'/v1/lobby/players/'+uuid+'/link';
const lobbyPath=uuid=>'/v1/lobby/players/'+uuid;
const proxyPath=(uuid,s=slot)=>'/v1/proxy/slots/'+s+'/players/'+uuid;
const statusPath='/v1/proxy/status';
const consume='/v1/accounts/link';
const initKey=n=>'cross_fixture_link_'+n;
const requests=(repo,clock,lease=null)=>new APIGateway({repo,now:()=>clock,credentials:lease?
    [...common,credential(tok('game'),{scope:'game',gameCode:game,generation:lease.generation})]:common});
function open(db,options={}){
    let repo;
    const queue=new Orchestrator(new SqliteStore(db),()=>100000,uuid=>repo.linked(uuid));
    repo=new SqliteRecipeRepository(db,{queue,modernProtocol:777,...options});
    return {repo,queue};
}
const reservation=()=>({code:game,host:P[0],players:P.slice(0,3),paid:false,version:'1.8.9',map:'vallee',durationMs:7200000});
function attachIdentity(api,i){
    const missing=r(api,'lobby',lobbyPath(P[i]));
    assert.equal(missing.body.linked,false);
    const grant=r(api,'lobby',issuePath(P[i]),undefined,initKey('issue'+i));
    assert.equal(grant.status,201);
    const payload={schema:1,code:grant.body.code,accountId:ACC[i]};
    const joined=r(api,'identity',consume,payload,initKey('consume'+i));
    assert.deepEqual(joined.body,{schema:1,uuid:P[i],linked:true});
    return {payload,grant};
}
const gameFixture=()=>JSON.parse(fs.readFileSync(new URL('../phase2-config-stats/fixtures/game.example.json',import.meta.url),'utf8'));
const sendGame=(api,event,sequence,doc={gameCode:game,sequence})=>
    r(api,'game','/v1/games/'+game+'/'+event,doc,game+':'+event+':'+sequence);
const stats=(sequence,kills=0)=>({schema:1,gameCode:game,sequence,finished:false,winnerTeam:null,
    players:P.slice(0,3).map((uuid,i)=>({uuid,team:i===2?'blue':'red',kills:i===0?kills:0,
        deaths:0,damage:0,blocksPlaced:1,blocksBroken:1,ores:1,playSeconds:30,
        assaults:0,finalCapture:false,won:false}))});

test('three required players, cross-account linking, scoped lobby and proxy, queue-to-archive order',()=>{
    const db=new DatabaseSync(':memory:');
    try{
        const {repo,queue}=open(db);
        const api=requests(repo,100);
        const A=attachIdentity(api,0),B=attachIdentity(api,1);
        assert.equal(repo.linked(P[0]),true);
        assert.equal(repo.linked(P[1]),true);
        assert.equal(repo.linked(P[2]),false);
        assert.equal(r(api,'lobby',consume,B.payload,initKey('forbidden')).status,403);
        assert.equal(r(api,'proxy',lobbyPath(P[0])).status,403);
        assert.equal(r(api,'lobby',statusPath).status,403);
        assert.deepEqual(r(api,'identity',consume,B.payload,initKey('consume1')).body,
            {schema:1,uuid:P[1],linked:true});
        assert.equal(r(api,'identity',consume,{...B.payload,accountId:ACC[3]},initKey('consume1')).status,409);
        assert.equal(r(api,'identity',consume,{...A.payload,accountId:ACC[3]},initKey('spent0')).status,409);
        assert.throws(()=>queue.book(reservation()),/linked/);
        attachIdentity(api,2);
        const unbound=r(api,'lobby',issuePath(P[3]),undefined,initKey('issue3'));
        assert.equal(unbound.status,201);
        assert.equal(r(api,'identity',consume,{schema:1,code:unbound.body.code,accountId:ACC[1]},
            initKey('reused-account')).status,409);
        assert.equal(repo.linked(P[3]),false);
        queue.book(reservation());
        assert.deepEqual(r(api,'proxy',statusPath).body,{schema:1,freeSlots:2,queueSize:1});
        assert.deepEqual(r(api,'lobby',lobbyPath(P[1])).body.game,
            {gameCode:game,version:'1.8.9',stage:'QUEUED',slot:null,queuePosition:1,team:null});
        const lease=queue.tryAssign();
        assert.equal(lease.slot,slot);
        assert.equal(r(api,'proxy',proxyPath(P[1])).body.allowed,false);
        const connected=requests(repo,100,lease);
        assert.equal(sendGame(connected,'ready',1).status,403);
        repo.prepareConfig(lease,gameFixture());
        assert.equal(sendGame(connected,'ready',1).status,403);
        queue.prepared(lease);
        assert.equal(sendGame(connected,'ready',1).status,204);
        assert.equal(queue.game(game).phase,'STARTING');
        assert.equal(r(api,'proxy',proxyPath(P[1])).body.allowed,false);
        queue.ready(lease);
        assert.deepEqual(r(api,'proxy',proxyPath(P[1])).body,
            {schema:1,slot,uuid:P[1],allowed:true,version:'1.8.9',protocol:47});
        assert.equal(r(api,'proxy',proxyPath(P[3])).body.allowed,false);
        assert.equal(r(api,'proxy',proxyPath(P[1],'fk-2')).body.allowed,false);
        assert.equal(r(api,'lobby',lobbyPath(P[1])).body.game.team,'red');
        assert.equal(sendGame(connected,'started',1).status,204);
        assert.equal(queue.game(game).phase,'READY'); // notifications cannot start a real match
        queue.join(lease,P[0]);queue.start(lease,P[0]);
        assert.equal(r(api,'lobby',lobbyPath(P[1])).body.game.stage,'RUNNING');
        assert.equal(sendGame(connected,'stats',1,stats(1)).status,204);
        const bad=stats(2);bad.players[2].uuid=P[3];
        assert.equal(sendGame(connected,'stats',2,bad).status,400);
        assert.equal(sendGame(connected,'ended',1).status,204);
        assert.equal(queue.game(game).phase,'RUNNING'); // notification cannot archive the match
        queue.finish(lease,P[0]);
        assert.equal(r(api,'proxy',proxyPath(P[1])).body.allowed,false);
        assert.equal(r(api,'lobby',lobbyPath(P[1])).body.game.stage,'ARCHIVING');
        queue.archived(lease);queue.cleaned(lease);
        assert.equal(r(api,'lobby',lobbyPath(P[1])).body.game,null);
        assert.equal(r(api,'proxy',statusPath).body.freeSlots,2);
        assert.equal(sendGame(connected,'stats',2,stats(2)).status,403);
    }finally{db.close();}
});

test('SQLite rollback aborts mutation+receipt+sequence, restart replays exact bytes only',()=>{
    const scratch=process.env.FK_TEST_SCRATCH;
    assert.ok(scratch);
    const file=path.join(scratch,'cross-contract.sqlite');
    let db=new DatabaseSync(file);
    try{
        let fault=false;
        let {repo,queue}=open(db,{afterEvent:()=>{if(fault)throw new Error('injected API write error');}});
        const api=requests(repo,100);
        for(let i=0;i<3;i++) attachIdentity(api,i);
        queue.book(reservation());const lease=queue.tryAssign();
        repo.prepareConfig(lease,gameFixture());
        queue.prepared(lease);queue.ready(lease);queue.join(lease,P[0]);queue.start(lease,P[0]);
        const joined=requests(repo,100,lease);
        assert.equal(sendGame(joined,'stats',4,stats(4,1)).status,204);
        fault=true;
        assert.equal(sendGame(joined,'stats',5,stats(5,2)).status,503);
        assert.equal(repo.events(game).length,1);
        fault=false;
        assert.equal(sendGame(joined,'stats',5,stats(5,3)).status,204,
            'modified bytes can commit with the same ID only because the prior transaction rolled back');
        assert.equal(repo.events(game).length,2);
        db.close();db=new DatabaseSync(file);
        ({repo,queue}=open(db));
        const reloaded=requests(repo,101,lease);
        assert.equal(queue.game(game).phase,'RUNNING');
        assert.equal(repo.linked(P[1]),true);
        assert.equal(sendGame(reloaded,'stats',5,stats(5,3)).status,204);
        assert.equal(sendGame(reloaded,'stats',5,stats(5,4)).status,409);
        assert.equal(sendGame(reloaded,'stats',3,stats(3)).status,409);
        assert.equal(sendGame(reloaded,'stats',6,stats(6)).status,204);
        assert.equal(repo.events(game).length,3);
    }finally{db.close();}
});