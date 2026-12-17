import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { APIGateway, credential } from './gateway.mjs';
import { FixtureRepository } from './fixture-repository.mjs';

const game='FK7KQ2', slot='fk-1';
const player='10000000-0000-4000-8000-000000000001', other='10000000-0000-4000-8000-000000000002';
const off='10000000-0000-4000-8000-000000000003';
const gameToken='fixture_game_not_a_real_secret_xxxxx';
const lobby='fixture_lobby_not_a_real_secret_xxxx';
const proxy='fixture_proxy_not_a_real_secret_xxxx';
const identity='fixture_identity_not_a_real_secret_x';
const lobbyPath='/v1/lobby/players/'+player;
const linkPath=lobbyPath+'/link';
const proxyPath='/v1/proxy/slots/'+slot+'/players/'+player;
const statusPath='/v1/proxy/status';
const consumePath='/v1/accounts/link';
const statsPath='/v1/games/'+game+'/stats';
const readyPath='/v1/games/'+game+'/ready';
const headers=(token,extra={})=>({host:'127.0.0.1:30100',authorization:'Bearer '+token,...extra});
const creds=[
    credential(gameToken,{scope:'game',gameCode:game,generation:2}),
    credential(lobby,{scope:'lobby'}),credential(proxy,{scope:'proxy'}),credential(identity,{scope:'identity'})
];
function setup(options={}) {
    const clock=options.clock??{now:100};
    const repo=new FixtureRepository({
        file:options.file, game, slot, player, other, now:()=>clock.now, fault:options.fault
    });
    const api=new APIGateway({repo,credentials:creds,now:()=>clock.now});
    return {repo,api,clock};
}
function call(api,method,path,token,body,extra={},remoteAddress='127.0.0.1') {
    return api.handle({method,path,remoteAddress,headers:headers(token,extra),
        body:body===undefined?undefined:Buffer.from(typeof body==='string'?body:JSON.stringify(body))});
}
const get=(api,p,t,extra,remote)=>call(api,'GET',p,t,undefined,extra,remote);
const post=(api,p,t,b,id,extra={})=>call(api,'POST',p,t,b,{'content-type':'application/json; charset=utf-8','idempotency-key':id,...extra});
const envelope=(sequence=1,extra={})=>({gameCode:game,sequence,...extra});
const row=(uuid=player,extra={})=>({uuid,team:'red',kills:1,deaths:0,damage:12.5,
    blocksPlaced:0,blocksBroken:1,ores:1,playSeconds:30,assaults:0,finalCapture:false,won:false,...extra});
const stats=(sequence=1,rs=[row()],extra={})=>({schema:1,...envelope(sequence),finished:false,winnerTeam:null,players:rs,...extra});
const gameId=(seq,event='stats')=>game+':'+event+':'+seq;
const linkId='fixture_link_request_0001';

test('strict loopback, Host and scoped Bearer, no query or spoofed source',()=>{
    const {api}=setup();
    assert.equal(get(api,statusPath,proxy,{},'10.10.1.1').status,403);
    assert.equal(get(api,statusPath,proxy,{'x-forwarded-for':'127.0.0.1'},'10.10.1.1').status,403);
    assert.equal(get(api,statusPath,proxy,{host:'somebody.invalid'}).status,403);
    assert.equal(get(api,statusPath,proxy,{},'::ffff:127.0.0.1').status,403);
    assert.equal(get(api,statusPath,proxy,{origin:'https://remote.invalid'}).status,403);
    assert.equal(get(api,statusPath,'no').status,401);
    assert.equal(get(api,statusPath,lobby).status,403);
    assert.equal(get(api,statusPath,proxy,{Authorization:'Bearer '+lobby}).status,400);
    assert.equal(get(api,statusPath+'?token=bogus',proxy).status,404);
    assert.equal(get(api,'https://test.invalid'+statusPath,proxy).status,404);
    assert.equal(get(api,'/v1/lobby/players/'+encodeURIComponent('{'+player+'}'),lobby).status,404);
    assert.equal(get(api,statsPath,gameToken).status,405);
    assert.equal(get(api,statusPath,proxy).headers['cache-control'],'no-store');
});

test('lobby status without unrelated identity or roster; proxy grant by exact UUID/slot',()=>{
    const {api}=setup();
    assert.deepEqual(get(api,lobbyPath,lobby).body,{schema:1,uuid:player,linked:true,game:{
        gameCode:game,version:'1.8.9',stage:'READY',slot,queuePosition:null,team:'red'}});
    assert.deepEqual(get(api,'/v1/lobby/players/'+off,lobby).body,{schema:1,uuid:off,linked:false,game:null});
    assert.deepEqual(get(api,proxyPath,proxy).body,{schema:1,slot,uuid:player,allowed:true,version:'1.8.9',protocol:47});
    assert.deepEqual(get(api,proxyPath.replace(player,off),proxy).body,{schema:1,slot,uuid:off,allowed:false,version:null,protocol:null});
    assert.deepEqual(get(api,statusPath,proxy).body,{schema:1,freeSlots:1,queueSize:0});
    assert.equal(get(api,lobbyPath,proxy).status,403);
});

