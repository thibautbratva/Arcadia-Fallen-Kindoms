import {createHash,timingSafeEqual} from 'node:crypto';

const CODE=/^[A-Z0-9]{4,16}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const TEAM=/^[a-z][a-z0-9_-]{0,15}$/;
const TOKEN=/^[A-Za-z0-9_-]{32,128}$/;
const REQ_ID=/^[A-Za-z0-9_-]{16,64}$/;
const LINK=/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/;
const ACCOUNT=/^[1-9][0-9]{16,19}$/;
const SLOTS=['fk-1','fk-2'];
const STAGES=['QUEUED','PREPARING','READY','RUNNING','PAUSED','ARCHIVING'];
const VERSIONS=['1.7.10','1.8.9','26.3'];
const SCOPES=['game','lobby','proxy','identity'];
const MAX_BODY=65536;
const MAX_COUNTER=Number.MAX_SAFE_INTEGER;
const JSON_TYPE=/^application\/json(?:;\s*charset=utf-8)?$/i;
const OPTIONS={
    '/v1/lobby/players':/^\/v1\/lobby\/players\/([^/]+)(\/link)?$/,
    '/v1/proxy/slots':/^\/v1\/proxy\/slots\/([^/]+)\/players\/([^/]+)$/,
    '/v1/games':/^\/v1\/games\/([^/]+)\/(ready|heartbeat|started|stats|ended|paused)$/
};

class Rejected extends Error {
    constructor(status) { super('Request rejected'); this.status=status; }
}
const check=(condition,status=400)=>{if(!condition) throw new Rejected(status);};
const matches=(pattern,value)=>typeof value==='string' && pattern.test(value);
const int=(n,min,max)=>Number.isSafeInteger(n) && !Object.is(n,-0) && n>=min && n<=max;
const oneOf=(choices,value)=>choices.includes(value);
const hash=(raw)=>createHash('sha256').update(raw).digest();
function fields(value,names,status=400) {
    check(value!==null && typeof value==='object' && !Array.isArray(value)
        && Object.keys(value).length===names.length
        && names.every(k=>Object.hasOwn(value,k)),status);
    return value;
}
const response=(status,body=null,extra={})=>({...{status,body},headers:{'cache-control':'no-store',
    'x-content-type-options':'nosniff',...(body===null?{}:{'content-type':'application/json; charset=utf-8'}),...extra}});
const invalid=(status)=>response(status,{schema:1,error:({
    400:'invalid_request',401:'unauthorized',403:'forbidden',404:'not_found',405:'wrong_method',
    409:'conflict',413:'request_too_large',415:'unsupported_media',429:'rate_limit',503:'unavailable'
})[status]??'unavailable'},status===401?{'www-authenticate':'Bearer'}:{});

/** The wire boundary consumes only digests and scoped identities; throwaway fixtures can derive them. */
export function credential(token,identity) {
    check(matches(TOKEN,token));
    return {...identity,digest:hash(token).toString('hex')};
}

