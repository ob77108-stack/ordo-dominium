'use strict';
// Research only. A session owns one history and one outstanding COMMAND.
// The adjudication ledger is deliberately NOT part of the compared position.
const assert=require('node:assert/strict');
const {position,sorted}=require('./model.cjs');
const {initial,view,gate}=require('./dominium-p7.cjs');
const {prepare}=require('./final-p5.cjs');
const {resolve}=require('./validation-p6.cjs');
const {verify}=require('./compare-p6.cjs');
const sides=['red','blue'];
const immutable=rows=>Object.freeze(rows.map(t=>Object.freeze([...t])));
function key({board,score,stage,spent,airborne,air,include}) {
  assert(['A','B'].includes(air)&&typeof include==='boolean');
  assert(!score.winner&&stage===(score.active?'DOMINIUM':'COMMAND'));
  assert(airborne.length===0,'not a completed WEGO');
  assert(score.count===0?score.holder===null:score.count===1&&score.active&&sides.includes(score.holder));
  assert(spent.every(c=>sides.includes(c))&&new Set(spent).size===spent.length);
  assert(board.every(t=>t.length===4&&t[3]&&typeof t[0]==='string'));
  const hulls=board.map(t=>t.slice()).sort(([a],[b])=>a<b?-1:a>b?1:0);
  // Nested arrays preserve field boundaries even for unusual ship IDs.
  return JSON.stringify(['P8','L2',air,include,stage,score.active,score.holder,score.count,hulls,
    sides.map(c=>spent.includes(c)),[]]);
}
function boundary(ships,p,r,prior,include) {
  const b=gate(ships,p,r,prior,include);
  if(b.stage==='OPEN') return {stage:'OPEN',reasons:r.holds};
  if(b.stage==='REVIEW') return {stage:'OPEN',reasons:['rescue-review']};
  // P6 probes remain diagnostics. Do not select among ordinary solutions
  // or certify an inconsistent system solely by suppressing orders.
  if(r.cancel.length) return {stage:'OPEN',reasons:['unapproved-abort']};
  return b;
}
function session(rows,{air,include,prior=initial,spent=[]}) {
  assert(['A','B'].includes(air)&&typeof include==='boolean'&&!prior.winner);
  const history=new Map();
  let completed=0,stage=prior.active?'DOMINIUM':'COMMAND';
  let board=immutable(rows),score=Object.freeze({...prior}),used=Object.freeze(sorted(spent));
  assert(rows.every(t=>t.length===4&&t[3]&&typeof t[0]==='string'));
  position(board);
  assert(view(board).sizes.every(n=>n>0));
  if(score.active) assert(view(board).eligible);
  if(score.holder) assert.equal(view(board).control,score.holder);
  assert(used.every(c=>sides.includes(c))&&new Set(used).size===used.length);
  const counts=()=>({completed,distinct:history.size});
  const snapshot=()=>Object.freeze({board,score,stage,spent:used,airborne:Object.freeze([]),air,include});
  let drafting=false;
  function draft() {
    assert(!drafting&&['COMMAND','DOMINIUM'].includes(stage));
    drafting=true;
    const plans=new Map(),seq={red:0,blue:0},locked=new Set();
    const wing={red:Symbol('red'),blue:Symbol('blue')};
    const left=side=>3-[...plans.values()].filter(r=>r[1]===side).length;
    const assemble=q=>[...board.map(r=>q.get(r[0])||r),...[...q.values()].filter(r=>!r[3])];
    function edit(side,id,to) {
      assert(sides.includes(side)&&!locked.has(side));
      const flight=id===null,k=flight?wing[side]:id;
      if(flight) assert(!score.active||air==='B','launch prohibited');
      let name='wing-'+side;
      while(board.some(r=>r[0]===name)) name+='-';
      const unit=flight?[name,side,'airwing',null]:board.find(t=>t[0]===id&&t[1]===side);
      assert(unit);
      if(to===null) {plans.delete(k);return;}
      assert(typeof to==='string'&&to.length);
      if(plans.get(k)?.[4]===to) return;
      const next=new Map(plans);
      if(!flight&&!to.startsWith('+')) for(const [a,t] of next)
        if(t[4]==='+'+id) next.delete(a);
      next.set(k,[...unit,to,seq[side]+1]);
      assert([...next.values()].filter(t=>t[1]===side).length<=3,'L2');
      const valid=position(assemble(next),used);
      assert.equal(valid.filter(t=>t.kind).length,next.size);
      plans.clear();
      for(const [a,t] of next) plans.set(a,t);
      seq[side]++;
    }
    function confirm(side) {
      assert(sides.includes(side)&&!locked.has(side));
      locked.add(side);
    }
    let finished=false;
    function finish() {
      assert(locked.size===2&&!finished);
      finished=true;
      const ships=position(assemble(plans),used),p=prepare(ships),r=resolve(ships,p,score);
      verify(ships,r);
      const b=boundary(ships,p,r,score,include);
      stage=b.stage;
      drafting=false;
      if(stage==='OPEN') return {stage,reasons:b.reasons,...counts()};
      board=immutable(b.board);
      used=Object.freeze(sorted(new Set([...used,...ships.filter(t=>t.kind==='wing').map(t=>t.side)])));
      score=Object.freeze({...b.score});
      completed++;
      let occurrence=0;
      if(stage!=='END') {
        const k=key(snapshot());
        occurrence=(history.get(k)||0)+1;
        history.set(k,occurrence);
        if(occurrence===3) {
          stage='END';
          score=Object.freeze({...score,winner:'draw',reason:'threefold'});
        }
      }
      return {...snapshot(),occurrence,...counts(),dead:r.dead,moves:r.moves,contributions:r.contributions};
    }
    return Object.freeze({edit,confirm,left,finish});
  }
  function play(orders=[],order=sides) {
    const d=draft();
    assert.deepEqual(sorted(order),['blue','red']);
    assert(orders.every(t=>sides.includes(t[0])));
    for(const side of order) {
      for(const [c,id,to] of orders) if(c===side) d.edit(c,id,to);
      d.confirm(side);
    }
    return d.finish();
  }
  return Object.freeze({draft,play,counts,snapshot});
}
function fromRows(rows,options) {
  const game=session(rows.filter(t=>t[3]).map(t=>t.slice(0,4)),options);
  const orders=rows.filter(t=>t[4]).sort((a,b)=>a[5]-b[5]).map(([id,c,,at,to])=>[c,at?id:null,to]);
  return {game,orders};
}
module.exports={session,fromRows,key,boundary};
