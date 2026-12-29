'use strict';
// An immutable COMMAND snapshot. The next one inherits the two wing flags
// and the format, never the number of unspent orders.
const assert=require('node:assert/strict');
const {position,sorted}=require('./model.cjs');
const {phase}=require('./phases.cjs');
const {prepare,resolve}=require('./final-p5.cjs');
const {counters,add,finish}=require('./compare-p5.cjs');

function format(mode,spent=[]) {
  assert(mode==='ULTIMA'||(Number.isInteger(mode)&&mode>=1&&mode<=16));
  const cap=mode==='ULTIMA'?17:mode;
  function command(rows) {
    const ships=position(rows,spent);
    const left={red:cap,blue:cap},used=new Set(spent);
    assert.equal(ships.filter(s=>s.kind).length,rows.filter(r=>r[4]).length);
    for(const s of ships) if(s.kind) {
      assert(--left[s.side]>=0,'initiative limit');
      if(s.kind==='wing') used.add(s.side);
    }
    return {ships,left,next:format(mode,sorted(used))};
  }
  return Object.freeze({mode,cap,spent:Object.freeze([...spent]),command});
}

// phase() numbers the two already shuffled queues consecutively from one.
// Only the generator may trim them. Manual COMMAND rejects overflow.
function prefix(rows,cap) {
  return rows.filter(r=>r[3]||r[5]<=cap).map(r=>r[5]>cap?r.slice(0,4):r);
}
function measure(n=10000) {
  assert(Number.isSafeInteger(n)&&n>0);
  const formats=[1,3,6,10,16,'ULTIMA'].map(k=>format(k));
  const results={},keys=['B','reduced','common'];
  for(const f of formats) results[f.mode]={n,orders:0,wings:0,p3Open:0,
    stats:Object.fromEntries(keys.map(k=>[k,counters()]))};
  const start=performance.now();
  for(let i=0;i<n;i++) {
    const rows=phase(i);
    for(const f of formats) {
      const {ships}=f.command(prefix(rows,f.cap)),out=results[f.mode];
      out.orders+=ships.filter(t=>t.kind).length;
      out.wings+=ships.filter(t=>t.kind==='wing').length;
      const t=performance.now(),p=prepare(ships),base=performance.now()-t;
      if(p.prior.status==='open') out.p3Open++;
      for(const k of keys) {
        const begin=performance.now(),r=resolve(ships,k,p);
        const stats=out.stats[k];
        add(stats,r,base+performance.now()-begin,ships);
        if(r.status==='open') stats.examples.open??=i;
        if(r.lostGuarantees?.length) stats.examples.lost??=i;
      }
    }
  }
  for(const f of Object.values(results)) for(const c of Object.values(f.stats)) {
    finish(c);
    // This series has no historical P4 comparator.
    for(const name of ['changedP4','changesP3','previousOpenResolved']) delete c[name];
  }
  return {results,seconds:(performance.now()-start)/1000};
}
module.exports={format,prefix,measure};
if(require.main===module) console.log(JSON.stringify(measure(Number(process.argv[2]||10000)),null,2));
