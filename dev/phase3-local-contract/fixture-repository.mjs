import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

const alphabet='23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const empty=()=>({schema:1,receipts:{},high:{},events:[],links:{},codes:{},activeByPlayer:{},
    accountToPlayer:{},issueRate:{},redeemRate:{},serial:0});
function fixtureCode(serial){
    let out='';
    for(let i=0;i<10;i++){
        out+=alphabet[serial%alphabet.length];
        serial=Math.floor(serial/alphabet.length);
    }
    return out;
}

/**
 * Fixture only: deterministic fake link codes and single-writer diagnostics. No live identities.
 * Writes synthetic JSON with all effects+receipts staged together. Do not mount as prod repository.
 */
export class FixtureRepository {
    #data; #opts; #file; #busy=false;
    constructor(opts){
        this.#opts={...opts};
        this.#file=opts.file;
        if(!this.#file) this.#data=empty();
        else {
            const name=path.basename(this.#file);
            if(name!=='fixture.json'||!path.isAbsolute(this.#file)) throw new Error('test fixture filename');
            const real=fs.realpathSync(path.dirname(this.#file));
            this.#file=path.join(real,name);
            try {
                const state=fs.lstatSync(this.#file);
                if(!state.isFile()||state.isSymbolicLink()||state.size>1024*1024) throw new Error('invalid fixture');
                this.#data=JSON.parse(fs.readFileSync(this.#file,'utf8'));
                if(this.#data.schema!==1) throw new Error('fixture schema');
            } catch(e) {if(e.code!=='ENOENT') throw e; this.#data=empty();}
        }
    }
    read(fn) {
        return structuredClone(fn(this.#view(structuredClone(this.#data))));
    }
    transact(fn) {
        if(this.#busy) throw new Error('fixture is already in transaction');
        this.#busy=true;
        try {
            const draft=structuredClone(this.#data);
            const result=fn(this.#view(draft));
            if(!result || typeof result.then==='function') throw new Error('fixture requires synchronous callbacks');
            if(JSON.stringify(draft)!==JSON.stringify(this.#data)){
                if(this.#file) this.#persist(draft);
                else this.#opts.fault?.();
                this.#data=draft;
            }
            return structuredClone(result);
        } finally { this.#busy=false; }
    }
    debugEvents(){return structuredClone(this.#data.events);}
    #persist(draft){
        const bytes=Buffer.from(JSON.stringify(draft),'utf8');
        if(bytes.length>1024*1024) throw new Error('fixture is full');
        const temp=path.join(path.dirname(this.#file),'.fixture-'+randomUUID()+'.tmp');
        try {
            const fd=fs.openSync(temp,'wx',0o600);
            try {
                fs.writeFileSync(fd,bytes);
                fs.fsyncSync(fd);
            } finally {fs.closeSync(fd);}
            this.#opts.fault?.();
            fs.renameSync(temp,this.#file);
        } finally {
            try {fs.unlinkSync(temp);}
            catch(e){if(e.code!=='ENOENT') throw e;}
        }
    }
    #view(data){
        const {player,other,game,slot}=this.#opts;
        const linked=uuid=>uuid===player || uuid===other || Object.hasOwn(data.links,uuid);
        return {
            lobbyView(uuid) {
                if(uuid===player) return {linked:true,game:{gameCode:game,slot,version:'1.8.9',
                    stage:'READY',queuePosition:null,team:'red'},internal:'not serialized'};
                return linked(uuid)?{linked:true,game:null}:null;
            },
            proxyView(requestedSlot,uuid) {
                return requestedSlot===slot && uuid===player?
                    {allowed:true,stage:'READY',version:'1.8.9',protocol:47,otherAccount:'not serialized'}:null;
            },
            proxyStatus:()=>({freeSlots:1,queueSize:0}),
            gameLease:(code,generation)=>code===game && generation===2?{roster:{[player]:'red'},maxSeconds:7200}:null,
            acceptGameEvent:event=>data.events.push(structuredClone(event)),
            highWater:stream=>Object.hasOwn(data.high,stream)?data.high[stream]:-1,
            setHighWater:(stream,sequence)=>{data.high[stream]=sequence;},
            getReceipt:key=>Object.hasOwn(data.receipts,key)?data.receipts[key]:null,
            putReceipt:(key,entry)=>{data.receipts[key]=structuredClone(entry);},
            issueLink({uuid,actor,now,ttlSeconds}) {
                if(linked(uuid)) return {kind:'conflict'};
                const k=actor+'/'+uuid, next=data.issueRate[k]??0;
                if(next>now) return {kind:'limited',retryAfter:next-now};
                const prev=data.activeByPlayer[uuid];
                if(prev && data.codes[prev]) data.codes[prev].used=true;
                const code=fixtureCode(++data.serial);
                data.codes[code]={uuid,expiresAt:now+ttlSeconds,used:false};
                data.activeByPlayer[uuid]=code;
                data.issueRate[k]=now+60;
                return {kind:'ok',code,expiresAt:now+ttlSeconds};
            },
            redeemLink({accountId,code,actor,now}) {
                const k=actor+'/'+accountId;
                const rate=data.redeemRate[k]??{start:now,count:0};
                if(rate.start+60<=now){rate.start=now;rate.count=0;}
                if(rate.count>=5) return {kind:'limited',retryAfter:rate.start+60-now};
                rate.count++;
                data.redeemRate[k]=rate;
                const match=data.codes[code];
                if(!match || match.expiresAt<=now || match.used || linked(match.uuid) ||
                    Object.hasOwn(data.accountToPlayer,accountId)) return {kind:'conflict'};
                match.used=true;
                data.links[match.uuid]=accountId;
                data.accountToPlayer[accountId]=match.uuid;
                return {kind:'ok',uuid:match.uuid};
            }
        };
    }
}