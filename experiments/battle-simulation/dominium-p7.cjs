'use strict';
// Research harness. A final step is a diagnostic continuation of the
// two-WEGO condition, never a return to the ordinary game loop.
const assert=require('node:assert/strict');
const {position,compare,sorted,endPhase}=require('./model.cjs');
const {prepare}=require('./final-p5.cjs');
const {resolve}=require('./validation-p6.cjs');
const modes=Object.freeze({L1:1,L2:3,L3:6});
const sides=['red','blue'];
const sector=new Set(['E5','E6','F5','F6']);
const initial=Object.freeze({active:false,holder:null,count:0});
function view(rows) {
  const fleets=sides.map(side=>rows.filter(r=>r[1]===side&&r[2]!=='airwing'));
  const central=fleets.map(f=>f.filter(r=>sector.has(r[3])).map(r=>({type:r[2]})));
  const d=compare(...central);
  return {sizes:fleets.map(f=>f.length),control:d>0?'red':d<0?'blue':null,
    eligible:fleets.every(f=>f.length>0&&f.length<=3)};
}
function surviving(ships,positions) {
  const sites=new Map(positions);
  return ships.filter(t=>sites.has(t.id)).map(t=>[t.id,t.side,t.type,sites.get(t.id)]);
}
function assess(rows,prior,include) {
  assert.equal(typeof include,'boolean');
  const board=view(rows),score=endPhase(rows,prior,include);
  const stage=score.winner?'END':score.active?'DOMINIUM':'COMMAND';
  assert(!prior.active||stage!=='COMMAND');
  return {...board,stage,score};
}
function risks(ships,p,r) {
  if(r.status!=='resolved') return [];
  const out=[];
  for(const [j,d] of r.checks.entries()) {
    if(!d.cut?.length) continue;
    const a=p.groups[j].u.alternatives;
    if(!a.length) continue;
    const saved=sorted(ships.filter(t=>t.at&&d.group.includes(t.id)&&!r.dead.includes(t.id)&&
      a.every(b=>b.dead.includes(t.id))).map(t=>t.id));
    if(saved.length) out.push({group:d.group,cut:d.cut,saved,alternatives:a});
  }
  return out;
}
// Swap only the disputed components, keeping every independent result fixed.
function alternatives(r,groups) {
  let worlds=[r.positions];
  for(const g of groups) worlds=worlds.flatMap(sites=>g.alternatives.map(a=>
    [...sites.filter(([id])=>!g.group.includes(id)),...a.positions].sort()));
  return worlds;
}
function gate(ships,p,r,prior,include) {
  if(r.status==='open') return {stage:'OPEN',reasons:r.holds};
  const contested=risks(ships,p,r);
  const board=surviving(ships,r.positions);
  const candidate=assess(board,prior,include);
  if(contested.length) return {stage:'REVIEW',contested,candidate,
    alternatives:alternatives(r,contested).map(a=>assess(surviving(ships,a),prior,include))};
  return {...candidate,board};
}
function freezeRows(rows) {return Object.freeze(rows.map(row=>Object.freeze([...row])));}
// Both sides use one immutable setting, chosen before supplying a deployment.
// The same editor is used for individual small stand tests. History is
// passed only at a completed boundary. No cap applies to local battles.
function study(mode,include) {
  assert(Object.hasOwn(modes,mode)&&typeof include==='boolean');
  const cap=modes[mode];
  function start(rows,prior=initial,spent=[]) {
    assert(!prior.winner&&rows.every(r=>r.length===4&&r[3]));
    const board=freezeRows(rows),score=Object.freeze({...prior});
    position(board);
    assert(view(board).sizes.every(n=>n>0));
    if(score.active) assert(view(board).eligible);
    const used=Object.freeze([...spent]);
    return Object.freeze({mode,cap,include,score,board,spent:used,stage:score.active?'DOMINIUM':'COMMAND'});
  }
  function draft(state) {
    assert(state.mode===mode&&state.include===include&&['COMMAND','DOMINIUM'].includes(state.stage));
    const orders=new Map(),locked=new Set(),seq={red:0,blue:0};
    const left=side=>cap-[...orders.values()].filter(r=>r[1]===side).length;
    function assemble(map) {
      return [...state.board.map(r=>map.get(r[0])||r),...[...map.values()].filter(r=>!r[3])];
    }
    const wingKeys={red:Symbol('red'),blue:Symbol('blue')};
    function edit(side,id,to) {
      assert(sides.includes(side)&&!locked.has(side));
      const wing=id===null,key=wing?wingKeys[side]:id;
      if(wing) assert(state.stage==='COMMAND','final launch');
      let label='wing-'+side;
      while(state.board.some(t=>t[0]===label)) label+='-';
      const unit=wing?[label,side,'airwing',null]:state.board.find(r=>r[0]===id&&r[1]===side);
      assert(unit);
      if(!to) {orders.delete(key);return;}
      if(orders.get(key)?.[4]===to) return;
      const next=new Map(orders);
      if(!wing&&!to.startsWith('+')) for(const [k,row] of next)
        if(row[4]==='+'+id) next.delete(k);
      next.set(key,[...unit,to,seq[side]+1]);
      assert([...next.values()].filter(r=>r[1]===side).length<=cap,'budget');
      const v=position(assemble(next),state.spent);
      assert.equal(v.filter(t=>t.kind).length,next.size,'invalid support');
      orders.clear();
      for(const [k,row] of next) orders.set(k,row);
      seq[side]++;
    }
    let executed=false;
    function confirm(side) {
      assert(sides.includes(side)&&!locked.has(side));
      locked.add(side);
    }
    function finish() {
      assert(locked.size===2&&!executed);
      const ships=position(assemble(orders),state.spent),p=prepare(ships),r=resolve(ships,p,state.score);
      executed=true;
      const spent=sorted(new Set([...state.spent,...ships.filter(t=>t.kind==='wing').map(t=>t.side)]));
      const v=gate(ships,p,r,state.score,include);
      const next=v.stage==='COMMAND'||v.stage==='DOMINIUM'?start(v.board,v.score,spent):null;
      return {boundary:v,next,spent,calculation:r,ships};
    }
    return Object.freeze({edit,left,confirm,finish});
  }
  return Object.freeze({mode,cap,start,draft});
}
module.exports={modes,initial,view,surviving,assess,risks,alternatives,gate,study};
