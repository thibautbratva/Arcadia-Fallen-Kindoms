const assert=require('node:assert/strict'),z=require('node:zlib'),has=require('./nbt17.cjs');
const label='Rejoindre ma partie';
const packed=z.gzipSync(Buffer.from(label));
const buf=Buffer.concat([Buffer.from([1,0,2,255,255,0,1,1,0,0,0,packed.length]),packed]);
assert.ok(has(buf,label));assert.ok(!has(buf,'other'));assert.ok(!has(buf.subarray(0,-1),label));assert.ok(!has(Buffer.from([0,0,1,255,255]),label));console.log('PASS 4 NBT checks');
