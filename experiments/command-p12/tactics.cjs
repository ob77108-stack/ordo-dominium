'use strict';
const assert=require('node:assert/strict');
const {verify}=require('./audit.cjs');
const {position,valid,fits}=require('./common.cjs');
const {prepare,session}=require('../battle-simulation/finality-p10.cjs');
const {clash}=require('../battle-simulation/model.cjs');
const {fixtures}=require('../battle-simulation/fixtures-p5.cjs');
const {star}=require('../command-p11/tactics.cjs');
const R='red',U='blue',V='corvette',K='cruiser',L='battlecruiser',H='carrier',T='battleship',F='frigate';
const chain=[['A',R,V,'D4','+B',1],['B',R,L,'E5','+C',2],['C',R,T,'E6']];
const attackers=[['X',U,L,'H5','E5',1],['Y',U,H,'F7','E6',2],['Z',U,T,'C3','D4',3]];
const relay=[...chain,...attackers.slice(0,2)];
const twoIn=[...chain,['D',R,V,'F4','+B',3],...attackers];
const fork=[...chain,['D',R,V,'F5','+C',3],['X',U,L,'E3','E5',1],...attackers.slice(1)];
const four=[...chain.slice(0,2),['C',R,T,'E6','+D',3],['D',R,K,'D7'],...attackers];
const tie=[['A',R,V,'D4','+B',1],['B',R,H,'E5'],['C',R,V,'F4','+B',2],['X',U,L,'E8','E5',1]];
const sector=[['A',R,V,'D4','+B',1],['B',R,K,'E5'],['C',R,V,'F6','+B',2],
  ['X',U,L,'E8','E5',1],['Y',U,T,'F5']];
const swap=rs=>rs.map(t=>t[1]===R&&t[4]?[...t.slice(0,5),3-t[5]]:t);
const leave=(rs,...ids)=>rs.map(t=>ids.includes(t[0])?t.slice(0,4):t);
const idle=['idle',U,V,'J10'];
const long=['A1','B2','A3','B4','A5','B6','A7','B8','C9','C10','D10','E10','F9','G8','H7','J6']
  .map((at,i)=>['r'+i,R,[H,L,L,T,K,K,F,F][i-8]||V,at,...(i<15?['+r'+(i+1),i+1]:[]) ]).concat([idle]);
const open=[...fixtures.first,['p',U,T,'E5'],['q',U,V,'D4','+p',2]];
const draw=[['A',R,K,'D4','+B',1],['B',R,K,'E5'],['X',U,K,'C3','D4',1],['Y',U,K,'F6','E5',2]];
const neutral=[['A',R,V,'A2','+B',1],['B',R,L,'B3','+C',2],['C',R,T,'B4'],idle];
const wings=[['a',R,H,'E5'],['b',R,V,'D4','+a',1],['c',R,K,'B3','C4',2],
  ['x',U,H,'H5'],['y',U,L,'E8','E5',1],['z',U,V,'C4','B3',2],
  ['redW',R,'airwing',null,'E5',3],['blueW',U,'airwing',null,'D4',3]];
const hold=holder=>({active:true,holder,count:1});

