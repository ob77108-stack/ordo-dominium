'use strict';
// P14 is a read-only comparison. Never register a result in the application.
const assert=require('node:assert/strict');
const {isDeepStrictEqual}=require('node:util');
const {analyze,grade,project,fight,overall}=require('../resolution-p13/solver.cjs');
const {intersection}=require('../battle-simulation/finality-p10.cjs');
const {position,sorted}=require('../battle-simulation/model.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const policies=['strict','vacancy','robust','active','combined','fixed'];
const determined=k=>k==='UNIQUE'||k==='SAME';
const xy=c=>[c.charCodeAt(0)-65,Number(c.slice(1))-1];
const byPolicy=f=>Object.fromEntries(policies.map(k=>[k,f(k)]));
const unique=a=>[...new Set(a)];
// Local colour-swapping involutions. Only equal-class orders that can
// actually meet on the same side of one battle have a meaningful rank.
function mirror(s) {
  const r=s.filter(t=>t.side==='red'),b=s.filter(t=>t.side==='blue');
  // A connected component of a functional graph has at most one stationary
  // sink. A single resident at such a sink cannot map to the opposite side.
  if(!r.length||r.length!==b.length||s.some(t=>!t.kind)) return null;
  const anchor=r.find(t=>t.at)||r[0],origin=anchor.at||anchor.to;
  const [x,y]=xy(origin),maps=new Map();
  const rank=t=>s.filter(u=>u.side===t.side&&u.to===t.to&&u.type===t.type&&u.seq<t.seq).length;
  const from=new Map(s.filter(t=>t.at).map(t=>[t.at,t]));
  for(const candidate of b.filter(t=>t.type===anchor.type)) {
    const [u,v]=xy(candidate.at||candidate.to);
    for(const swap of [false,true]) for(const i of [1,-1]) for(const j of [1,-1]) {
      if(swap&&s.some(t=>t.type==='corvette')) continue;
      const cells=new Map(),ids=new Map();
      function mapped(c) {
        const [a,b]=xy(c);
        const l=u+i*(swap?b-y:a-x),h=v+j*(swap?a-x:b-y);
        if(l<0||l>9||h<0||h>9) return null;
        const target=String.fromCharCode(65+l)+(h+1);
        cells.set(c,target);return target;
      }
      const ok=s.every(t=>{
        const w=t.at?from.get(mapped(t.at)):s.find(q=>!q.at&&q.side!==t.side);
        if(!w||w.type!==t.type||w.side===t.side||w.kind!==t.kind||w.to!==mapped(t.to)||rank(w)!==rank(t)) return false;
        ids.set(t.id,w.id);return true;
      });
      if(!ok||!s.every(t=>ids.get(ids.get(t.id))===t.id)||![...cells].every(([a,b])=>cells.get(b)===a)) continue;
      maps.set(JSON.stringify([...ids].sort()),{ids,cells});
    }
  }
  return maps.size?[...maps.values()]:null;
}
function invariant(a,maps) {
  const sites=new Map(a.positions);
  return maps.every(m=>a.positions.every(([id,c])=>sites.get(m.ids.get(id))===m.cells.get(c)));
}
function compatible(a,f) {
  return f.active.every(i=>!a.excluded.includes(i))&&f.off.every(i=>a.excluded.includes(i))&&
    f.dead.every(i=>a.dead.includes(i))&&f.live.every(i=>!a.dead.includes(i))&&
    f.moves.every(i=>a.moves.includes(i))&&f.identical.every(([id,c])=>a.positions.some(([i,x])=>i===id&&x===c));
}
// Counterfactual tests change only the participants in one target battle.
// A witness for non-necessity is never itself used as a final assignment.
function objections(s,a) {
  return a.veto.map(id=>{
    const t=s.find(u=>u.id===id),owner=s.find(u=>u.at===t.to),away=s.filter(u=>u.kind&&u.to===t.to&&u!==t);
    const unit={...t,role:'attack'},units=[unit],optional=[];
    for(const u of away) (a.excluded.includes(u.id)?optional:units).push({...u,role:u.kind});
    const gone=owner&&a.moves.includes(owner.id);
    if(owner&&!gone) units.push({...owner,role:'home'});
    const wins=()=>fight(units,'B').entrant===unit;
    assert(wins());
    let needsVacancy=false;
    if(gone) {
      const home={...owner,role:'home'};
      units.push(home);needsVacancy=!wins();units.pop();optional.push(home);
    }
    function necessary(j) {
      if(j===optional.length) return wins();
      if(!necessary(j+1)) return false;
      units.push(optional[j]);const result=necessary(j+1);units.pop();return result;
    }
    return {id,cell:t.to,needsVacancy,optional:sorted(optional.map(t=>t.id)),necessary:necessary(0)};
  });
}
function greatest(a) {
  const best=a.filter(t=>a.every(u=>t.excluded.every(id=>u.excluded.includes(id))));
  return best.length?best:a;
}
function component(s,g) {
  const m=mirror(s),empty=g.kind==='EMPTY',split=g.kind==='SPLIT';
  const base=g.strict,weak=g.weak,objectionsByBranch=empty?weak.map(a=>objections(s,a)):[];
  const vacancy=empty?weak.filter((a,j)=>objectionsByBranch[j].every(t=>t.needsVacancy)):base;
  const robust=empty?weak.filter((a,j)=>objectionsByBranch[j].every(t=>!t.necessary)):base;
  const active=split?greatest(base):base;
  const fixedStrict=m&&split?base.filter(t=>invariant(t,m)):[];
  const neutral=m&&split?weak.filter(t=>invariant(t,m)&&compatible(t,g.facts)):[];
  const fixed=fixedStrict.length?fixedStrict:determined(grade(neutral))?neutral:base;
  const variants={strict:base,vacancy,robust,active,combined:greatest(robust),fixed};
  const known=g.facts||intersection(s,weak);
  for(const [name,list] of Object.entries(variants)) for(const a of list) {
    assert(weak.includes(a)&&compatible(a,known));
    if(!empty&&name!=='fixed') assert(base.includes(a));
  }
  const graph=s.filter(t=>t.kind).map(t=>[t.id,t.at,t.to,t.kind==='attack'?
    (s.some(u=>u.at===t.to)?'ATTACK':'MOVE'):t.kind.toUpperCase()]);
  const role=empty?(g.cycle.length?'ring':'tree'):split?(m?'mirror':g.cycle.length?'ring':'tree'):g.kind;
  return {ids:g.ids,graph,cycle:g.cycle,role,known,weak,objectionsByBranch,
    mirror:m?m.map(q=>[...q.ids]):null,fixedStrict:fixedStrict.length,neutral:neutral.length,
    branches:byPolicy(k=>variants[k].map(a=>weak.indexOf(a))),
    kinds:byPolicy(k=>grade(variants[k]))};
}
// Canonical, complete future state at a finished boundary. No chosen log.
function state(s,positions,opts) {
  const p=project(s,positions,opts);
  return {...p,rules:opts.rules||'P14-B',order:p.stage==='END'?[]:['red','blue'],pending:[],sequence:0};
}
const equivalent=(a,b)=>isDeepStrictEqual(a,b);
function worlds(s,groups,k,opts) {
  if(groups.some(g=>!g.branches[k].length)) return [];
  let lists=[[]];
  for(const g of groups) {
    const parts=new Map();
    for(const j of g.branches[k]) {
      const a=g.weak[j].positions;
      parts.set(JSON.stringify(a),a);
    }
    lists=lists.flatMap(left=>[...parts.values()].map(part=>left.concat(part)));
  }
  return lists.map(ps=>state(s,ps.sort(),opts));
}
const scoreKey=t=>JSON.stringify([t.stage,t.score.winner,t.score.reason,t.control,t.score.holder,t.score.count,t.occurrence]);
function inspect(rows,opts={}) {
  const p=analyze(rows,'B',{...opts,diagnostic:true});
  if(!p.admissible) return {L2:p.L2,kind:'REJECTED',raw:p.kind};
  const ships=position(rows,opts.spent),groups=p.groups.map(g=>component(ships.filter(t=>g.ids.includes(t.id)),g));
  const states=[],memo=new Map();
  const outcomes=byPolicy(k=>{
    const key=JSON.stringify(groups.map(g=>g.branches[k]));
    if(memo.has(key)) return memo.get(key);
    const values=worlds(ships,groups,k,opts);
    const indices=values.map(t=>{
      const i=states.findIndex(u=>equivalent(u,t));
      if(i!==-1) return i;
      states.push(t);return states.length-1;
    });
    const kind=overall(groups.map(g=>g.kinds[k]));
    assert.equal(indices.length===1,determined(kind));
    const o={kind,states:indices};
    memo.set(key,o);return o;
  });
  const strict=outcomes.strict.states.map(i=>states[i]);
  assert.equal(p.kind,outcomes.strict.kind);
  if(p.state) for(const key of Object.keys(p.state)) assert.deepEqual(p.state[key],strict[0][key]);
  const risks=byPolicy(k=>{
    const q=outcomes[k],proposed=q.states.map(i=>states[i]),flags=[];
    if(!determined(q.kind)) flags.push('blocked');
    if(!strict.length&&proposed.length) flags.push('newPremise');
    if(strict.length&&q.states.some(i=>!outcomes.strict.states.includes(i))) flags.push('outsideStrict');
    if(strict.length&&proposed.some(t=>!strict.some(u=>scoreKey(u)===scoreKey(t)))) flags.push('newScore');
    if(strict.length&&proposed.some(t=>!strict.some(u=>t.score.winner===u.score.winner))) flags.push('newWinnerStatus');
    if(strict.length&&proposed.some(t=>t.score.winner==='draw')&&strict.every(t=>t.score.winner!=='draw')) flags.push('newDraw');
    if(groups.some(g=>g.branches[k].some(i=>!g.branches.strict.includes(i)))) flags.push('nonStrictHistory');
    return flags;
  });
  const winners=unique(strict.map(t=>t.score.winner||'continue'));
  const mirrorSplit=groups.some(g=>g.role==='mirror');
  return {L2:p.L2,kind:p.kind,groups,states,outcomes,risks,draw:{
    mirrorSplit,strictWinners:winners,
    localNewBoard:groups.some(g=>g.branches.fixed.some(i=>!g.branches.strict.includes(i))),
    wegoWouldSkip:mirrorSplit&&strict.some(t=>t.dead.length||t.used.length||t.score.holder||t.registered),
    matchOutside:mirrorSplit&&strict.length>0&&!winners.includes('draw'),
    blocksCertainWin:mirrorSplit&&winners.length===1&&['red','blue'].includes(winners[0])}};
}
module.exports={inspect,policies,byPolicy,mirror,compatible,determined,state,equivalent,objections};
