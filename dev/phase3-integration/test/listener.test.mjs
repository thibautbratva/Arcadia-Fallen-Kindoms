import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {makeHandler,createLocalServer} from '../src/listener.mjs';

async function run(rawHeaders, {host='127.0.0.1',headers=rawHeaders,body='',url='/v1/proxy/status'}={}) {
 let calls=[], res={writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=body;}};
 let req=new PassThrough(); req.rawHeaders=headers;req.socket={remoteAddress:host};req.method='GET';req.url=url;req.httpVersion='1.1';
 const handler=makeHandler({handle(x){calls.push(x);return {status:200,headers:{'cache-control':'no-store'},body:{schema:1}};}});
 req.end(body); await handler(req,res);return {res,calls};
}
test('transport passes true loopback original headers and does not start on construction',async()=>{
 const server=createLocalServer({handle(){throw Error('not called');}});assert.equal(server.listening,false);
 const {res,calls}=await run(['Host','127.0.0.1:30100','Authorization','Bearer fixture']);
 assert.equal(res.status,200);assert.equal(calls.length,1);assert.equal(calls[0].remoteAddress,'127.0.0.1');
 assert.equal(calls[0].headers.authorization,'Bearer fixture');
});
test('transport refuses duplicate host, forwarded origin, wrong peer, chunking and oversized payload',async()=>{
 for(const [headers,opts,status] of [
  [['Host','127.0.0.1:30100','hOSt','127.0.0.1:30100'],{},400],
  [['Host','127.0.0.1:30100','X-Forwarded-For','127.0.0.1'],{},403],
  [['Host','127.0.0.1:30100'],{host:'10.0.0.1'},403],
  [['Host','127.0.0.1:35864'],{},403],
  [['Host','127.0.0.1:30100','Transfer-Encoding','chunked'],{},400],
  [['Host','127.0.0.1:30100','Content-Length','65537'],{},413],
  [['Host','127.0.0.1:30100'],{body:'a'.repeat(65537)},413],
 ]){
  const {res,calls}=await run(headers,opts);assert.equal(res.status,status);assert.equal(calls.length,0);
 }
});
