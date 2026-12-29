'use strict';
// Strict and counterfactual local relations. No application import from this directory.
const assert=require('node:assert/strict');
const {position,classes,compare,sorted}=require('../battle-simulation/model.cjs');
const {tools:{components,context}}=require('../battle-simulation/global.cjs');
const {intersection}=require('../battle-simulation/finality-p10.cjs');
const {valid,fits}=require('../command-p12/common.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {boundary}=require('../battle-simulation/review-p9.cjs');
const models=['A','B','C','D'];
const rank=t=>classes.indexOf(t.type);
const number=t=>t.seq??Infinity;
const entry=(a,b)=>rank(a)-rank(b)||number(a)-number(b);
function distance(t) {
  if(t.role==='home'||!t.at) return 0;
  return (t.x-(t.to.charCodeAt(0)-65))**2+(t.y-(Number(t.to.slice(1))-1))**2;
}
// C: exposure of a hull relative to the contested cell and strategic
// centre. Resolve residual geometric ties on the existing longitudinal axis.
// No absolute file, colour, command number or ID appears in this key.
function exposure(t) {
  const x=Math.abs(2*t.x-9),y=Math.abs(2*t.y-9);
  return [distance(t),x*x+y*y,t.role==='home'?0:Math.abs(t.x-(t.to.charCodeAt(0)-65)),x];
}
function geometry(a,b) {
  if(a===b||rank(a)!==rank(b)) return 0;
  const x=exposure(a),y=exposure(b);
  for(let i=0;i<x.length;i++) if(x[i]!==y[i]) return y[i]-x[i];
  throw Error('indistinguishable physical origins');
}
function fight(units,model) {
  const r=[],b=[];
  for(const u of units) (u.side==='red'?r:b).push(u);
  const d=compare(r,b);
  if(!d) return {dead:units,extra:0};
  const [win,lose]=d>0?[r,b]:[b,r];
  const k=Math.min(lose.length,win.length-1);
  const inside=(a,b)=>model==='A'?number(a)-number(b):
    model==='C'?geometry(a,b):Number(a.role==='home')-Number(b.role==='home');
  win.sort((a,b)=>rank(a)-rank(b)||inside(a,b)||number(a)-number(b));
  const tie=k>0&&rank(win[k-1])===rank(win[k]);
  let n=k;
  if(model==='D'&&tie) while(n<win.length&&rank(win[n])===rank(win[k-1])) n++;
  const alive=win.slice(n);
  const entrant=alive.some(t=>t.role==='home')?undefined:
    alive.filter(t=>t.role==='attack'||t.role==='wing').sort(entry)[0];
  return {dead:lose.concat(win.slice(0,n)),entrant,extra:n-k,tie,
    residual:model==='C'&&tie&&distance(win[k-1])===distance(win[k])};
}
function table(cell,owner,away,model) {
  const columns=away.filter(t=>t.at).map(t=>t.id);
  if(owner?.kind) columns.push(owner.id);
  const rows=[];
  for(const leave of owner?.kind==='attack'?[true,false]:[false]) {
    const units=owner&&!leave?[{...owner,role:'home'}]:[],off=new Set();
    function visit(i) {
      if(i<away.length) {
        const t=away[i];
        if(t.at) {off.add(t);visit(i+1);off.delete(t);}
        units.push(t);visit(i+1);units.pop();return;
      }
      const f=fight(units,model);
      const veto=[];
      for(const t of off) if(t.kind==='attack'&&fight([...units,t],model).entrant===t) veto.push(t.id);
      const values=away.filter(t=>t.at).map(t=>off.has(t)?'D':f.entrant===t?'M':'S');
      if(owner?.kind) values.push(leave?'M':f.dead.some(t=>t.role==='home')?'D':'S');
      rows.push({values,veto,dead:f.dead.map(t=>t.id),wing:f.entrant?.role==='wing'?cell:null,
        tie:!!f.tie,extra:f.extra,residual:!!f.residual});
    }
    visit(0);
  }
  return {columns,rows};
}
const signature=a=>JSON.stringify([a.excluded,a.moves,a.dead,a.positions,a.wings]);
function local(s,model,reverse=false) {
  const ctx=context(s),cycle=ctx.cycle.map(t=>t.id);
  const free=cycle.length===s.length&&ctx.cycle[0]?.kind==='attack';
  const cells=new Set(s.flatMap(t=>[t.at,t.to]).filter(Boolean));
  const tables=[...cells].map(at=>table(at,ctx.resident.get(at),(ctx.incoming.get(at)||[]).map(t=>({...t,role:t.kind})),model));
  const weak=[],strict=[];
  function join(rest,values,used) {
    if(!rest.length) {
      const dead=sorted(used.flatMap(t=>t.dead)),losses=new Set(dead);
      assert.equal(losses.size,dead.length,'double death');
      const ids=k=>sorted([...values].filter(t=>t[1]===k).map(t=>t[0]));
      const moves=ids('M'),excluded=ids('D');
      assert(excluded.every(id=>losses.has(id))&&moves.every(id=>!losses.has(id)));
      const positions=s.filter(t=>t.at&&!losses.has(t.id)).map(t=>[t.id,moves.includes(t.id)?t.to:t.at]).sort();
      assert.equal(new Set(positions.map(t=>t[1])).size,positions.length);
      const a={excluded,moves,dead,positions,wings:sorted(used.map(t=>t.wing).filter(Boolean)),
        veto:sorted(used.flatMap(t=>t.veto)),extra:used.reduce((n,t)=>n+t.extra,0),
        tie:used.some(t=>t.tie),residual:used.some(t=>t.residual)};
      if(free&&a.moves.length!==s.length) return;
      weak.push(a);
      if(!a.veto.length) strict.push(a);
      return;
    }
    let chosen,options;
    for(const t of rest) {
      const compatible=t.rows.filter(row=>t.columns.every((id,i)=>!values.has(id)||values.get(id)===row.values[i]));
      if(!compatible.length) return;
      if(!chosen||compatible.length<options.length) {chosen=t;options=compatible;}
    }
    const next=rest.filter(t=>t!==chosen);
    for(const row of reverse?options.reverse():options) {
      const copy=new Map(values);
      chosen.columns.forEach((id,i)=>copy.set(id,row.values[i]));
      join(next,copy,[...used,row]);
    }
  }
  join(tables,new Map(),[]);
  const kind=grade(strict);
  return {ids:sorted(s.map(t=>t.id)),cycle,kind,strict,weak,facts:intersection(s,strict)};
}
function grade(branches) {
  if(!branches.length) return 'EMPTY';
  if(branches.length===1) return 'UNIQUE';
  return new Set(branches.map(a=>JSON.stringify(a.positions))).size===1?'SAME':'SPLIT';
}
function overall(kinds) {
  return ['EMPTY','SPLIT','SAME'].find(k=>kinds.includes(k))||'UNIQUE';
}
// Preserve launch expenditure, repetition ledger, turn rights and identities.
// All branch projections are made from the same unmodified pre-WEGO context.
function project(s,positions,{prior=initial,history=new Map(),spent=[],air='B',include=true,special=[]}={}) {
  const registry=new Map(history);
  const result=boundary(s,{positions},prior,include,registry,air,spent);
  const alive=new Map(positions);
  const board=s.filter(t=>alive.has(t.id)).map(t=>[t.id,t.side,t.type,alive.get(t.id)]).sort();
  const used=sorted(new Set([...spent,...s.filter(t=>!t.at).map(t=>t.side)]));
  const dead=sorted(s.filter(t=>t.at&&!alive.has(t.id)).map(t=>t.id));
  const next=result.stage==='END'?[]:['red','blue'].map(c=>[c,3,
    sorted(board.filter(t=>t[1]===c).map(t=>t[0])),
    board.some(t=>t[1]===c&&t[2]==='carrier')&&!used.includes(c)&&(!result.score.active||air==='B')]);
  return {board,dead,used,airborne:[],special,air,include,next,history:[...registry].sort(),...result};
}
function analyze(rows,model,opts={}) {
  assert(models.includes(model));
  const admissible=valid(rows),L2=fits(rows);
  assert(admissible||opts.diagnostic,'SUPPORT DAG');
  assert(L2||opts.diagnostic,'L2');
  const ships=position(rows,opts.spent);
  assert.equal(ships.filter(t=>t.kind).length,rows.filter(t=>t[4]).length);
  const groups=components(ships).map(s=>local(s,model,opts.reverse));
  const kind=overall(groups.map(g=>g.kind));
  let state=null;
  if(admissible&&['SAME','UNIQUE'].includes(kind)) {
    const positions=groups.flatMap(g=>g.facts.identical).sort();
    state=project(ships,positions,opts);
    if(kind==='SAME') for(const g of groups.filter(g=>g.kind==='SAME')) for(const a of g.strict) {
      const all=groups.flatMap(h=>h===g?a.positions:h.facts.identical).sort();
      assert.deepEqual(project(ships,all,opts),state);
    }
  }
  return {admissible,L2,kind,groups,state};
}
function session(model,opts={}) {
  let pending=false,ended=false,rounds=0,board,history=new Map(opts.history),prior=opts.prior||initial,spent=opts.spent||[];
  const status=()=>structuredClone({pending,ended,rounds,board,history,prior,spent});
  function start(rows) {
    assert(!pending&&!ended);
    if(board) assert.deepEqual(rows.filter(t=>t[3]).map(t=>t.slice(0,4)).sort(),board);
    assert(opts.air!=='A'||!prior.active||rows.every(t=>t[3]));
    const p=analyze(rows,model,{...opts,prior,history,spent,diagnostic:false});
    pending=true;
    let receipt;
    return function finish() {
      if(!receipt) {
        if(!p.state||opts.strictHistory&&p.kind==='SAME') receipt={stage:'OPEN',kind:p.kind};
        else {
          const t=p.state;history=new Map(t.history);prior=t.score;spent=t.used;board=t.board;
          pending=false;ended=t.stage==='END';rounds++;receipt=t;
        }
      }
      return structuredClone(receipt);
    };
  }
  return {status,start};
}
module.exports={exposure,fight,local,grade,overall,analyze,session,project,models,signature};