test('exact Java game sends; idempotency committed with effects and high-water',()=>{
    const {api,repo}=setup();
    assert.equal(post(api,readyPath,gameToken,envelope(5),gameId(5,'ready')).status,204);
    assert.equal(post(api,statsPath,gameToken,stats(2),gameId(2)).status,204);
    assert.equal(post(api,statsPath,gameToken,stats(2),gameId(2)).status,204);
    assert.equal(repo.debugEvents().length,2);
    assert.equal(post(api,statsPath,gameToken,stats(2,[row(player,{damage:999})]),gameId(2)).status,409);
    assert.equal(post(api,statsPath,gameToken,stats(1),gameId(1)).status,409);
    assert.equal(post(api,statsPath,gameToken,stats(3),gameId(3)).status,204);
    assert.equal(repo.debugEvents().length,3);
    assert.equal(post(api,statsPath,proxy,stats(4),gameId(4)).status,403);
    assert.equal(post(api,statsPath.replace(game,'FAKE'),gameToken,stats(4),gameId(4)).status,403);
});

test('validates stats roster, metadata, counters, content type, size and strict JSON',()=>{
    const {api,repo}=setup();
    for(const bad of [
        stats(2,[row(off)]),stats(2,[row(player),row(player)]),stats(2,[row(player,{team:'blue'})]),
        stats(2,[row(player,{ores:2})]),stats(2,[row(player,{damage:-1})]),
        stats(2,[row(player,{kills:9007199254740992})]),stats(2,[row(player,{won:true})]),
        stats(2,[row(player,{playSeconds:21601})]),stats(2,[row(player,{finalCapture:true})]),
        stats(2,[row()],{gameCode:'NOPE'}),stats(2,[row()],{finished:true,winnerTeam:'red'}),
        stats(2,[row()],{token:'unexpected'}), '{"gameCode":"FK7KQ2","sequence":2,"sequence":2}',
        '{"gameCode":"FK7KQ2","sequence":2}tail','['.repeat(500)+'0'+']'.repeat(500),
        '{"padding":"'+('x'.repeat(65530))+'"}'
    ]) assert.ok([400,413].includes(post(api,statsPath,gameToken,bad,gameId(2)).status));
    assert.equal(post(api,statsPath,gameToken,stats(2),gameId(1)).status,400);
    assert.equal(post(api,statsPath,gameToken,stats(2),gameId(2),{'content-type':'text/plain'}).status,415);
    assert.equal(post(api,readyPath,gameToken,'{"gameCode":"FK7KQ2","sequence":2.0}',gameId(2,'ready')).status,400);
    assert.equal(repo.debugEvents().length,0);
});

test('link code private, short lived, one time, replay safe and no cross-scope redemption',()=>{
    const {api,clock}=setup();
    assert.equal(post(api,linkPath,lobby,undefined,linkId).status,409);
    const path='/v1/lobby/players/'+off+'/link';
    const issue=post(api,path,lobby,undefined,linkId);
    assert.equal(issue.status,201);
    assert.equal(issue.body.expiresAtEpochSeconds,700);
    assert.match(issue.body.code,/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/);
    assert.deepEqual(post(api,path,lobby,undefined,linkId),issue);
    const redeem={schema:1,code:issue.body.code,accountId:'12345678901234567'};
    assert.equal(post(api,consumePath,lobby,redeem,linkId).status,403);
    const receipt=post(api,consumePath,identity,redeem,linkId);
    assert.deepEqual(receipt.body,{schema:1,uuid:off,linked:true});
    assert.deepEqual(receipt,post(api,consumePath,identity,redeem,linkId));
    assert.equal(post(api,consumePath,identity,{...redeem,accountId:'12345678901234568'},linkId).status,409);
    assert.equal(post(api,consumePath,identity,redeem,'fixture_link_request_0002').status,409);
    assert.equal(get(api,path.replace('/link',''),lobby).body.linked,true);
    clock.now=700;
    assert.equal(post(api,path,lobby,undefined,linkId).status,409);
});

