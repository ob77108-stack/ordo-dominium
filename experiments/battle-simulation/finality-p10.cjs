'use strict';
// Isolated WEGO. The live game and prior experiments never import this file.
const assert=require('node:assert/strict');
const {position,sorted,evaluate,clash}=require('./model.cjs');
const {tools:{components,context,propagate,summary}}=require('./global.cjs');
const {local,signature,assemble,boundary}=require('./review-p9.cjs');
const {initial,surviving}=require('./dominium-p7.cjs');
function freeze(x) {
  if(x&&typeof x==='object'&&!Object.isFrozen(x)) {
    Object.values(x).forEach(freeze);
    Object.freeze(x);
  }
  return x;
}
function category(b) {
  if(!b.set.length) return 'EMPTY';
  if(b.uncertain) return 'UNPROVEN';
  if(b.decided) return 'UNIQUE';
  return new Set(b.set.map(a=>JSON.stringify(a.positions))).size===1?'SAME':'SPLIT';
}
function verify(s,a) {
  const X=new Set(a.excluded),moves=new Set(a.moves),r=evaluate(s,X,moves);
  assert.deepEqual(r.elected,moves);
  assert.deepEqual(r.interrupted,X);
  assert(!r.twice.length&&new Set(a.positions.map(t=>t[1])).size===a.positions.length);
  assert.equal(signature(a),signature(summary({X,moves,r})));
  assert(s.every(t=>t.at||!X.has(t.id)));
  return r;
}
function intersection(s,branches) {
  if(!branches.length) return null;
  const pick=predicate=>sorted(s.filter(t=>branches.every(a=>predicate(t,a))).map(t=>t.id));
  const identical=branches[0].positions.filter(([id,cell])=>branches.every(a=>
    a.positions.some(([i,c])=>id===i&&cell===c)));
  return {active:pick((t,a)=>t.kind&&!a.excluded.includes(t.id)),off:pick((t,a)=>a.excluded.includes(t.id)),
    dead:pick((t,a)=>a.dead.includes(t.id)),live:pick((t,a)=>t.at&&!a.dead.includes(t.id)),
    moves:pick((t,a)=>a.moves.includes(t.id)),identical};
}
function analyze(s) {
  const b=local(s),kind=category(b);
  for(const a of b.set) verify(s,a);
  return {ids:sorted(s.map(t=>t.id)),kind,raw:b.raw,reason:b.reason,branches:b.set,
    facts:b.uncertain?null:intersection(s,b.set)};
}
function prepare(rows,spent=[]) {
  const input=freeze(structuredClone(rows)),ships=freeze(position(input,spent));
  assert.equal(ships.filter(t=>t.kind).length,input.filter(t=>t[4]).length,'not confirmed');
  const groups=components(ships).map(analyze);
  assert.deepEqual(sorted(groups.flatMap(g=>g.ids)),sorted(ships.map(t=>t.id)));
  const A=groups.every(g=>g.kind==='UNIQUE'),B=groups.every(g=>['UNIQUE','SAME'].includes(g.kind));
  // One representative checks global cell constraints. It is not an event log.
  // Distinct components have disjoint endpoints, so all cross-products agree
  // on these constraints. No branch is exported as fact in the SAME case.
  let positions=null;
  if(groups.every(g=>g.branches.length)) {
    const witness=assemble(ships,groups.map(g=>g.branches[0]));
    if(B) {
      positions=groups.flatMap(g=>g.facts.identical).sort();
      assert.deepEqual(positions,witness.positions);
    }
  }
  return freeze({input,ships,groups,A,B,positions,spent:[...new Set([...spent,...ships.filter(t=>!t.at).map(t=>t.side)])].sort()});
}
// One ledger per session. A pending transaction cannot be replaced, edited
// or resubmitted. B is a separate conditional experiment, never a fallback.
function session({mode='A',prior=initial,spent=[],include=true,air='B'}={}) {
  assert(['A','B'].includes(mode)&&['A','B'].includes(air)&&!prior.winner);
  const history=new Map();
  let pending=null,completed=0,ended=false,board=null,score=freeze({...prior}),used=freeze([...spent]);
  const status=()=>({completed,distinct:history.size,score,board,used,ended,pending:!!pending});
  function start(rows) {
    assert(!pending&&!ended,'closed or pending');
    assert(!score.active||air==='B'||rows.every(t=>t[3]),'flight prohibited');
    for(const c of ['red','blue']) assert(rows.filter(t=>t[1]===c&&t[4]).length<=3,'L2');
    const p=prepare(rows,used);
    const before=p.input.filter(t=>t[3]).map(t=>t.slice(0,4)).sort();
    if(board) assert.deepEqual(before,board);
    else board=freeze(before);
    let receipt;
    function finish() {
      if(receipt) return receipt;
      if(!p[mode]) return receipt=freeze({stage:'OPEN',registered:false,completed});
      assert.equal(pending,p);
      const result=boundary(p.ships,{positions:p.positions},score,include,history,air,used);
      board=freeze(surviving(p.ships,p.positions).sort());
      score=freeze(result.score);used=p.spent;completed++;ended=result.stage==='END';pending=null;
      return receipt=freeze({...result,completed,board,used});
    }
    pending=p;
    return Object.freeze({plan:p,finish});
  }
  return Object.freeze({start,status});
}
module.exports={category,analyze,prepare,session,verify,intersection};
