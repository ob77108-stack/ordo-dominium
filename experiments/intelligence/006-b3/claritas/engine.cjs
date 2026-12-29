'use strict';
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path');
const assert=require('node:assert/strict');
// A private copy of the lab bindings. No edits to the canonical source or shared B2 module.
const {source}=require('../../006-b2/load.cjs');
const {OD,Lab:L,III,II}=Function(source+'\nreturn {OD,Lab,III,II}')();
const p18=OD.battle;
let meter=null;
OD.battle=Object.freeze({resolveWego(input){
  if(meter){
    assert.ok(meter.calls<meter.limit,'P18 budget exceeded');
    meter.calls++;
  }
  return p18.resolveWego(input);
}});
function measure(limit,job){
  assert.ok(!meter && Number.isSafeInteger(limit) && limit>0);
  meter={limit,calls:0};
  try {
    const start=performance.now(),value=job(),elapsed=performance.now()-start;
    return {value,elapsed,calls:meter.calls};
  } finally { meter=null; }
}
const profiles=Object.freeze(Object.fromEntries(Object.entries({
  cadet:[5,3,15],commander:[9,7,63],admiral:[14,10,140]
}).map(([k,a])=>[k,Object.freeze(a)])));
function choose(view,id,seed,profile,budgetMs) {
  const [n,m,limit]=profiles[profile];
  const {value:d,calls,elapsed}=measure(limit,()=>id==='I'?
    L.decide(view,{seed,width:[n,m],budgetMs}):
    III.decide(view,{seed,variant:'A',features:'t',profile,budgetMs}));
  assert.ok(id==='I'||id==='III-A/S');
  assert.equal(d.simulations,calls);
  OD.command.prepare(L.snapshot(view,{[view.side]:d.plan,[L.other(view.side)]:[]}));
  return {plan:d.plan,calls,elapsed,rows:d.completed,complete:d.complete,empty:!d.completed};
}
const read=(key,old=false)=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(__dirname,old?'../../006-b2/data':'data',key+'.json.gz'))));
function save(key,rows){
  const dir=path.join(__dirname,'data');
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,key+'.json.gz'),z.gzipSync(JSON.stringify(rows)));
}
module.exports={L,OD,III,II,profiles,measure,choose,read,save};
