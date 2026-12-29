'use strict';
const assert=require('node:assert/strict');
const {causal}=require('./causal.cjs');
const {experiment}=require('./abort.cjs');
const {position}=require('./model.cjs');
const {phase}=require('./phases.cjs');
const {distribution}=require('./measure.cjs');
const {strip,pairs}=require('./trials.cjs');
const {controls,cases,...generators}=require('./families.cjs');
const bump=(obj,key,n=1)=>obj[key]=(obj[key]||0)+n;
function counters() {
  return {resolved:0,open:0,unchanged:0,changed:0,aborted:0,applied:0,cancelled:0,totalOff:0,extra:0,
    fixed:0,assured:0,locked:0,depart:0,displaced:0,indirect:0,appliedOrders:0,appliedClass:{},byClass:{},reasons:{},cores:{},rounds:{},minima:{},nonemptyIntersections:0,
    multi:0,probes:0,policiesDiffer:0,examples:{},times:[]};
}
function signature(r) {
  return JSON.stringify([r.status,r.cancel,r.excluded,r.dead,r.positions,r.wings]);
}
function account(stats,s,base,q,index,ms) {
  stats.times.push(ms);
  bump(stats,q.status);
  if(base.status==='resolved') {
    if(signature({...base,cancel:[]})===signature(q)) stats.unchanged++;
    else {stats.changed++;(stats.examples.changed??=[]).push(index);}
    return;
  }
  if(q.cancel.length) stats.aborted++;
  if(q.status==='resolved') {
    stats.applied++;
    stats.totalOff+=q.excluded.length;
    stats.appliedOrders+=q.cancel.length;
    for(const id of q.cancel) bump(stats.appliedClass,s.find(t=>t.id===id).type);
  }
  stats.cancelled+=q.cancel.length;
  stats.locked+=q.locked.length;
  for(const id of q.cancel) bump(stats.byClass,s.find(t=>t.id===id).type);
  for(const reason of new Set(q.reasons)) bump(stats.reasons,reason);
  const rounds=q.history.filter(group=>group.some(d=>d.cancel.length)).length;
  bump(stats.rounds,rounds);
  if(rounds>1) stats.examples.cascade??=index;
  if(q.status==='open'&&q.cancel.length) stats.examples.pending??=index;
  for(const batch of q.history) for(const d of batch) {
    if(d.cores.length>1) {stats.multi++;stats.examples.multi??=index;}
    if(!d.cancel.length) continue;
    stats.extra+=d.extra.length;
    stats.fixed+=d.fixedHit.length;
    stats.depart+=d.depart.filter(id=>d.cancel.includes(id)).length;
    if(q.status==='resolved') {
      const changed=d.depart.filter(id=>!q.cancel.includes(id)&&!q.moves.includes(id));
      const lost=d.assured.filter(id=>!q.cancel.includes(id)&&q.excluded.includes(id));
      if(changed.length) stats.examples.displaced??=index;
      if(lost.length) stats.examples.indirect??=index;
      stats.displaced+=changed.length;
      stats.indirect+=lost.length;
    }
    stats.assured+=d.assuredHit.length;
    for(const c of d.cores) bump(stats.cores,c.length);
    for(const c of d.cuts||[]) {
      stats.probes+=c.probes;
      bump(stats.minima,c.minima.length);
      if(c.intersection.length) {stats.nonemptyIntersections++;stats.examples.intersection??=index;}
      if(c.minima.length>1 && c.intersection.length) stats.examples.partial??=index;
    }
  }
}
function compare(entries,policies='ABC') {
  const stats=Object.fromEntries([...policies].map(q=>[q,counters()]));
  const p3={resolved:0,open:0,components:0};
  for(const [index,rows] of entries) {
    const s=position(rows),t=performance.now(),base=causal(s),common=performance.now()-t;
    bump(p3,base.status);
    if(base.status==='open') p3.components+=base.parts.filter(p=>p.reason).length;
    let b;
    for(const policy of policies) {
      const start=performance.now();
      const r=experiment(s,policy,base);
      const ms=common+performance.now()-start;
      account(stats[policy],s,base,r,index,ms);
      if(policy==='B') b=r;
      if(policy==='C'&&b&&signature(b)!==signature(r)) {
        stats.C.policiesDiffer++;
        stats.C.examples.diff??=index;
      }
    }
  }
  for(const st of Object.values(stats)) {
    st.ms=distribution(st.times);
    delete st.times;
    assert.equal(st.changed,0);
  }
  return {p3,...stats};
}
function* finite() {
  for(const [key,g] of Object.entries({strip,pairs,...generators})) {
    let i=0;
    for (const rows of g()) yield [key+'-'+(i++),rows];
  }
}
function* indexed(indices) {for(const i of indices) yield [i,phase(i)];}
if(require.main===module) {
  const mode=process.argv[2]||'finite';
  const entries=mode==='finite'?finite():mode==='controls'?Object.entries(controls):
    indexed(mode==='full'?Array.from({length:100000},(_,i)=>i):require(process.argv[2]));
  const r=compare(entries,process.argv[3]||'ABC');
  console.log(JSON.stringify(r,null,2));
}
module.exports={compare,finite,indexed};
