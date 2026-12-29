'use strict';
const assert=require('node:assert/strict');
const {prepare,resolve,profiles}=require('./final-p5.cjs');
const {position,evaluate}=require('./model.cjs');
const {experiment}=require('./abort.cjs');
const {extensions}=require('./unique-p5.cjs');
const {phase}=require('./phases.cjs');
const {finite,indexed}=require('./compare-p4.cjs');
const {distribution}=require('./measure.cjs');
const {fixtures}=require('./fixtures-p5.cjs');
const inc=(o,k)=>o[k]=(o[k]||0)+1;
function code(r) {
  return r.status==='open'?'open':JSON.stringify([r.moves,r.excluded,r.dead,r.positions,r.wings,r.aborted]);
}
function counters() {
  return {resolved:0,open:0,holds:{},changedP4:0,previousOpenResolved:0,changesP3:0,
    abortPhases:0,abortOrders:0,allExcluded:0,cores:{},riskPhases:0,riskOrders:0,
    domainRisk:0,commonMovesLost:0,sharedOff:0,sharedSurvived:0,sharedWouldMove:0,restoredPhases:0,protectedCores:0,priority:0,rounds:{},times:[],examples:{}};
}
function add(c,r,ms,ships) {
  c.times.push(ms);
  inc(c,r.status);
  const cuts=r.history.flat().filter(d=>d.cancel);
  inc(c.rounds,r.history.filter(batch=>batch.some(d=>d.cancel)).length);
  if(r.cancel.length) c.abortPhases++;
  c.abortOrders+=r.cancel.length;
  for(const d of cuts) {
    for(const core of d.cores) inc(c.cores,core.length);
    if(d.protectedIDs.length) c.protectedCores++;
  }
  if(r.status==='open') {
    for(const reason of new Set(r.holds)) inc(c.holds,reason);
    return;
  }
  const before=c.sharedWouldMove;
  c.allExcluded+=r.excluded.length;
  c.commonMovesLost+=r.lostCommonMoves.length;
  for(const d of cuts) {
    c.sharedOff+=d.sharedOff.length;
    for(const id of d.sharedOff) {
      const restored=new Set(r.excluded);
      restored.delete(id);
      if(evaluate(ships,restored,new Set(r.moves)).elected.has(id)) c.sharedWouldMove++;
    }
    c.sharedSurvived+=d.sharedOff.filter(id=>!r.dead.includes(id)).length;
  }
  if(c.sharedWouldMove>before) c.restoredPhases++;
  c.priority+=r.history.at(-1)?.filter(d=>d.chosen==='maneuver').length||0;
  if(r.lostGuarantees.length) c.riskPhases++;
  c.riskOrders+=r.lostGuarantees.length;
  c.domainRisk+=new Set(cuts.flatMap(d=>d.affected).filter(id=>r.excluded.includes(id))).size;
}
function finish(stats) {
  stats.ms=distribution(stats.times);
  delete stats.times;
}
function compare(entries,keys=Object.keys(profiles),checkPins=false) {
  const prior={P3:0,P4:0,openGroups:0,uniqueRaw:0,offWitness:0,support:0,
    uniqueWithPins:0,unpinnedChanged:0,uniquePhases:0,scope:{},maxNodes:0,maxRows:0};
  const stats=Object.fromEntries(keys.map(k=>[k,counters()]));
  const start=performance.now();
  for(const [i,rows] of entries) {
    const s=position(rows),t=performance.now(),p=prepare(s),shared=performance.now()-t;
    const old=experiment(s,'B',p.prior);
    if(p.prior.status==='resolved') prior.P3++;
    if(old.status==='resolved') prior.P4++;
    if(p.groups.some(g=>g.u.proof.raw===1)) prior.uniquePhases++;
    for(const {p:part,u,proposal} of p.groups) {
      prior.openGroups++;
      if(u.proof.raw===1) prior.uniqueRaw++;
      if(u.proof.noAnchor && u.proof.raw>u.proof.lawful) prior.offWitness++;
      const g=s.filter(t=>part.group.includes(t.id));
      if(g.some(t=>t.kind==='support')) prior.support++;
      if(u.proof.raw===1&&u.proof.locked.length) {
        prior.uniqueWithPins++;
        if(checkPins) {
          const alt=extensions(g);
          if(alt.answers.length!==1||JSON.stringify(alt.answers[0])!==JSON.stringify(u.answer)) prior.unpinnedChanged++;
        }
      }
      if(proposal) inc(prior.scope,proposal.scope);
      prior.maxNodes=Math.max(prior.maxNodes,u.proof.nodes);
      prior.maxRows=Math.max(prior.maxRows,u.proof.rows);
    }
    for(const k of keys) {
      const t0=performance.now();
      const r=resolve(s,k,p),ms=shared+performance.now()-t0;
      const st=stats[k];
      add(st,r,ms,s);
      if(r.status==='open') st.examples.open??=i;
      if(r.lostGuarantees?.length) st.examples.lost??=i;
      if(old.status==='open'&&r.status==='resolved') st.previousOpenResolved++;
      if(p.prior.status==='resolved'&&code(p.prior)!==code(r)) st.changesP3++;
      if(old.status==='resolved'&&code(old)!==code(r)) {
        st.changedP4++;
        st.examples.diff??=i;
      }
    }
  }
  for(const st of Object.values(stats)) finish(st);
  if(!checkPins) delete prior.unpinnedChanged;
  return {prior,stats,seconds:(performance.now()-start)/1000};
}
function sample(key) {
  const rows=/^\d+$/.test(key)?phase(Number(key)):fixtures[key];
  assert(Array.isArray(rows),'Unknown P5 scenario');
  const ships=position(rows),p=prepare(ships);
  const results=Object.fromEntries(Object.keys(profiles).map(k=>{
    const {status,excluded,cancel,dead,positions,contributions,events,lostGuarantees,holds,dominium}=resolve(ships,k,p);
    return [k,{status,excluded,cancel,dead,positions,contributions,events,lostGuarantees,holds,dominium}];
  }));
  return {rows,groups:p.groups,results};
}
module.exports={compare,code,counters,add,finish,sample};
if(require.main===module) {
  const arg=process.argv[2]||'fragile';
  const data=arg==='--finite'?compare(finite()):arg==='--open'?compare(indexed(require(process.argv[3])),undefined,true):
    arg==='--full'?compare(indexed(Array.from({length:100000},(_,i)=>i))):sample(arg);
  console.log(JSON.stringify(data,null,2));
}
