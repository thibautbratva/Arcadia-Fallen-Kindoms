import {createServer} from 'node:http';
export const LOCAL_ADDRESS = '127.0.0.1';
export const DEFAULT_PORT = 30100;
const maxBody=65536;
const blocked=['origin','forwarded','x-forwarded-for','x-forwarded-host','x-forwarded-port','x-forwarded-proto',
 'x-http-method-override','x-http-method','x-method-override','proxy-authorization','proxy-connection'];
function reject(status) { throw Object.assign(Error('rejected'),{status}); }
function headerMap(raw,host){
 if(!Array.isArray(raw)||raw.length%2!==0||raw.length>80)reject(400);
 const headers=Object.create(null);
 for(let i=0;i<raw.length;i+=2){
  if(typeof raw[i]!=='string'||typeof raw[i+1]!=='string')reject(400);
  const k=raw[i].toLowerCase(),v=raw[i+1];
  if(!/^[a-z0-9!#$%&'*+.^_`|~-]{1,60}$/.test(k)||v.length>1000||/[\u0000-\u001f\u007f]/.test(v)||Object.hasOwn(headers,k))reject(400);
  headers[k]=v;
 }
 if(headers.host!==host||blocked.some(k=>Object.hasOwn(headers,k)))reject(403);
 if(headers['transfer-encoding']!==undefined||headers.upgrade!==undefined||headers.expect!==undefined)reject(400);
 if(headers['content-length']!==undefined){
  if(!/^(?:0|[1-9][0-9]*)$/.test(headers['content-length']))reject(400);
  if(Number(headers['content-length'])>maxBody)reject(413);
 }
 return headers;
}
function answer(res,status,body=undefined,headers={}){
 const init={'cache-control':'no-store','connection':'close','x-content-type-options':'nosniff'};
 const hb=headers['retry-after'];
 if(typeof hb==='string' && /^[0-9]{1,4}$/.test(hb))init['retry-after']=hb;
 if(status===401)init['www-authenticate']='Bearer';
 if(body!==null && body!==undefined && status!==204){
  const payload=Buffer.from(JSON.stringify(body));
  init['content-type']='application/json; charset=utf-8';init['content-length']=payload.length;
  res.writeHead(status,init);res.end(payload);
 }else{res.writeHead(status,init);res.end();}
}
export function makeHandler(gateway,{health=()=>true}={}){
 return async function localRequest(req,res){
  try{
   if(req.socket?.remoteAddress!==LOCAL_ADDRESS||req.httpVersion!=='1.1')reject(403);
   const headers=headerMap(req.rawHeaders,LOCAL_ADDRESS+':'+DEFAULT_PORT);
   if(typeof req.url!=='string'||req.url.length>160)reject(404);
   const chunks=[];let len=0;
   for await (const chunk of req){
    if(!Buffer.isBuffer(chunk))reject(400);
    len+=chunk.length;
    if(len>maxBody)reject(413);
    chunks.push(chunk);
   }
   if((headers['content-length']!==undefined&&Number(headers['content-length'])!==len)||
      (len>0&&headers['content-length']===undefined))reject(400);
   if(req.url==='/healthz'){
    if(req.method!=='GET'||len!==0||Object.hasOwn(headers,'authorization')||Object.hasOwn(headers,'idempotency-key'))reject(400);
    answer(res,health()===true?204:503);return;
   }
   const result=gateway.handle({method:req.method,remoteAddress:req.socket.remoteAddress,headers,path:req.url,body:Buffer.concat(chunks,len)});
   answer(res,result.status,result.body,result.headers);
  }catch(e){
   if(!res.headersSent&&!res.destroyed){
    const status=[400,403,404,413].includes(e?.status)?e.status:503;
    answer(res,status,{error:'request rejected'});
   }
  }
 };
}
export function createLocalServer(gateway,opts){
 const handler=makeHandler(gateway,opts);
 const server=createServer({maxHeaderSize:8192,requestTimeout:5000,headersTimeout:3000},handler);
 server.maxRequestsPerSocket=1;
 server.maxConnections=16;
 server.setTimeout(5000, socket=>socket.destroy());
 server.on('checkContinue',(_req,res)=>answer(res,417,{error:'request rejected'}));
 server.on('connect',(_req,socket)=>socket.destroy());
 server.on('upgrade',(_req,socket)=>socket.destroy());
 return server;
}
