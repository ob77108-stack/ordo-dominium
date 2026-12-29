'use strict';
// Research only. A single simultaneous intervention is a hypothesis.
// No derived D, positions, graph or casualties are carried into its replay.
const assert=require('node:assert/strict');
const {prepare}=require('./final-p5.cjs');
const {strip}=require('./abort.cjs');
const {evaluate,sorted}=require('./model.cjs');
const {tools:{finalize,summary}}=require('./global.cjs');
const empty={active:false,holder:null,count:0};
const intersection=(branches,key)=>branches.length?
  branches[0][key].filter(id=>branches.every(a=>a[key].includes(id))):[];

function priority(group,ring,branches) {
  if(!ring.length||branches.length<2) return {why:'no-choice'};
  const hulls=group.filter(t=>t.at),wings=group.filter(t=>t.kind==='wing');
  if(hulls.some(t=>!ring.includes(t.id))) return {why:'external-hull'};
  if(!wings.length||hulls.length!==ring.length||hulls.some(t=>t.kind!=='attack'))
    return {why:'not-wing-cycle'};
  const owner=new Map(hulls.map(t=>[t.at,t]));
  let t=hulls[0];
  const seen=new Set();
  while(t&&!seen.has(t)) {seen.add(t);t=owner.get(t.to);}
  if(seen.size!==ring.length||t!==hulls[0]||wings.some(w=>!owner.has(w.to)))
    return {why:'incomplete-cycle'};
  // Derive the entire simultaneous outcome, with all launched wings present.
  const m=new Set(ring),r=evaluate(group,new Set(),m);
  if(r.twice.length||ring.some(id=>!r.elected.has(id)||r.losses.has(id))||
    new Set(r.survivors.map(s=>s[3])).size!==hulls.length) return {why:'entry-or-loss'};
  const matches=branches.filter(a=>ring.every(id=>a.moves.includes(id)));
  if(matches.length!==1) return {why:'not-unique'};
  const answer=summary({X:new Set(),moves:m,r});
  assert.deepEqual(matches[0],answer);
  return {why:'wing-cycle',answer};
}

function decision(ships,{p,u,graph}) {
  const d={group:p.group,ring:p.circuit,raw:u.proof.raw,lawful:u.proof.lawful};
  if(u.hold) return {...d,hold:u.hold};
  if(u.answer) return {...d,rule:u.proof.noAnchor?'grounded':'unique',answer:u.answer};
  const group=ships.filter(t=>p.group.includes(t.id));
  const alternatives=u.alternatives;
  const mp=priority(group,p.circuit,alternatives);
  if(mp.answer) return {...d,rule:mp.why,answer:mp.answer};
  if(graph.hold) return {...d,hold:graph.hold};
  const core=sorted(new Set(graph.cores.flat()));
  const required=new Set(graph.assured);
  if(alternatives.length) for(const id of graph.live)
    if(alternatives.every(a=>!a.excluded.includes(id))) required.add(id);
  const cut=core.filter(id=>!required.has(id));
  assert(cut.every(id=>!graph.fixed.includes(id)));
  const priorD=sorted(new Set([...graph.locked,...intersection(alternatives,'excluded')]));
  const moves=sorted(new Set([...graph.depart,...intersection(alternatives,'moves')]));
  return {...d,rule:'probe',veto:mp.why,cores:graph.cores,required:sorted(required),
    moves,priorD,cut,...(!cut.length?{hold:'protected-core'}:{})};
}

// This function never requests another CA or a new maneuver exception.
// A fresh P3 plus the P5 uniqueness proof must suffice after intervention.
function replay(group,cut) {
  assert(cut.every(id=>group.some(t=>t.id===id&&t.at&&t.kind)));
  const active=strip(group,new Set(cut));
  const fresh=prepare(active);
  const rules=fresh.prior.parts.map(p=>p.reason||p.rule);
  if(fresh.groups.some(g=>!g.u.answer)) return {hold:'new-ambiguity',rules};
  const chosen=new Map(fresh.groups.map(g=>[g.p,g.u.answer]));
  const parts=fresh.prior.parts.map(p=>chosen.has(p)?{group:p.group,rule:'unique',...chosen.get(p)}:p);
  const result=finalize(active,empty,parts);
  const excluded=sorted([...cut,...result.excluded]),X=new Set(excluded),moves=new Set(result.moves);
  const r=evaluate(group,X,moves);
  assert.deepEqual(r.elected,moves);
  assert.deepEqual(sorted(r.losses),result.dead);
  assert(!r.twice.length&&[...r.interrupted].every(id=>X.has(id)));
  const answer=summary({X,moves,r});
  const aborted=result.aborted;
  return {rules,answer,aborted};
}

function resolve(ships,prepared=prepare(ships),previous=empty) {
  const {prior,groups}=prepared;
  if(prior.status==='resolved') {
    const base=previous===empty?prior:finalize(ships,previous,prior.parts);
    return {...base,contributions:prior.contributions,cancel:[],checks:[]};
  }
  const checks=groups.map(g=>decision(ships,g));
  const cancel=sorted(checks.flatMap(d=>d.cut||[]));
  for(const d of checks) {
    if(!d.cut?.length) continue;
    const group=ships.filter(t=>d.group.includes(t.id));
    const trial=replay(group,d.cut);
    d.rules=trial.rules;
    if(trial.hold) {d.hold=trial.hold;continue;}
    const a=trial.answer;
    // The test covers every external participant, not only the SCC.
    d.backM=d.priorD.filter(id=>a.moves.includes(id));
    d.backS=d.priorD.filter(id=>!a.excluded.includes(id)&&!a.moves.includes(id));
    d.lost=d.required.filter(id=>a.excluded.includes(id));
    d.displaced=d.moves.filter(id=>!a.moves.includes(id));
    if(d.lost.length) d.hold='lost-contribution';
    else if(d.displaced.length) d.hold='changed-entry';
    if(!d.hold) {d.answer=a;d.aborted=trial.aborted;}
  }
  const holds=sorted(new Set(checks.filter(d=>d.hold).map(d=>d.hold)));
  if(holds.length) return {status:'open',holds,checks,cancel};
  const chosen=new Map(groups.map((g,i)=>[g.p,checks[i]]));
  const parts=prior.parts.map(p=>{
    if(!p.reason) return p;
    const d=chosen.get(p);
    return {group:p.group,rule:d.aborted?.length?'aborted':d.rule,pivots:d.aborted,...d.answer};
  });
  const result=finalize(ships,previous,parts);
  const contributions=ships.filter(t=>t.kind&&!result.excluded.includes(t.id)).map(t=>[t.id,t.kind,t.to]);
  const events=[];
  for(const id of cancel) {
    const t=ships.find(t=>t.id===id);
    const emit=(kind,cell)=>events.push({id,kind,cell});
    emit('start',t.at);emit('approach',t.to);emit('causal-abort',t.to);
    if(!result.dead.includes(id)) emit('return',t.at);
    if(ships.some(u=>u.to===t.at&&u.side!==t.side&&!result.excluded.includes(u.id))) emit('home-combat',t.at);
  }
  const retained=result.events.filter(e=>e.kind!=='interrupted'||!cancel.includes(e.id));
  for(const p of parts) {
    for(const k of ['excluded','moves','dead']) assert.deepEqual(result[k].filter(id=>p.group.includes(id)),p[k]);
    assert.deepEqual(result.positions.filter(([id])=>p.group.includes(id)),p.positions);
  }
  return {...result,events:events.concat(retained),cancel,checks,contributions};
}
module.exports={resolve,priority,replay};
