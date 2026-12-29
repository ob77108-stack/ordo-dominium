'use strict';
// Diagnostic model, not an outcome selector. No mutable game state or UI.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const OD=vm.runInNewContext(['config','board','movement'].map(n=>
  fs.readFileSync(path.resolve(__dirname,'../../js',n+'.js'),'utf8')).join('\n')+'\nOD');
const classes=['airwing','corvette','frigate','cruiser','battlecruiser','battleship','carrier'];
const rank=s=>classes.indexOf(s.type);
const sides=['red','blue'];
const other=s=>s==='red'?'blue':'red';
const sorted=a=>Array.from(a).sort(); // canonical output only
const same=(a,b)=>a.size===b.size && [...a].every(x=>b.has(x));
const xy=c=>{
  assert(/^[A-J](10|[1-9])$/.test(c),c);
  return {x:c.charCodeAt(0)-65,y:Number(c.slice(1))-1};
};
function position(rows,spent=[]) {
  // id, side, type, origin, destination (or +allyId), sequence
  const ships=rows.map(([id,side,type,at,to,seq])=>({
    id,side,type,at,to,seq,...(at?xy(at):{})
  }));
  const physical=ships.filter(s=>s.type!=='airwing');
  assert.equal(new Set(ships.map(s=>s.id)).size,ships.length);
  assert.equal(new Set(physical.map(s=>s.at)).size,physical.length);
  for(const side of sides) {
    const group=ships.filter(s=>s.side===side);
    classes.forEach((type,i)=>assert(group.filter(s=>s.type===type).length<=[1,8,2,2,2,1,1][i]));
    const numbers=group.filter(s=>s.to).map(s=>s.seq);
    assert(numbers.every(n=>Number.isSafeInteger(n)&&n>0));
    assert.equal(new Set(numbers).size,numbers.length);
  }
  const orderedMoves=new Set(physical.filter(s=>s.to&&!s.to.startsWith('+')).map(s=>s.id));
  for(const s of ships) {
    assert(sides.includes(s.side)&&rank(s)>=0);
    if(s.type==='airwing') {
      assert(!s.at && !spent.includes(s.side));
      assert(physical.some(t=>t.side===s.side&&t.type==='carrier'));
      xy(s.to);
      s.kind='wing';
      continue;
    }
    assert(s.at);
    if(!s.to) continue;
    const support=s.to.startsWith('+');
    if(support) {
      const t=physical.find(t=>t.id===s.to.slice(1));
      assert(t && s!==t && t.side===s.side,s.id);
      if(orderedMoves.has(t.id)) {
        // COMMAND drops incoming support upon assignment of a move.
        delete s.to;
        continue;
      }
      s.target=t.id;
      s.to=t.at;
    }
    s.kind=support?'support':'attack';
    assert(OD.movement.allows(OD.movement.targets(physical,s,support),xy(s.to)),s.id);
  }
  return ships;
}

function reference() {
  const rear=[4,2,3,5,6,3,2,4];
  return sides.flatMap(side=>[...(side==='red'?'AB':'JI')].flatMap((file,i)=>
    rear.map((k,j)=>[file+(j+2),side,classes[i?1:k],file+(j+2)])));
}
function compare(a,b) {
  if(a.length!==b.length) return a.length-b.length;
  for(let i=classes.length-1;i>=0;i--) {
    const d=a.filter(s=>rank(s)===i).length-b.filter(s=>rank(s)===i).length;
    if(d) return d;
  }
  return 0;
}
function priority(a,b) {
  // Same fleet, equal rank: no more than one resident per cell.
  return rank(a)-rank(b) || Number(a.role==='home')-Number(b.role==='home') || a.seq-b.seq;
}
function clash(units) {
  const [r,b]=sides.map(side=>units.filter(s=>s.side===side));
  const d=compare(r,b);
  if(!d) return {dead:units,alive:[],entrant:null};
  const [win,lose]=d>0?[r,b]:[b,r];
  const k=Math.min(lose.length,win.length-1);
  win.sort(priority);
  const alive=win.slice(k);
  const entrant=alive.some(s=>s.role==='home')?null:
    alive.find(s=>s.role==='attack'||s.role==='wing')||null;
  return {dead:lose.concat(win.slice(0,k)),alive,entrant};
}

