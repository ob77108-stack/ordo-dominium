'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {solve}=require('../commitment-p17/law.cjs');
const {verify,mirror}=require('../commitment-p17/check.cjs');
const {verifyGraph}=require('./acceptance.cjs');
const {fight}=require('../resolution-p13/solver.cjs');
const {sequences}=require('../commitment-p17/challenges.cjs');
const {key}=require('../battle-simulation/repetition-p8.cjs');
const polygon=require('../commitment-p17/polygon.json');
const ordinary=require('../commitment-p17/ordinary.json');
const challenge=require('../commitment-p17/challenges.json');
const {find}=require('../resolution-p14/read.cjs');
const json=t=>JSON.parse(JSON.stringify(t));
const doc=fs.readFileSync(path.resolve(__dirname,'../commitment-p17/PROTOCOLS.md'),'utf8');
const parts=doc.split(/^## /m).slice(1);
const records=[...require('../commitment-p17/polygon.cjs').required.map(k=>polygon[k]),...Object.values(ordinary),
  ...['screen','volley','crowd','holdL','freeze','sector','sectorSwap','flipWinner'].map(k=>challenge.tests[k])];
function replay(t) {
  const {rows,prior,L2}=t;
  if(!L2)assert.throws(()=>solve(rows,'C',{prior}));
  const p=solve(rows,'C',{prior,diagnostic:!L2}),{comparison,twice,...expected}=t.models.C;
  assert.deepEqual(json(p),expected);verify(rows,p);verifyGraph(rows,p);
  if(L2)for(const mode of ['mirror','rename','reverse'])mirror(rows,prior,p,mode);
  return p;
}
test('P17 C only: all 39 published traces and every reported event row including CASCADE diagnostics',()=>{
  assert.equal(parts.length,39);assert.equal(records.length,39);
  const roles={attack:'заявка',home:'дом',wing:'вылет',support:'поддержка'};
  for(const [i,t] of records.entries()) {
    const p=replay(t);
    const trace=parts[i].split('### C\n')[1].split('### D\n')[0];
    const table=trace.split('\n').filter(l=>/^\| \d/.test(l));
    const list=a=>a.join(', ')||'нет';
    assert.deepEqual(table,p.groups.flatMap((g,j)=>g.log.filter(e=>e.team.length).map(e=>'| '+
      [j+1,e.stage,e.at,e.phase==='contact'?'контакт':'цель',list(e.team.map(([id,r])=>id+' ('+roles[r]+')')),
        list(e.dead),e.entry||'—'].join(' | ')+' |')));
    assert(trace.includes('Итог — '+list(p.positions.map(([id,c])=>id+'@'+c))+'.'));
  }
});
test('Campaign receipts C: sector, sectorSwap, flipWinner, holdL, freeze, resets and repetition',()=>{
  const d=sequences('C');
  assert.deepEqual(json(d),challenge.sessions.C);
  assert.equal(d.holdL[1].score.reason,'DOMINIUM');
  assert.equal(d.flipWinner[1].score.reason,'elimination');
});
test('Both unratified switches are independent of combat and distinguish P8 keys',()=>{
  const rows=[['P','red','carrier','E5'],['Q','blue','carrier','J10']];
  const keys=new Set();
  for(const include of [false,true])for(const air of ['A','B']) {
    const t=solve(rows,'C',{air,include}).final;
    assert.equal(t.score.count,+include);
    assert(t.next.every(x=>x[3]===(air==='B')));
    keys.add(t.history[0][0]);
  }
  assert.equal(keys.size,4);
  const t=solve(rows,'C').final;
  assert.throws(()=>key({...t,spent:[],airborne:['red']}));
  const noCarrier=solve([['Q','blue','carrier','E5'],['S','blue','corvette','A1'],
    ['A','red','battlecruiser','D5','E5',1],['B','red','battlecruiser','F5','E5',2]],'C').final;
  assert(!noCarrier.used.includes('blue'));assert(!noCarrier.next.find(x=>x[0]==='blue')[3]);
});
test('One transition from the same snapshot, no duplicate registration on repeat finish',()=>{
  const rows=[['P','red','carrier','A1'],['Q','blue','carrier','J10']];
  const history=new Map(solve(rows,'C').final.history),before=[...history];
  const finish=()=>solve(rows,'C',{history}).final;
  const second=finish();assert.deepEqual(finish(),second);assert.deepEqual([...history],before);
  assert.equal(second.occurrence,2);
  const third=solve(rows,'C',{history:new Map(second.history)}).final;
  assert.equal(third.score.reason,'threefold');
  assert.equal(third.occurrence,3);
  assert.equal(solve(polygon.central.rows,'C').final.registered,false);
});
test('Carrier duel, TWINS, wingPivot, afterLaunch, temporary, #11548: no lost launch or inherited entry',async()=>{
  for(const t of [polygon.carrierDuel,polygon.twins,polygon.wingPivot,ordinary.afterLaunch,ordinary.temporary]){
    const p=t.models.C;
    for(const [id,side,,at] of t.rows)if(!at)assert(p.active.includes(id)&&p.final.used.includes(side));
  }
  assert.deepEqual(polygon.carrierDuel.models.C.dead,['W','Z']);
  assert.deepEqual(polygon.twins.models.C.moves,['A','X']);
  assert.deepEqual(ordinary.temporary.models.C.wings,['E5']);
  const t=await find(11548),v=solve(t.rows,'C',{prior:t.prior});
  verifyGraph(t.rows,v);verify(t.rows,v);
  assert.deepEqual(v.wings,['D3']);assert.deepEqual(v.final.score,{winner:'draw',reason:'elimination'});
  const p=solve([['P','red','carrier','D5','E5',1],['W','red','airwing',null,'E5',2],['X','blue','corvette','J10']],'C');
  assert.deepEqual(p.wings,['E5']);assert.equal(p.final.board.find(r=>r[0]==='P')[3],'D5');
});
test('Loss priority B: class precedes home, then sequence among externals. Support never enters',()=>{
  const u=(id,role,type,seq,side='red')=>({id,role,type,seq,side});
  const h=u('H','home','cruiser'),e=u('X','attack','carrier',1,'blue');
  const help=(type,n)=>u('S'+n,'support',type,n);
  const a=fight([help('cruiser',7),h,e,help('cruiser',3)],'B');
  assert.deepEqual(a.dead.map(t=>t.id),['X','S3']);
  const b=fight([e,help('carrier',8),h],'B');
  assert.deepEqual(b.dead.map(t=>t.id),['X','H']);assert(!b.entrant);
  assert.deepEqual(ordinary.relay.models.C.off,['T']);
  assert.throws(()=>solve(require('../symmetry-p16/examples.json').supportCycle.rows,'C'));
});
test('Independent conflicts and a four-ship circuit with external claim',()=>{
  const a=challenge.tests.bystander.models.C;
  assert.deepEqual(a.groups.find(g=>g.ids.includes('X')),polygon.second.models.C.groups[0]);
  const rows=[['A','red','battlecruiser','D4','E4',1],['X','blue','battlecruiser','E4','E5',1],
    ['B','red','battlecruiser','E5','D5',2],['Y','blue','battlecruiser','D5','D4',2],
    ['W','red','airwing',null,'E4',3],['P','red','carrier','A1'],['F','blue','cruiser','C3','D4',3]];
  const p=solve(rows,'C');verifyGraph(rows,p);verify(rows,p);assert.equal(p.groups[0].cycle.length,4);
});
const OD=vm.runInNewContext(['config','board','movement','command','plans','deployment','game'].map(k=>
  fs.readFileSync(path.resolve(__dirname,'../../js/'+k+'.js'),'utf8')).join('\n')+'\nOD');
function setup(){
  const g=new OD.Game();g.state='PLANNING_RED';
  g.confirmed=Object.freeze([[0,0,'carrier'],[1,0,'battlecruiser'],[2,0,'battlecruiser'],[3,0,'battleship'],
    [9,9,'carrier','blue']].map(([x,y,type,side='red'],i)=>Object.freeze({x,y,type,side,id:side+':'+(type==='carrier'?type:i)})));
  return g;
}
test('v0.3.4 actual queue semantics, replacement, cancellation, multiple incoming drops, private handover',()=>{
  const g=setup(),[a,b,c,,q]=g.ships;
  assert(g.orderWing(a,q));assert(g.orderWing(a,q));assert(g.order(a,b,true));assert(g.order(c,b,true));
  assert(!g.order(a,q));assert(g.order(b,{x:1,y:1}));
  assert.equal(g.plans.orders.size,1);assert.equal(g.plans.orders.get('B1').sequence,4);
  assert(g.order(b,{x:1,y:1}));assert(g.order(b,b));assert(g.order(b,c,true));
  assert(g.order(b,{x:1,y:2}));assert(g.order(b,{x:1,y:3}));
  g.cancelWing();assert(g.orderWing(a,a));assert.equal(g.plans.wing.sequence,8);
  g.confirm();assert.equal(g.battleInput(),null);g.accept();assert(g.orderWing(q,q));g.confirm();
  const t=g.battleInput();assert.equal(t.orders.red[0].sequence,7);
  assert.equal(t.wings.blue.order.sequence,1);assert.equal(t.wings.red.order.sequence,8);
});
test('v0.4.0 closes both v0.3.4 gaps: app and C reject fourth initiative and cyclic support',()=>{
  const g=setup(),[a,b,c,d]=g.ships;
  assert(g.order(a,b,true)&&!g.order(b,a,true));
  assert.throws(()=>solve([['P','red','carrier','A1','+B',1],['B','red','battlecruiser','B1','+P',2],['X','blue','carrier','J10']],'C'));
  const f=setup(),[p,r,s,t]=f.ships;
  assert(f.orderWing(p,p)&&f.order(r,{x:1,y:1})&&f.order(s,{x:2,y:1})&&!f.order(t,{x:3,y:1}));
  assert.equal(f.plans.orders.size+Number(!!f.plans.wing),3);
  assert.throws(()=>solve([['P','red','carrier','A1'],['W','red','airwing',null,'A1',1],
    ['B','red','battlecruiser','B1','B2',2],['C','red','battlecruiser','C1','C2',3],
    ['D','red','battleship','D1','D2',4],['X','blue','carrier','J10']],'C'));
});
