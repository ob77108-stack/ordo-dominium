'use strict';
const assert=require('node:assert/strict'),os=require('node:os');
const {records}=require('../experiments/resolution-p14/read.cjs');
const {check}=require('./battle-fixtures.cjs');
function stats(ms) {
  ms.sort((a,b)=>a-b);
  return {n:ms.length,median:ms[Math.floor(ms.length/2)],p95:ms[Math.ceil(ms.length*.95)-1],max:ms.at(-1)};
}
async function archive(){
  const times=[],full=[],six=[],kinds={},failures=[];
  let total=0,projections=0,contacts=0,slow=null;
  for await(const t of records()) {
    if(t.duplicate||!t.L2||!t.groups) continue;
    total++;
    kinds[t.kind]=(kinds[t.kind]||0)+1;
    const single=new Set(t.rows.filter(r=>r[3]).map(r=>r[1])).size<2;
    if(single) projections++;
    try {
      const r=check(t.rows,t.prior,true,single?null:times);
      contacts+=r.contacts.length;
      const ms=times.at(-1);
      if(!single&&(!slow||ms>slow.ms)) slow={ms,n:t.n};
      if(t.rows.filter(u=>u[3]).length===32) full.push(ms);
      if(t.rows.filter(u=>u[4]).length===6) six.push(ms);
    } catch(e) {
      failures.push(t.n);
      if(failures.length<=3) console.error(t.n,t.rows,e);
    }
  }
  console.log(JSON.stringify({total,kinds,projections,contacts,transforms:3*total,failures:failures.length,
    environment:[os.type(),os.release(),os.arch(),os.cpus()[0].model,process.version],
    milliseconds:stats(times),slow,full:stats(full),six:stats(six)},null,2));
  assert.equal(total,38438);assert.equal(times.length+projections,total);
  assert.equal(failures.length,0);assert.equal(contacts,11448);
}
archive();