// X = irrevocably excluded orders, M = hypothesized departing hulls.
// Wings have no origin, never depart twice and cannot cancel mid-flight.
function evaluate(ships,X,M) {
  const cells=new Map();
  function add(at,s,role) {
    if(!cells.has(at)) cells.set(at,[]);
    cells.get(at).push({...s,role});
  }
  for(const s of ships) {
    if(s.at&&!M.has(s.id)) add(s.at,s,'home');
    if(s.kind&&!X.has(s.id)) add(s.to,s,s.kind);
  }
  const elected=new Set(),home=new Set(),remote=new Set(),losses=new Set();
  const doubleRole=new Set(),wings=[],battles=[];
  for(const [at,units] of cells) {
    const {dead,entrant}=clash(units);
    if(entrant?.role==='attack') elected.add(entrant.id);
    if(entrant?.role==='wing') wings.push(at);
    if(units.some(u=>u.side!==units[0].side)) {
      for(const s of units) if(s.role==='home'&&s.to&&!X.has(s.id)) doubleRole.add(s.id);
    }
    for(const s of dead) {
      losses.add(s.id);
      (s.role==='home'?home:remote).add(s.id);
    }
    if(units.length>1) battles.push({at,dead:sorted(dead.map(s=>s.id)),entrant:entrant?.id||null});
  }
  const interrupted=new Set(ships.filter(s=>s.kind&&home.has(s.id)).map(s=>s.id));
  const twice=sorted([...home].filter(id=>remote.has(id)));
  const survivors=ships.filter(s=>s.at&&!losses.has(s.id))
    .map(s=>({...s,at:elected.has(s.id)?s.to:s.at})).map(({id,side,type,at})=>[id,side,type,at]);
  return {elected,interrupted,losses,home,remote,twice,doubleRole,wings,battles,survivors};
}
function* subsets(items,i=0) {
  if(i===items.length) {yield new Set();return;}
  for(const tail of subsets(items,i+1)) {
    yield tail;
    yield new Set([...tail,items[i]]);
  }
}
function* assignments(ships,X) {
  const candidates=ships.filter(s=>s.kind==='attack'&&!X.has(s.id)).map(s=>s.id);
  for(const M of subsets(candidates)) yield {X,M,r:evaluate(ships,X,M)};
}
// Static consistency diagnostic only. This stronger equality does not admit
// survivors whose orders were removed in an earlier round of recalculation.
function exact(ships) {
  const result=[];
  const orders=ships.filter(s=>s.at&&s.kind).map(s=>s.id);
  for(const X of subsets(orders)) for(const a of assignments(ships,X)) {
    if(same(a.M,a.r.elected)&&same(X,a.r.interrupted)) result.push(a);
  }
  return result;
}
// Hypothesis: first demand consistent departures, then batch all cancellations.
// Branch on every consistent set. A dead end is retained, never silently skipped.
function branches(ships,X=new Set(),history=[]) {
  const result=[];
  for(const a of assignments(ships,X)) {
    if(!same(a.M,a.r.elected)) continue;
    const next=new Set([...X,...a.r.interrupted]);
    if(same(next,X)) result.push({history,final:a});
    else result.push(...branches(ships,next,[...history,a]));
  }
  return result.length?result:[{history,blocked:X}];
}
// Alternative hypothesis: simultaneous update from a stated starting vector.
function iterate(ships,M) {
  let X=new Set();
  const seen=new Map(),history=[];
  while(true) {
    const key=JSON.stringify([sorted(X),sorted(M)]);
    if(seen.has(key)) return {history,cycle:history.length-seen.get(key)};
    seen.set(key,history.length);
    const r=evaluate(ships,X,M);
    const next=new Set([...X,...r.interrupted]);
    const moves=new Set([...r.elected].filter(id=>!next.has(id)));
    const a={X,M,r};
    if(same(next,X)&&same(moves,M)) return {history,final:a};
    history.push(a);
    X=next;M=moves;
  }
}
module.exports={classes,position,reference,compare,clash,evaluate,assignments,branches,exact,iterate,other,sorted};

// Restricted support diagnostic: attackers have unthreatened origins and
// attack stationary defenders. No assumption about simultaneous departures
// is needed. A support is guaranteed if its origin survives every completion
// of the other unknown supports, or fails if it dies in every completion.
function supportBounds(ships) {
  const targets=ships.filter(s=>s.kind==='attack'||s.kind==='wing').map(s=>s.to);
  assert(!ships.some(s=>s.kind==='attack'&&targets.includes(s.at)));
  const on=new Set(),off=new Set();
  let pending=ships.filter(s=>s.kind==='support').map(s=>s.id);
  while(pending.length) {
    const canLive=new Set(),canDie=new Set();
    for(const skipped of subsets(pending)) {
      const result=evaluate(ships,new Set([...off,...skipped]),new Set());
      for(const id of pending) (result.home.has(id)?canDie:canLive).add(id);
    }
    const before=pending.length;
    for(const id of pending) {
      if(!canDie.has(id)) on.add(id);
      if(!canLive.has(id)) off.add(id);
    }
    pending=pending.filter(id=>!on.has(id)&&!off.has(id));
    if(pending.length===before) break;
  }
  return {on:sorted(on),off:sorted(off),unresolved:sorted(pending)};
}

// End of phase only. Activation timing is a parameter of the experiment.
function endPhase(rows,previous,includeActivationPhase) {
  const ships=rows.filter(s=>s[2]!=='airwing');
  const fleets=sides.map(side=>ships.filter(s=>s[1]===side));
  if(fleets.some(f=>!f.length))
    return {winner:ships.length?ships[0][1]:'draw',reason:'elimination'};
  const active=previous.active||fleets.every(f=>f.length<=3);
  if(!active || (!previous.active&&!includeActivationPhase))
    return {active,holder:null,count:0};
  const sector=fleets.map(f=>f.filter(s=>['E5','E6','F5','F6'].includes(s[3])).map(s=>({type:s[2]})));
  const d=compare(...sector);
  const holder=d>0?'red':d<0?'blue':null;
  const count=holder?(previous.holder===holder?previous.count+1:1):0;
  return {active,holder,count,...(count>=2?{winner:holder,reason:'DOMINIUM'}:{})};
}
module.exports.supportBounds=supportBounds;
module.exports.endPhase=endPhase;
