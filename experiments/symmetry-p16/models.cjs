'use strict';
// Research only. A uses direct assignments and clash, B uses P13 factor joins.
const assert=require('node:assert/strict');
const {position,exact,evaluate,other,sorted}=require('../battle-simulation/model.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {intersection}=require('../battle-simulation/finality-p10.cjs');
const {inspect,state}=require('../resolution-p14/study.cjs');
const {allowed,flags}=require('../carrier-p15/gate.cjs');
const {components}=require('../battle-simulation/global.cjs').tools;
const json=JSON.stringify;
const unique=a=>[...new Set(a)];
const key=a=>json([a.excluded,a.moves,a.dead,a.positions,a.wings,a.veto]);
function direct(s) {
  // For a whole board this can contain several isolated permutations.
  const exchanges=components(s).filter(c=>c.every(u=>u.kind==='attack'&&
    c.some(t=>t.to===u.at))).flat();
  const weak=[];
  for(const {X,M,r} of exact(s)) {
    if(exchanges.some(t=>!M.has(t.id))) continue;
    assert(!r.twice.length);
    const veto=[];
    for(const id of X) {
      const trial=new Set(X);trial.delete(id);
      if(evaluate(s,trial,M).elected.has(id)) veto.push(id);
    }
    weak.push({excluded:sorted(X),moves:sorted(M),dead:sorted(r.losses),
      positions:r.survivors.map(([i,,,c])=>[i,c]).sort(),wings:sorted(r.wings),veto:sorted(veto)});
  }
  return weak;
}
function maximal(list) {
  return list.filter(a=>!list.some(b=>b.excluded.length<a.excluded.length&&
    b.excluded.every(id=>a.excluded.includes(id))));
}
function product(lists) {
  let result=[[]];
  for(const list of lists) result=result.flatMap(t=>list.map(x=>t.concat(x)));
  return result.map(parts=>Object.fromEntries(['excluded','moves','dead','positions','wings','veto']
    .map(k=>[k,parts.flatMap(t=>t[k]).sort()])));
}
function grade(n,m) {return !n?'EMPTY':n===1?'UNIQUE':m===1?'SAME':'SPLIT';}
function reflect(at,bits) {
  if(!at)return at;
  return (bits&1?String.fromCharCode(139-at.charCodeAt(0)):at[0])+
    (bits&2?11-Number(at.slice(1)):at.slice(1));
}
// Stabilizer of the combat input under rectangle symmetries and colour swap.
// Archive: no preexisting repetition keys, unspent wings. No ID or UI order.
function stabilizer(s,prior) {
  const maps=[];
  const rank=t=>s.filter(u=>u.side===t.side&&u.to===t.to&&u.type===t.type&&u.seq<t.seq).length;
  for(let bits=1;bits<8;bits++) {
    if(bits&4&&prior.holder)continue;
    const ids=new Map();
    for(const t of s) {
      const side=bits&4?other(t.side):t.side;
      const u=s.find(a=>a.side===side&&a.type===t.type&&a.kind===t.kind&&
        a.at===reflect(t.at,bits)&&a.to===reflect(t.to,bits)&&rank(a)===rank(t));
      if(!u)break;
      ids.set(t.id,u.id);
    }
    if(ids.size===s.length)maps.push({bits,ids});
  }
  return maps;
}
function fixed(a,maps) {
  const b=new Map(a.positions);
  return maps.every(({bits,ids})=>a.positions.every(([id,c])=>b.get(ids.get(id))===reflect(c,bits)));
}
function facts(s,list) {
  if(!list.length)return null;
  const f=intersection(s,list);
  f.unsettled=s.filter(t=>t.at&&!f.dead.includes(t.id)&&!f.identical.some(([i])=>t.id===i)).map(t=>t.id).sort();
  f.wings=list[0].wings.filter(c=>list.every(a=>a.wings.includes(c)));
  return f;
}
function research(rows,opts={}) {
  const {prior=initial,diagnostic=false,whole=false}=opts;
  if(!diagnostic&&!allowed(rows,'A',opts.spent))return {kind:'INVALID'};
  const s=position(rows,opts.spent),p=inspect(rows,opts);
  assert(p.groups&&(p.L2||diagnostic));
  const groups=p.groups.map(g=>{
    const units=s.filter(t=>g.ids.includes(t.id)),weak=direct(units);
    assert.deepEqual(weak.map(key).sort(),g.weak.map(key).sort());
    const strict=weak.filter(a=>!a.veto.length);
    assert.deepEqual(strict.map(key).sort(),g.branches.strict.map(i=>key(g.weak[i])).sort());
    const combined=g.branches.combined.map(i=>g.weak[i]);
    const terminal={EMPTY:'CONTRADICTION',SPLIT:'ALTERNATIVES',SAME:'POSITION',UNIQUE:'POSITION'}[g.kinds.strict];
    const mirrors=(g.mirror||[]).map(pairs=>new Map(pairs));
    function stable(list) {
      return list.map((a,j)=>[a,j]).filter(([a])=>mirrors.every(ids=>{
        const board=new Map(a.positions);
        return units.filter(t=>t.at&&board.has(t.id)).every(t=>{
          const twin=units.find(u=>u.id===ids.get(t.id));
          return board.get(twin.id)===(a.moves.includes(t.id)?twin.to:twin.at);
        });
      })).map(([,j])=>j);
    }
    return {ids:g.ids,graph:g.graph,weak,strict,combined,terminal,common:facts(units,strict),
      localFixed:{strict:stable(strict),combined:stable(combined)},
      conditional:strict.length?null:facts(units,weak),mirror:g.mirror};
  });
  const strict=product(groups.map(g=>g.strict)),combined=product(groups.map(g=>g.combined));
  if(whole)assert.deepEqual(direct(s).filter(a=>!a.veto.length).map(key).sort(),strict.map(key).sort());
  const best=maximal(strict);
  assert.deepEqual(product(groups.map(g=>maximal(g.strict))).map(key).sort(),best.map(key).sort());
  const pool=[],maps=opts.history||opts.spent?null:stabilizer(s,prior);
  function summarize(list) {
    const histories=list.map(a=>{
      const t=state(s,a.positions,opts);
      let i=pool.findIndex(u=>json(t)===json(u));
      if(i<0){i=pool.length;pool.push(t);}
      return {...a,state:i};
    });
    const states=unique(histories.map(t=>t.state));
    const common=facts(s,list);
    if(common) {
      assert.equal(!common.unsettled.length,states.length===1);
      const fields=Object.keys(pool[states[0]]);
      common.varyingFields=fields.filter(k=>unique(states.map(i=>json(pool[i][k]))).length>1);
    }
    return {kind:grade(list.length,states.length),histories,states,common,
      fixed:maps?unique(histories.filter(a=>fixed(a,maps)).map(a=>a.state)):null};
  }
  const A=summarize(strict),C=summarize(best),legacy=summarize(combined);
  for(const [k,v] of [['strict',A],['combined',legacy]]) {
    assert.equal(v.kind,p.outcomes[k].kind);
    assert.deepEqual(v.states.map(i=>json(pool[i])).sort(),p.outcomes[k].states.map(i=>json(p.states[i])).sort());
  }
  const D=A.common;
  const E=groups.map(g=>g.terminal);
  const closed=A.states.length===1;
  assert.equal(closed,E.every(t=>t==='POSITION'));
  return {kind:A.kind,L2:p.L2,rows,prior,mask:flags(rows),symmetries:maps?.map(m=>m.bits),
    groups,pool,A,B:{kind:p.kind,closed},C,D,E,legacy};
}
// Hypothetical registration. An open certificate can never mutate a ledger.
function receipt(p,model) {
  assert('ABCDE'.split('').includes(model));
  if(!p.L2)return null;
  const q=model==='C'?p.C:p.A;
  if(model==='D'&&(!p.D||p.D.unsettled.length))return null;
  if(model==='E'&&p.E.some(t=>t!=='POSITION'))return null;
  if(model==='B'&&!p.B.closed)return null;
  return q.states.length===1?p.pool[q.states[0]]:null;
}
module.exports={research,direct,product,maximal,reflect,receipt,key,facts};