test('expired code, bad UUID, rate limit and no body on link issue',()=>{
    const {api,clock}=setup();
    const p='/v1/lobby/players/'+off+'/link';
    assert.equal(post(api,p,lobby,{gameCode:game},linkId).status,400);
    assert.equal(post(api,p,lobby,undefined,'bad').status,400);
    const issue=post(api,p,lobby,undefined,linkId);
    assert.equal(post(api,p,lobby,undefined,'fixture_link_request_0002').status,429);
    clock.now+=600;
    assert.equal(post(api,consumePath,identity,{schema:1,code:issue.body.code,accountId:'12345678901234567'},linkId).status,409);
    assert.equal(post(api,p,lobby,undefined,linkId).status,409);
    assert.equal(post(api,p,lobby,undefined,'fixture_link_request_0003').status,201);
});

test('file fixture restarts, invalidates older sequences, and keeps previous transaction on commit failure',()=>{
    const dir=process.env.FK_TEST_SCRATCH;
    assert.ok(dir);
    const file=path.join(dir, 'fixture.json');
    let node=setup({file});
    assert.equal(post(node.api,statsPath,gameToken,stats(2),gameId(2)).status,204);
    const first=fs.readFileSync(file);
    node=setup({file,fault:()=>{throw new Error('injected failure');}});
    assert.equal(post(node.api,statsPath,gameToken,stats(3),gameId(3)).status,503);
    assert.deepEqual(fs.readFileSync(file),first);
    node=setup({file});
    assert.equal(post(node.api,statsPath,gameToken,stats(2),gameId(2)).status,204);
    assert.equal(post(node.api,statsPath,gameToken,stats(1),gameId(1)).status,409);
    assert.equal(node.repo.debugEvents().length,1);
    assert.ok(!fs.readFileSync(file,'utf8').includes(gameToken));
    assert.equal(post(node.api,statsPath,gameToken,stats(3),gameId(3)).status,204);
    assert.equal(node.repo.debugEvents().length,2);
});

test('seat generation rotates without reopening old event sequences or receipts',()=>{
    const parent=setup(), {repo}=parent;
    assert.equal(post(parent.api,statsPath,gameToken,stats(2),gameId(2)).status,204);
    const nextToken='fixture_other_game_secret_not_real_xx';
    const newerCreds=[...creds,credential(nextToken,{scope:'game',gameCode:game,generation:3})];
    // Same repo ledger, different verified lease generation.
    const wrap=tx=>({...tx,gameLease:(code,generation)=>generation===3?tx.gameLease(code,2):null});
    const rotated=new APIGateway({credentials:newerCreds,repo:{
        read:fn=>repo.read(tx=>fn(wrap(tx))),transact:fn=>repo.transact(tx=>fn(wrap(tx)))
    },now:()=>100});
    assert.equal(post(rotated,statsPath,gameToken,stats(3),gameId(3)).status,403);
    assert.equal(post(rotated,statsPath,nextToken,stats(2),gameId(2)).status,409);
    assert.equal(post(rotated,statsPath,nextToken,stats(1),gameId(1)).status,409);
    assert.equal(post(rotated,statsPath,nextToken,stats(3),gameId(3)).status,204);
    assert.deepEqual(repo.debugEvents().map(x=>x.generation),[2,3]);
});

test('rejects invalid UTF-8 and duplicate decoded keys, invalid proxy lease never grants',()=>{
    const {api,repo}=setup();
    const res=api.handle({method:'POST',path:readyPath,remoteAddress:'127.0.0.1',
        headers:headers(gameToken,{'content-type':'application/json','idempotency-key':gameId(5,'ready')}),
        body:Buffer.from([0xc3,0x28])});
    assert.equal(res.status,400);
    assert.equal(post(api,readyPath,gameToken,'{"gameCode":"FK7KQ2","sequence":5,"seque\\u006ece":5}',gameId(5,'ready')).status,400);
    const wrong=new APIGateway({credentials:creds,repo:{
        read:fn=>repo.read(tx=>fn({...tx,proxyView:()=>({allowed:true,stage:'ARCHIVING',version:'1.8.9',protocol:47})}))
    }});
    assert.equal(get(wrong,proxyPath,proxy).status,503);
    assert.equal(repo.debugEvents().length,0);
});

test('failed code attempts count and retry is permitted after the cooldown',()=>{
    const {api,clock}=setup();
    const issue=post(api,'/v1/lobby/players/'+off+'/link',lobby,undefined,linkId);
    for(let i=0;i<5;i++){
        assert.equal(post(api,consumePath,identity,{schema:1,code:'AAAAAAAAAA',accountId:'12345678901234567'},
            'fixture_bad_attempt_000'+i).status,409);
    }
    const ex=post(api,consumePath,identity,{schema:1,code:issue.body.code,accountId:'12345678901234567'},linkId);
    assert.equal(ex.status,429);
    assert.equal(ex.headers['retry-after'],'60');
    clock.now+=60;
    assert.equal(post(api,consumePath,identity,{schema:1,code:issue.body.code,accountId:'12345678901234567'},linkId).status,200);
});