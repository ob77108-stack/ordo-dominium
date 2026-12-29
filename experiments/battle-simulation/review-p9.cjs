'use strict';
// Research only. No commit to game state. A0 and C0 are counterfactuals.
const assert=require('node:assert/strict');
const {position,sorted,evaluate}=require('./model.cjs');
const {tools:{components,context,propagate,summary,S}}=require('./global.cjs');
const {extensions}=require('./unique-p5.cjs');
const {resolve,replay}=require('./validation-p6.cjs');
const {initial,surviving,assess}=require('./dominium-p7.cjs');
const {key}=require('./repetition-p8.cjs');
const {controls}=require('./controls-p9.cjs');
const signature=a=>JSON.stringify([a.moves,a.excluded,a.dead,a.positions,a.wings]);
const unique=xs=>[...new Set(xs)];
const orders=s=>sorted(s.filter(t=>t.kind).map(t=>t.id));
const common=(a,field)=>a.length?a[0][field].filter(id=>a.every(b=>b[field].includes(id))):[];

function facts(s,a) {
  if(!a.length) return null; // No vacuous guarantees
  const boards=unique(a.map(b=>JSON.stringify(b.positions)));
  return {contribute:orders(s).filter(id=>a.every(b=>!b.excluded.includes(id))),
    excluded:common(a,'excluded'),moves:common(a,'moves'),dead:common(a,'dead'),
    survive:sorted(s.filter(t=>t.at&&a.every(b=>!b.dead.includes(t.id))).map(t=>t.id)),
    boards:boards.length};
}
function violations(s,a,f,branches) {
  if(!f) return {noWitness:true};
  return {lost:f.contribute.filter(id=>a.excluded.includes(id)),
    restored:f.excluded.filter(id=>!a.excluded.includes(id)),
    displaced:f.moves.filter(id=>!a.moves.includes(id)),
    saved:f.dead.filter(id=>!a.dead.includes(id)),
    killed:f.survive.filter(id=>a.dead.includes(id)),
    unsupported:!branches.some(b=>signature(b)===signature(a)),
    newBoard:!branches.some(b=>JSON.stringify(b.positions)===JSON.stringify(a.positions))};
}
function checked(s,X,moves) {
  const r=evaluate(s,X,moves);
  assert.deepEqual(r.elected,moves);
  assert(!r.twice.length&&[...r.interrupted].every(id=>X.has(id)));
  assert.equal(new Set(r.survivors.map(t=>t[3])).size,r.survivors.length);
  return summary({X,moves,r});
}
// B has no cancellation operation. Do not feed even mirror pivots or
// dominant-inversion pins back into the tables. Keep MP separately in A.
function local(s) {
  const ctx=context(s),d=propagate(ctx,ctx.domains,new Map());
  const raw=extensions(s).answers.sort((a,b)=>signature(a).localeCompare(signature(b)));
  const ring=ctx.cycle;
  let set=raw,reason='tables',uncertain=false;
  if(ring.length&&ring.length===s.length&&ring.every(t=>t.kind==='attack')) {
    // Uncontested reciprocal transit, no third unit at any destination.
    set=raw.filter(a=>a.moves.length===ring.length);
    reason='free-transit';
  }
  if(ring[0]?.kind==='support'&&ring.every(t=>d?.get(t)!==S)) {
    const off=raw.filter(a=>ring.every(t=>a.excluded.includes(t.id)));
    if(off.length) {set=off;reason='no-anchor';}
  }
  if(s.some(t=>t.kind==='support'&&d?.get(t)!==S&&set.some(a=>!a.excluded.includes(t.id))))
    uncertain=true;
  const decided=set.length===1&&!uncertain;
  return {raw:raw.length,reason,uncertain,set,decided};
}
function component(s) {
  const b=local(s),branches=b.set,guarantees=facts(s,branches);
  const a=resolve(s),check=a.checks[0];
  const cut=a.cancel,base=a.status==='resolved'?a:cut.length?replay(s,cut).answer:null;
  const a0=base?checked(s,new Set(base.excluded),new Set(base.moves)):null;
  const proof=b.decided?branches[0]:null;
  // A+ requires an independent certificate for the *whole trace*, not
  // merely a surviving set, nor membership of a branch picked by a cut.
  const plus=a.status==='resolved'&&proof&&signature(a0)===signature(proof)?a0:null;
  // Literal snapshot rollback of this component. Already launched wings
  // are not retractable. This is measured, never licensed by the probe.
  const c0=proof||checked(s,new Set(s.filter(t=>t.at&&t.kind).map(t=>t.id)),new Set());
  const stationary=branches.filter(t=>!t.moves.length);
  // If a no-entry trace is forced, its original casualties and contributions
  // still apply. Otherwise retain only a proved move or leave the phase open.
  const forcedStay=!b.uncertain&&stationary.length===1&&branches.length===1;
  const cResult=forcedStay?stationary[0]:proof?.moves.length?proof:null;
  return {ids:sorted(s.map(t=>t.id)),raw:b.raw,reason:b.reason,uncertain:b.uncertain,branches,guarantees,
    A:{cut,rule:check?.rule||a.parts?.[0].rule,hold:a.holds,probe:a0,
      conflicts:a0&&violations(s,a0,guarantees,branches),accepted:plus},
    B:proof,C:{probe:c0,stationary:stationary.length,forcedStay,conflicts:violations(s,c0,guarantees,branches),
      // A stationary branch is not privileged by the fact that it is stationary.
      accepted:cResult}};
}
function assemble(s,parts) {
  if(parts.some(a=>!a)) return null;
  const b=checked(s,new Set(parts.flatMap(a=>a.excluded)),new Set(parts.flatMap(a=>a.moves)));
  for(const field of ['excluded','moves','positions','dead','wings'])
    assert.deepEqual(b[field],parts.flatMap(a=>a[field]).sort());
  return b;
}
function boundary(s,answer,prior,include=true,history=new Map(),air='B',spent=[]) {
  if(!answer) return {stage:'OPEN',registered:false};
  const board=surviving(s,answer.positions);
  const b=assess(board,prior,include);
  if(b.stage==='END') return {...b,registered:false};
  const k=key({...b,board,air,include,airborne:[],spent:unique([...spent,...s.filter(t=>!t.at).map(t=>t.side)])});
  const occurrence=(history.get(k)||0)+1;
  history.set(k,occurrence);
  if(occurrence===3) return {...b,stage:'END',score:{...b.score,winner:'draw',reason:'threefold'},registered:true,occurrence};
  return {...b,registered:true,occurrence};
}
function study(rows,prior=initial) {
  const s=position(rows),groups=components(s).map(component);
  const whole=fn=>assemble(s,groups.map(fn));
  const probes={A0:whole(g=>g.A.probe),C0:whole(g=>g.C.probe)};
  const outcomes={A:whole(g=>g.A.accepted),B:whole(g=>g.B),C:whole(g=>g.C.accepted)};
  const stages=answer=>[true,false].map(flag=>boundary(s,answer,prior,flag));
  const alternatives=groups.reduce((lists,g)=>lists.flatMap(l=>g.branches.map(b=>[...l,b])),[[]])
    .map(parts=>assemble(s,parts));
  return {groups,probes,outcomes,alternatives,
    boundaries:Object.fromEntries(Object.entries({...probes,...outcomes}).map(([k,a])=>[k,stages(a)])),
    ordinary:alternatives.map(stages)};
}
module.exports={study,component,local,assemble,signature,boundary};
if(require.main===module) console.log(JSON.stringify(controls.map(c=>({...c,...study(c.rows,c.prior)})),null,2));
