'use strict';
const assert=require('node:assert/strict');
const {L,OD,read,save,measure}=require('./engine.cjs');
const {sides,bySide}=OD.command;
function effect(b,plans,s) {
  const t=L.other(s),without=plans[s].filter(x=>!L.wing(x));
  assert.equal(plans[s].length-without.length,1);
  // Drop only this sortie. The snapshot builder compacts sequence numbers, preserving order.
  const pair=measure(2,()=>[L.simulate(b,plans),L.simulate(b,{...plans,[s]:without})]);
  assert.equal(pair.calls,2);
  const [a,z]=pair.value;
  const state=r=>{
    const losses=bySide(side=>r.lossesBySide[side].length);
    for(const side of sides) {
      assert.equal(losses[side],b.hulls.filter(h=>h.alive&&h.side===side).length-r.liveCounts[side]);
    }
    const {winner,reason,next}=r.outcome;
    return {losses,win:winner===s,loss:winner===t,draw:winner==='draw',continue:next==='COMMAND',
      reason,activation:!b.dominium.active&&r.dominium.active,control:r.control,
      holder:r.dominium.holder,count:r.dominium.count,occurrence:r.repetition.occurrence};
  };
  const A=state(a),B=state(z),killed=A.losses[t]-B.losses[t],saved=B.losses[s]-A.losses[s];
  const net=killed+saved;
  const legacy={killed:z.liveCounts[t]-a.liveCounts[t],saved:a.liveCounts[s]-z.liveCounts[s]};
  return {A,B,killed,saved,net,positive:net>0,legacy};
}
function audit(key) {
  const games=read(key,true),records=[];
  let replay=0;
  for(const g of games){
    let b=g.initial;
    for(const [j,row] of g.rounds.entries()){
      const plans=row.plans;
      const r=L.simulate(b,plans);replay++;
      assert.deepEqual(r.board,row.board);
      assert.deepEqual(r.dominium,row.dom);
      assert.equal(r.repetition.occurrence,row.repeat);
      for(const s of sides){
        const wing=plans[s].find(L.wing);
        assert.equal(!!wing,!!row.air[s]);
        if(!wing) continue;
        const x=effect(b,plans,s);
        assert.equal(x.legacy.killed,row.air[s].killed);
        assert.equal(x.legacy.saved,row.air[s].saved);
        assert.equal(x.A.occurrence,r.repetition.occurrence);
        records.push({key,i:g.config.i,round:j+1,seed:g.config.seed,side:s,id:g.config[s],target:wing.to,
          opposingWing:plans[L.other(s)].some(L.wing),...x});
      }
      if(j+1<g.rounds.length)b=L.advance(r);
      else assert.equal(r.outcome.winner,g.winner);
    }
  }
  return {games:games.length,replay,records};
}
function summarize(rows){
  const n=f=>rows.filter(f).length;
  const sum=f=>rows.reduce((s,r)=>s+f(r),0);
  const result={flights:rows.length,first:n(r=>r.round===1),avg:sum(r=>r.round)/rows.length,
    legacyKilled:sum(r=>r.legacy.killed),legacySaved:sum(r=>r.legacy.saved),
    killed:sum(r=>r.killed),saved:sum(r=>r.saved),net:sum(r=>r.net),positive:n(r=>r.positive),
    neutral:n(r=>!r.net),negative:n(r=>r.net<0),opposingWing:n(r=>r.opposingWing)};
  for(const k of ['win','loss','draw','activation','continue'])
    result[k]=[n(r=>r.A[k]&&!r.B[k]),n(r=>!r.A[k]&&r.B[k])];
  result.control=n(r=>r.A.control!==r.B.control);
  result.holding=n(r=>r.A.holder!==r.B.holder||r.A.count!==r.B.count);
  return result;
}
if(require.main===module) {
  const files=require('node:fs').readdirSync(__dirname+'/../../006-b2/data');
  const keys=files.filter(k=>/^(pilot-|ab-)/.test(k)&&k.endsWith('.json.gz')).map(k=>k.slice(0,-8))
    .concat(require('../../006-b2/data/stats.json').map(x=>x.name));
  const all=keys.map(audit),rows=all.flatMap(x=>x.records);
  const main=rows.filter(x=>x.key==='first');
  assert.equal(all.reduce((s,x)=>s+x.games,0),1376);
  assert.equal(all.reduce((s,x)=>s+x.replay,0),69644);
  for(const id of ['robust','III'])console.log(id,summarize(main.filter(x=>x.id===id)));
  console.log('all',summarize(rows));
  save('archive',rows);
}
module.exports={effect,summarize,audit};