function normalizeHeaders(raw) {
    check(raw!==null && typeof raw==='object' && !Array.isArray(raw));
    const out=Object.create(null);
    const entries=Object.entries(raw);
    check(entries.length<=40);
    for(const [name,value] of entries) {
        const key=name.toLowerCase();
        check(/^[!#$%&'*+.^_a-z0-9~-]{1,60}$/.test(key) && !Object.hasOwn(out,key)
            && typeof value==='string' && value.length<=1000 && !/[\u0000-\u001f\u007f]/.test(value));
        out[key]=value;
    }
    return out;
}

function route(path) {
    check(typeof path==='string' && path.length<=160 && /^\/[a-zA-Z0-9/_-]+$/.test(path),404);
    if(path==='/v1/proxy/status') return {scope:'proxy',method:'GET',kind:'status'};
    if(path==='/v1/accounts/link') return {scope:'identity',method:'POST',kind:'redeem'};
    let m=OPTIONS['/v1/lobby/players'].exec(path);
    if(m && matches(UUID,m[1])) return {scope:'lobby',method:m[2]?'POST':'GET',kind:m[2]?'issue':'lobby',uuid:m[1]};
    m=OPTIONS['/v1/proxy/slots'].exec(path);
    if(m && oneOf(SLOTS,m[1]) && matches(UUID,m[2])) return {scope:'proxy',method:'GET',kind:'access',slot:m[1],uuid:m[2]};
    m=OPTIONS['/v1/games'].exec(path);
    if(m && matches(CODE,m[1])) return {scope:'game',method:'POST',kind:'event',gameCode:m[1],event:m[2]};
    throw new Rejected(404);
}

class Decimal {constructor(value){this.value=value;}}
function parseBytes(body) {
    try {
        const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(body);
        let cursor=0,nodes=0;
        const space=()=>{while(cursor<s.length && /[\u0020\n\r\t]/.test(s[cursor])) cursor++;};
        const string=/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
        const atom=/true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
        function key() {
            string.lastIndex=cursor;
            const m=string.exec(s);
            check(m!==null);
            cursor=string.lastIndex;
            return JSON.parse(m[0]);
        }
        function value(depth) {
            check(depth<=20 && ++nodes<=4096);
            space();
            if(s[cursor]==='"') return key();
            if(s[cursor]==='{') {
                const obj=Object.create(null);
                cursor++; space();
                if(s[cursor]==='}') {cursor++;return obj;}
                while(true) {
                    const k=key();
                    check(!Object.hasOwn(obj,k));
                    space();check(s[cursor++]===':');
                    obj[k]=value(depth+1);space();
                    if(s[cursor]==='}') {cursor++;return obj;}
                    check(s[cursor++]===',');space();
                }
            }
            if(s[cursor]==='['){
                const a=[];
                cursor++;space();
                if(s[cursor]===']') {cursor++;return a;}
                while(true) {
                    a.push(value(depth+1));space();
                    if(s[cursor]===']'){cursor++;return a;}
                    check(s[cursor++]===',');
                }
            }
            atom.lastIndex=cursor;
            const m=atom.exec(s);
            check(m!==null);
            cursor=atom.lastIndex;
            const v=JSON.parse(m[0]);
            if(typeof v!=='number') return v;
            check(Number.isFinite(v));
            return /[.eE]/.test(m[0])?new Decimal(v):v;
        }
        const parsed=value(0);
        space();check(cursor===s.length);
        return parsed;
    } catch {throw new Rejected(400);}
}

function gameDocument(data,event,gameCode) {
    if(event==='stats') {
        fields(data,['schema','gameCode','sequence','finished','winnerTeam','players']);
        check(data.schema===1 && typeof data.finished==='boolean'
            && (data.winnerTeam===null || (data.finished && matches(TEAM,data.winnerTeam)))
            && Array.isArray(data.players) && data.players.length>=1 && data.players.length<=16);
        const seen=new Set(), teams=new Set();
        let finalCaptures=0;
        for(const row of data.players) {
            fields(row,['uuid','team','kills','deaths','damage','blocksPlaced','blocksBroken','ores',
                'playSeconds','assaults','finalCapture','won']);
            check(matches(UUID,row.uuid) && !seen.has(row.uuid) && matches(TEAM,row.team));
            seen.add(row.uuid); teams.add(row.team);
            for(const k of ['kills','deaths','blocksPlaced','blocksBroken','assaults']) check(int(row[k],0,MAX_COUNTER));
            check(int(row.ores,0,row.blocksBroken) && int(row.playSeconds,0,21600));
            row.damage=row.damage instanceof Decimal?row.damage.value:row.damage;
            check(typeof row.damage==='number' && Number.isFinite(row.damage) && row.damage>=0);
            check(typeof row.finalCapture==='boolean' && row.won===(row.team===data.winnerTeam));
            if(row.finalCapture){
                check(data.finished && row.won && row.assaults>=1);
                finalCaptures++;
            }
        }
        check(finalCaptures<=1 && (data.winnerTeam===null || teams.has(data.winnerTeam)));
    } else {
        fields(data,['gameCode','sequence']);
    }
    check(data.gameCode===gameCode && int(data.sequence,0,MAX_COUNTER));
    return data;
}

function projectLobby(uuid,model) {
    if(model===null) return {schema:1,uuid,linked:false,game:null};
    check(model!==null && typeof model==='object' && typeof model.linked==='boolean',503);
    if(!model.game) return {schema:1,uuid,linked:model.linked,game:null};
    const {gameCode,version,stage,slot,queuePosition,team}=model.game;
    check(model.linked && matches(CODE,gameCode) && oneOf(VERSIONS,version) && oneOf(STAGES,stage),503);
    check(stage==='QUEUED'||stage==='PAUSED'?slot===null:
        (stage==='READY'||stage==='RUNNING'?oneOf(SLOTS,slot):(slot===null||oneOf(SLOTS,slot))),503);
    check(queuePosition===null || (stage==='QUEUED' && int(queuePosition,1,10000)),503);
    check(team===null || matches(TEAM,team),503);
    return {schema:1,uuid,linked:true,game:{gameCode,version,stage,slot,queuePosition,team}};
}

function projectProxy(slot,uuid,model) {
    if(model===null || model.allowed===false) return {schema:1,slot,uuid,allowed:false,version:null,protocol:null};
    check(model.allowed===true && oneOf(['READY','RUNNING'],model.stage)
        && oneOf(VERSIONS,model.version) && int(model.protocol,1,0x7fffffff),503);
    check(model.version==='26.3' || model.protocol===(model.version==='1.8.9'?47:5),503);
    return {schema:1,slot,uuid,allowed:true,version:model.version,protocol:model.protocol};
}

const bodyFrom=(request)=> {
    if(request.body===undefined) return Buffer.alloc(0);
    check(Buffer.isBuffer(request.body));
    check(request.body.length<=MAX_BODY,413);
    return request.body;
};

/**
 * No server, listener, proxy or client dependencies. Input must come from an actual local transport
 * (trusted socket peer, original Host, no forwarded fields). .transact must be synchronous and atomic.
 */
export class APIGateway {
    #repo; #credentials; #now;
    constructor({repo,credentials,now=()=>Math.floor(Date.now()/1000)}) {
        check(Array.isArray(credentials) && credentials.length>0 && credentials.length<=64);
        const used=new Set();
        this.#credentials=credentials.map(c=>{
            check(matches(/^[a-f0-9]{64}$/,c.digest) && !used.has(c.digest) && oneOf(SCOPES,c.scope));
            used.add(c.digest);
            if(c.scope==='game') check(matches(CODE,c.gameCode) && int(c.generation,1,MAX_COUNTER));
            const id=c.id??c.scope;
            check(matches(/^[a-zA-Z0-9_-]{1,64}$/,id));
            return {digest:Buffer.from(c.digest,'hex'),scope:c.scope,id,gameCode:c.gameCode,generation:c.generation};
        });
        this.#repo=repo; this.#now=now;
    }
    handle(request) {
        try {
            check(request.remoteAddress==='127.0.0.1',403);
            const headers=normalizeHeaders(request.headers);
            check(headers.host==='127.0.0.1:30100' && headers.origin===undefined,403);
            for(const header of ['x-forwarded-for','x-forwarded-host','forwarded','x-http-method-override'])
                check(headers[header]===undefined,403);
            const r=route(request.path);
            const auth=/^Bearer ([A-Za-z0-9_-]{32,128})$/.exec(headers.authorization??'');
            check(auth!==null,401);
            const digest=hash(auth[1]);
            let selected;
            for(const c of this.#credentials) if(timingSafeEqual(digest,c.digest)) selected=c;
            check(selected!==undefined,401);
            check(selected.scope===r.scope && (r.scope!=='game'||selected.gameCode===r.gameCode),403);
            check(request.method===r.method,405);
            const body=bodyFrom(request);
            if(r.method==='GET'){
                check(body.length===0 && headers['idempotency-key']===undefined);
                return this.#repo.read(tx=>{
                    if(r.kind==='lobby') return response(200,projectLobby(r.uuid,tx.lobbyView(r.uuid)));
                    if(r.kind==='access') return response(200,projectProxy(r.slot,r.uuid,tx.proxyView(r.slot,r.uuid)));
                    const {freeSlots,queueSize}=tx.proxyStatus();
                    check(int(freeSlots,0,2)&&int(queueSize,0,10000),503);
                    return response(200,{schema:1,freeSlots,queueSize});
                });
            }
            check(headers['content-encoding']===undefined,415);
            if(r.kind==='issue') check(body.length===0);
            else check(matches(JSON_TYPE,headers['content-type']),415);
            const key=headers['idempotency-key'];
            let doc=null, ledger, stream;
            if(r.kind==='event') {
                doc=gameDocument(parseBytes(body),r.event,r.gameCode);
                check(key===r.gameCode+':'+r.event+':'+doc.sequence);
                stream=r.gameCode+':'+r.event;
                ledger='game/'+key; // never reset across slot generations
            } else {
                check(matches(REQ_ID,key));
                if(r.kind==='redeem'){
                    doc=fields(parseBytes(body),['schema','code','accountId']);
                    check(doc.schema===1 && matches(LINK,doc.code) && matches(ACCOUNT,doc.accountId));
                }
                ledger=r.kind+'/'+selected.id+'/'+(r.uuid??'')+'/'+key;
            }
            const fingerprint=hash(body).toString('hex');
            const now=this.#now();
            check(int(now,0,MAX_COUNTER-600),503);
            return this.#repo.transact(tx=>{
                let lease;
                if(r.kind==='event'){
                    lease=tx.gameLease(r.gameCode,selected.generation);
                    check(lease!==null,403);
                }
                const prior=tx.getReceipt(ledger);
                if(prior!==null){
                    check(prior.fingerprint===fingerprint,409);
                    if(r.kind==='event') check(prior.generation===selected.generation,409);
                    if(r.kind==='issue'){
                        check(prior.response.body.expiresAtEpochSeconds>now,409);
                        check(!tx.lobbyView(r.uuid)?.linked,409);
                    }
                    return prior.response;
                }
                let result;
                if(r.kind==='event'){
                    check(doc.sequence>tx.highWater(stream),409);
                    if(r.event==='stats'){
                        check(int(lease.maxSeconds,1,21600) && lease.roster!==null && typeof lease.roster==='object',503);
                        check(doc.players.length===Object.keys(lease.roster).length,400);
                        for(const row of doc.players){
                            check(Object.hasOwn(lease.roster,row.uuid) && lease.roster[row.uuid]===row.team
                                && row.playSeconds<=lease.maxSeconds);
                        }
                    }
                    tx.acceptGameEvent({gameCode:r.gameCode,generation:selected.generation,event:r.event,document:doc});
                    tx.setHighWater(stream,doc.sequence);
                    result=response(204);
                } else if(r.kind==='issue'){
                    const issue=tx.issueLink({uuid:r.uuid,actor:selected.id,now,ttlSeconds:600});
                    if(issue.kind==='limited') {
                        check(int(issue.retryAfter,1,3600),503);
                        result=response(429,invalid(429).body,{'retry-after':String(issue.retryAfter)});
                    } else if(issue.kind==='conflict') result=invalid(409);
                    else {
                        check(issue.kind==='ok' && matches(LINK,issue.code) && issue.expiresAt===now+600,503);
                        result=response(201,{schema:1,uuid:r.uuid,code:issue.code,expiresAtEpochSeconds:issue.expiresAt});
                    }
                } else {
                    const consume=tx.redeemLink({accountId:doc.accountId,code:doc.code,actor:selected.id,now});
                    if(consume.kind==='limited'){
                        check(int(consume.retryAfter,1,3600),503);
                        result=response(429,invalid(429).body,{'retry-after':String(consume.retryAfter)});
                    } else if(consume.kind==='conflict') result=invalid(409);
                    else {
                        check(consume.kind==='ok' && matches(UUID,consume.uuid),503);
                        result=response(200,{schema:1,uuid:consume.uuid,linked:true});
                    }
                }
                if(result.status<300) tx.putReceipt(ledger,{fingerprint,generation:selected.generation??null,response:result});
                return result;
            });
        } catch(e) {return invalid(e instanceof Rejected?e.status:503);}
    }
}