// Independent one-pass oracle for static defenders and unopposed attack
// origins only. It shares the canonical cell comparison, not the LCR solver.
function forward(rows) {
  const s=position(rows),pending=new Set(s.filter(t=>t.side===R)),off=[],home=[],remote=[],moves=[];
  const enemies=s.filter(t=>t.side===U);
  assert(enemies.every(t=>!t.kind||t.kind==='attack'&&[...pending].some(u=>u.at===t.to)));
  const applied=new Set();
  while(pending.size) {
    const next=[...pending].find(t=>![...pending].some(u=>u.target===t.id));
    assert(next&&(!next.kind||next.kind==='support'));
    const orders=s.filter(t=>t.to===next.at&&!off.includes(t.id));
    for(const t of orders) {assert(!applied.has(t.id));applied.add(t.id);}
    const f=clash([{...next,role:'home'},...orders.map(t=>({...t,role:t.kind}))]);
    for(const t of f.dead) {
      if(t.role==='home') {
        home.push(t.id);
        if(t.kind) off.push(t.id);
      } else remote.push(t.id);
    }
    if(f.entrant) moves.push(f.entrant.id);
    pending.delete(next);
  }
  assert(!remote.some(id=>home.includes(id)));
  const dead=[...home,...remote].sort();
  const sites=s.filter(t=>!dead.includes(t.id)).map(t=>[t.id,moves.includes(t.id)?t.to:t.at]).sort();
  assert.equal(new Set(sites.map(t=>t[1])).size,sites.length);
  assert.equal(applied.size+off.length,s.filter(t=>t.kind).length);
  return {active:[...applied].sort(),off:off.sort(),dead,moves:moves.sort(),identical:sites,home,remote};
}
function* queues(ids,left=ids,prefix=[]) {
  yield prefix;
  for(const id of left) yield* queues(ids,left.filter(x=>x!==id),[...prefix,id]);
}
function sweep(rs) {
  const orders=c=>rs.filter(t=>t[1]===c&&t[4]).map(t=>t[0]);
  const cases=new Map(),d={plans:0,sets:0,changedBoards:0,changedScores:0};
  for(const r of queues(orders(R))) for(const b of queues(orders(U))) {
    const rows=rs.map(t=>{
      const i=(t[1]===R?r:b).indexOf(t[0]);
      return i<0?t.slice(0,4):[...t.slice(0,5),i+1];
    });
    const v=verify(rows);
    assert(v.L2&&v.after==='UNIQUE');
    const oracle=forward(rows);
    for(const key of ['active','off','dead','moves','identical'])
      assert.deepEqual(v.before.groups.flatMap(g=>g.facts[key]).sort(),oracle[key]);
    const key=[...r,...b].sort().join('');
    if(!cases.has(key)) cases.set(key,{boards:new Set(),scores:new Set()});
    const {boards,scores}=cases.get(key);
    boards.add(JSON.stringify(oracle.identical));scores.add(JSON.stringify(v.before.boundary.score));d.plans++;
  }
  d.sets=cases.size;
  for(const {boards,scores} of cases.values()) {
    d.changedBoards+=Number(boards.size>1);d.changedScores+=Number(scores.size>1);
  }
  return d;
}
function play(rows,prior,mode='A',rounds=1) {
  const state=session({prior,mode}),log=[];
  for(let i=0;i<rounds;i++) {
    assert(verify(rows,prior).admissible);
    const tx=state.start(rows),receipt=tx.finish();
    assert.equal(tx.finish(),receipt);
    if(receipt.stage==='OPEN') assert.throws(()=>state.start(rows));
    log.push(receipt);
    prior=state.status().score;
  }
  return {log,status:state.status()};
}
function run() {
  const matrix={};
  for(const [name,rs] of Object.entries({fork,twoIn,four,star,relay,tie,unsupported:fixtures.unsupported}))
    matrix[name]=sweep(rs);
  const examples={};
  for(const [k,rs] of Object.entries({relay,noA:leave(relay,'A'),noB:leave(relay,'B'),unsupported:fixtures.unsupported,
    twoIn,fork,four,star,tie,reverseTie:swap(tie),draw,long})) {
    const v=verify(rs);assert.equal(v.after,'UNIQUE');
    examples[k]={rows:rs,...forward(rs),boundary:v.before.boundary};
  }
  assert(!fits(long)&&valid(long)&&prepare(long).A);
  const endings={earlier:play(sector,hold(R)),later:play(swap(sector),hold(R)),win:play(relay),draw:play(draw),dominium:play([...chain,idle],hold(R)),
    withoutSupport:play([...leave(chain,'A','B'),idle],hold(R)),repeat:play(neutral,undefined,'A',3),
    blockedA:play(open,hold(U)),blockedB:play(open,hold(U),'B'),wings:play(wings)};
  return {matrix,examples,endings};
}
module.exports={run,forward,play,relay,twoIn,fork,four,tie,open,neutral,wings,hold,leave,long,sector,swap};
if(require.main===module) console.log(JSON.stringify(run(),null,2));
