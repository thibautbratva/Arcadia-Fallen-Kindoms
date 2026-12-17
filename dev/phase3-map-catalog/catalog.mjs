import assert from 'node:assert/strict';
export function validate(data) {
 assert.equal(data.schema,1);
 assert.ok(Array.isArray(data.maps)&&data.maps.length===12);
 const versions=['1.7.10','1.8.9','26.3'], ids=new Set(), seeds=new Set();
 for(const x of data.maps){
  assert.ok(versions.includes(x.version)&&/^[a-z][a-z0-9_-]{1,30}$/.test(x.id));
  const key=x.version+'/'+x.id; assert.ok(!ids.has(key)); ids.add(key);
  assert.ok(typeof x.seed==='string'&&/^-?(0|[1-9][0-9]{0,18})$/.test(x.seed));
  const s=BigInt(x.seed); assert.ok(s>=-(2n**63n)&&s<2n**63n&&!seeds.has(s));seeds.add(s);
  assert.ok(Number.isInteger(x.radius)&&x.radius>=128&&x.radius<=29999984);
  assert.ok(Number.isInteger(x.teams)&&x.teams>=2&&x.teams<=4);
  assert.equal(x.status,'seed-only'); assert.equal(x.access,'free');
 }
 for(const v of versions)assert.equal(data.maps.filter(x=>x.version===v).length,4);
 return true;
}