import assert from 'node:assert/strict';
import test from 'node:test';
import {PassThrough} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {makeHandler,createLocalServer} from '../phase3-integration/src/listener.mjs';
import {SqliteRecipeRepository} from '../phase3-integration/src/repository.mjs';
import {Orchestrator} from '../phase3-orchestrator/src/orchestrator.mts';
import {SqliteStore} from '../phase3-orchestrator/src/sqlite-store.mts';
import {APIGateway,credential} from './gateway.mjs';
import fs from 'node:fs';

const fake=kind=>'edge_contract_'+kind+'_FAKE_000000000000000000';
const ids=['1','2','3'].map(n=>'10000000-0000-4000-8000-00000000000'+n);
const ext=['1','2','3'].map(n=>'1000000000000000'+n);
const game='FK7KQ2';
const noAuth=['Host','127.0.0.1:30100'];
const gameDoc=JSON.parse(fs.readFileSync(new URL('../phase2-config-stats/fixtures/game.example.json',import.meta.url),'utf8'));

/** Model the Java clients' HTTP metadata in a stream; no socket or Java HTTP stack runs. */
async function simulated(handler,path,{scope,method='GET',body,extra=[],headers=noAuth,peer='127.0.0.1',key}={}) {
    const data=body===undefined?Buffer.alloc(0):Buffer.from(JSON.stringify(body),'utf8');
    const req=new PassThrough();
    req.rawHeaders=[...headers,'User-Agent','Java/1.8','Accept','application/json'];
    if(scope) req.rawHeaders.push('Authorization','Bearer '+fake(scope));
    if(method==='POST') req.rawHeaders.push('Content-Length',String(data.length));
    if(body!==undefined) req.rawHeaders.push('Content-Type','application/json; charset=utf-8');
    if(key) req.rawHeaders.push('Idempotency-Key',key);
    req.rawHeaders.push(...extra);
    req.socket={remoteAddress:peer};
    req.httpVersion='1.1';req.method=method;req.url=path;
    const res={
        writeHead(status,h){this.status=status;this.headers=h;this.headersSent=true;},
        end(bytes){this.body=bytes?JSON.parse(bytes.toString('utf8')):null;}
    };
    req.end(data);
    await handler(req,res);
    return res;
}
const post=(handler,path,scope,key,body)=>simulated(handler,path,{scope,method:'POST',key,body});

test('direct health bypasses app and repository, only for exact local health probe',async()=>{
    let probes=0,app=0,ready=false;
    const gateway={handle(x){app++;throw Error('not a health probe');}};
    const handler=makeHandler(gateway,{health:()=>{probes++;return ready;}});
    assert.equal(createLocalServer(gateway).listening,false); // construction only, never calls listen()
    const first=await simulated(handler,'/healthz');
    assert.equal(first.status,503);
    assert.equal(first.body,null);
    ready=true;
    const up=await simulated(handler,'/healthz');
    assert.equal(up.status,204);
    assert.equal(up.body,null);
    assert.equal(up.headers['cache-control'],'no-store');
    assert.equal((await simulated(handler,'/healthz',{scope:'proxy'})).status,400);
    assert.equal((await simulated(handler,'/healthz',{method:'POST',body:{anything:1}})).status,400);
    assert.equal((await simulated(handler,'/healthz',{peer:'10.0.0.7'})).status,403);
    assert.equal((await simulated(handler,'/healthz',{extra:['Forwarded','for=127.0.0.1']})).status,403);
    assert.equal((await simulated(handler,'/healthz',{headers:['Host','127.0.0.1:35864']})).status,403);
    assert.equal(probes,2);
    assert.equal(app,0);
});

test('Java-shaped route scopes through real listener+gateway+SQLite; notifications do not prove presence or exit',async()=>{
    const db=new DatabaseSync(':memory:');
    try {
        let repo;
        const queue=new Orchestrator(new SqliteStore(db),()=>100000,uuid=>repo.linked(uuid));
        repo=new SqliteRecipeRepository(db,{queue,modernProtocol:777});
        const make=lease=>makeHandler(new APIGateway({repo,now:()=>100,credentials:[
            ...['lobby','proxy','identity'].map(scope=>credential(fake(scope),{scope})),
            ...(lease?[credential(fake('game'),{scope:'game',gameCode:game,generation:lease.generation})]:[])
        ]}));
        const initial=make();
        const noToken=await simulated(initial,'/v1/proxy/status');
        assert.equal(noToken.status,401);
        assert.equal(noToken.headers['www-authenticate'],'Bearer');
        assert.equal((await simulated(initial,'/v1/proxy/status',{scope:'lobby'})).status,403);
        assert.equal((await simulated(initial,'/v1/proxy/status',{scope:'proxy',extra:['Authorization','Bearer '+fake('lobby')]})).status,400);
        assert.equal((await simulated(initial,'/healthz?dummy=1')).status,404);
        for(let i=0;i<ids.length;i++){
            const l=await post(initial,'/v1/lobby/players/'+ids[i]+'/link','lobby','linked_java_req_00'+i);
            assert.equal(l.status,201);
            assert.equal(l.headers['content-type'],'application/json; charset=utf-8');
            assert.equal((await post(initial,'/v1/accounts/link','identity','consume_java_req_00'+i,
                {schema:1,code:l.body.code,accountId:ext[i]})).status,200);
        }
        queue.book({code:game,host:ids[0],players:ids,paid:false,version:'1.8.9',map:'vallee',durationMs:7200000});
        const lease=queue.tryAssign();repo.prepareConfig(lease,gameDoc);queue.prepared(lease);
        const live=make(lease);
        const e=(name,sequence)=>post(live,'/v1/games/'+game+'/'+name,'game',game+':'+name+':'+sequence,{gameCode:game,sequence});
        assert.equal((await e('ready',1)).status,204);
        assert.equal(queue.game(game).phase,'STARTING');
        queue.ready(lease); // independent trusted local readiness
        const proxy=await simulated(live,'/v1/proxy/slots/fk-1/players/'+ids[0],{scope:'proxy'});
        assert.deepEqual(proxy.body,{schema:1,slot:'fk-1',uuid:ids[0],allowed:true,version:'1.8.9',protocol:47});
        assert.equal((await e('started',1)).status,204);
        assert.equal((await e('heartbeat',1)).status,204);
        assert.throws(()=>queue.start(lease,ids[0]),/not connected/);
        queue.syncPresence(lease,[ids[1]]);
        assert.throws(()=>queue.start(lease,ids[0]),/not connected/);
        queue.syncPresence(lease,[ids[0],ids[1]]);
        queue.start(lease,ids[0]);
        assert.equal((await e('ended',2)).status,204);
        assert.equal(queue.game(game).phase,'RUNNING');
        assert.equal(queue.lease('fk-1').code,game);
        assert.throws(()=>queue.cleaned(lease));
        assert.equal(queue.lease('fk-1').code,game);
        assert.equal((await simulated(live,'/v1/proxy/status',{scope:'proxy'})).body.freeSlots,1);
    } finally {db.close();}
});