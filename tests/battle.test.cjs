'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {OD,fixture,run,check}=require('./battle-fixtures.cjs');
const {resolveWego}=OD.battle;
const polygon=require('../experiments/commitment-p17/polygon.json');
const ordinary=require('../experiments/commitment-p17/ordinary.json');
const challenge=require('../experiments/commitment-p17/challenges.json').tests;
const table=require('../experiments/symmetry-p16/table.json');
const {find}=require('../experiments/resolution-p14/read.cjs');

for(const [type,cases] of Object.entries(table)) test(type+' — class matrix, exchanges, race and defence',()=>{
  for(const [name,t] of Object.entries(cases)) {
    if(t.kind==='INVALID') {assert(!resolveWego(fixture(t.rows,t.prior)).ok);continue;}
    const r=check(t.rows,t.prior);
    if(name==='pair'||name==='cross') assert.equal(r.positions.filter(p=>p.basis==='ENTRY').length,2);
    if(name==='race'||name==='stand') assert.equal(r.outcome.winner,'draw');
  }
});
for(const key of ['second','first','carrierDuel','symmetricL','central','diagonal','twins','tree','wingPivot',
  'remaining','nested','62426','volley','screen','crowd','afterLaunch','temporary','relay','holdL','freeze',
  'sector','sectorSwap','flipWinner','chain','joint','lone','stronger','equal','exchange','allies','bystander']) {
  test('C · '+key,()=>{
    const t=polygon[key]||ordinary[key]||challenge[key];
    const r=check(t.rows,t.prior,true);
    assert.deepEqual(r.board.map(b=>[b.id,b.cell]).sort(),t.models.C.positions);
    assert.equal(r.outcome.winner,t.models.C.final.score.winner??null);
  });
}
test('11548 — claims freeze before contact, death never revokes the launch',async()=>{
  const t=await find(11548),r=check(t.rows,t.prior,true);
  assert.deepEqual(r.outcome,{next:'END',reason:'elimination',winner:'draw'});
  assert.equal(r.contacts.length,1);
  assert.equal(r.rights.find(x=>x.cell==='E3').reason,'KILLED_IN_CONTACT');
  assert.equal(r.rights.find(x=>x.cell==='D3').realized,true);
  assert(!r.repetition.registered);
  assert.deepEqual(r.events.slice(-4).map(e=>e.type),['WING_REMOVED','BOARD_FINALIZED','WEGO_FINISHED','GAME_ENDED']);
  const contact=r.events.find(e=>e.type==='CONTACT_STARTED');
  assert(r.events.filter(e=>e.type==='ENTRY_GRANTED').every(e=>e.eventId<contact.eventId));
  assert.equal(r.losses.filter(l=>l.cell==='E3').length,2);
});
test('CASCADE and full75426 are rejected by L2 without a diagnostic switch',()=>{
  for(const k of ['CASCADE','full75426']) {
    const t=fixture(polygon[k].rows);t.diagnostic=true;
    assert.equal(resolveWego(t).errors[0].code,'L2');
  }
});
const blue=['X','blue','carrier','J10'];
const carrier=['P','red','carrier','A1'];
const quiet=[carrier,blue];
const dispatch=(rows)=>run(fixture(rows));
test('B losses: lighter home before heavier supporter, otherwise external and earlier first',()=>{
  const enemy=['E','blue','battlecruiser','D5','E5',1];
  const home=['H','red','cruiser','E5'];
  const u=['U','red','cruiser','D4','+H',9];
  const a=dispatch([home,u,enemy]);
  assert.deepEqual(a.lossesBySide.red,['U']);
  const b=dispatch([home,['P','red','carrier','F6','+H',8],enemy]);
  assert.deepEqual(b.lossesBySide.red,['H']);assert(!b.board.some(t=>t.cell==='E5'));
  const c=dispatch([['H','red','carrier','E5'],u,enemy,['V','red','cruiser','F4','+H',4]]);
  assert.deepEqual(c.lossesBySide.red,['V']);
});
test('Occupancy by lightest survivor, then queue number. Wing expires without transfer',()=>{
  const a=['A','red','battlecruiser','B1','B2',7];
  const b=['B','red','battlecruiser','B3','B2',2];
  const first=rows=>dispatch([...rows,blue]).rights[0].unit;
  assert.deepEqual(first([a,b]),['HULL','B']);
  assert.deepEqual(first([a,b,['C','red','corvette','C2','B2',10]]),['HULL','C']);
  const r=dispatch([carrier,blue,a,['W','red','airwing',null,'B2',8]]);
  assert.equal(r.rights[0].unit[0],'WING');
  assert(!r.board.some(b=>b.cell==='B2'));
});
test('Commitment and DAG — never replay death, no remote support from the dead',()=>{
  for(const t of [ordinary.relay,ordinary.chain,challenge.volley,polygon.tree,polygon.carrierDuel,ordinary.afterLaunch]) {
    const r=run(fixture(t.rows,t.prior)),dead=new Set();
    for(const [i,e] of r.events.entries()) {
      assert.equal(e.eventId,i+1);
      assert(i===0||e.dependsOn.length>0);
      assert(e.dependsOn.every(d=>d>0&&d<=i));
      for(const [k,v] of Object.entries(e.payload)) if(k.endsWith('EventId')&&v!==null) assert(Number.isInteger(v)&&v<=i);
      const u=JSON.stringify(e.payload.unit);
      if(['UNIT_PARTICIPATED','UNIT_DESTROYED','UNIT_PLACED','CONTRIBUTION_APPLIED'].includes(e.type)) assert(!dead.has(u));
      if(e.type==='UNIT_DESTROYED') dead.add(u);
    }
    assert.equal(dead.size,r.losses.length);
  }
  assert.equal(dispatch(ordinary.relay.rows).skippedSupports[0].unit[1],'T');
});
test('Exact deterministic protocol and immutable inputs, including queue gaps',()=>{
  const t=fixture(polygon.carrierDuel.rows),copy=structuredClone(t);
  const a=run(t);assert.deepEqual(t,copy);
  t.board.reverse();t.hulls.reverse();t.orders.red.reverse();
  assert.deepEqual(run(t),a);
  assert.equal(a.events.filter(e=>e.type==='WING_LAUNCHED').length,2);
  assert.equal(a.events.filter(e=>e.type==='WING_REMOVED').length,2);
});
test('Validator rejects malformed snapshots and never mutates a rejected draft',()=>{
  const t=fixture([['P','red','carrier','A1','B1',4],blue,['W','red','airwing',null,'J10',2]]);
  for(const edit of [
    x=>x.size=9,x=>x.canonVersion='D',x=>x.rules.includeActivation=false,x=>x.rules.allowWingInDominium=false,
    x=>x.wegoId='',x=>x.hulls.pop(),x=>x.hulls[0].type='frigate',x=>x.hulls[0].side='blue',
    x=>x.hulls[0].id='X',x=>x.hulls[0].alive=false,x=>x.hulls[2].alive=true,x=>x.board[0].cell='J10',
    x=>x.board[1].cell='K1',x=>x.orders.red[0].kind='ATTACK',x=>x.orders.red[0].to='C1',
    x=>x.orders.red[0].shipId='X',x=>x.orders.red[0].shipId=x.hulls[2].id,
    x=>x.orders.red.push(x.orders.red[0]),x=>x.orders.red[0].sequence=2,x=>x.orders.red[0].sequence=-2,
    x=>x.queue.red.reverse(),x=>x.queue.red[0].sourceId='X',x=>x.queue.red.pop(),
    x=>x.wings.red.spent=true,x=>x.wings.red.carrierId='X',x=>x.wings.red.order.to='A11',
    x=>x.dominium.count=1,x=>x.dominium={active:true,count:1,holder:'red'},
    x=>x.history=[['bogus',2]],x=>x.history=[['[]',1]],x=>x.history=[['[]',3]]
  ]) {
    const v=structuredClone(t);edit(v);const before=structuredClone(v);
    assert.equal(resolveWego(v).ok,false,String(edit));assert.deepEqual(v,before);
  }
  assert(!resolveWego(fixture([carrier])).ok);
  assert(!resolveWego(fixture([['B','red','battlecruiser','B1','B4',1],['C','red','corvette','B2'],blue])).ok);
  assert(!resolveWego(fixture([['S','red','corvette','B2','+P',1],['P','red','carrier','A1','A2',2],blue])).ok);
  assert(!resolveWego(fixture([['P','red','carrier','A1','+U',1],['U','red','cruiser','B2','+P',2],blue])).ok);
});
test('DOMINIUM starts immediately, permits a launch, clears series and precedes repetition',()=>{
  const r=dispatch([['P','red','carrier','E5'],blue]);
  assert.deepEqual(r.dominium,{active:true,count:1,holder:'red'});assert(r.wings.red.availableNext);
  const t=fixture([['P','red','carrier','E5'],blue,['W','red','airwing',null,'A1',1]],r.dominium);
  t.history=r.history;
  const win=run(t);assert(win.wings.red.spent);assert.equal(win.outcome.reason,'DOMINIUM');
  assert.deepEqual(win.history,r.history);assert(!win.repetition.registered);
  const reset=run(fixture([['P','red','carrier','E5','D5',1],blue],r.dominium));
  assert.deepEqual(reset.dominium,{active:true,count:0,holder:null});
  const kill=run(fixture([['P','red','carrier','E5','F5',1],['X','blue','corvette','F5']],r.dominium));
  assert.equal(kill.outcome.reason,'elimination');
});
test('P8 counts post-WEGO only, includes spent wings, counts nonconsecutive occurrences',()=>{
  const t=fixture(quiet);
  let r=run(t);assert.equal(r.repetition.occurrence,1);
  const other=dispatch([['P','red','carrier','B1'],blue]);
  t.history=[...r.history,...other.history];t.dominium=r.dominium;
  const second=run(t);assert.equal(second.repetition.occurrence,2);
  const later=fixture(quiet,t.dominium,['red']);later.history=second.history;
  assert.equal(run(later).repetition.occurrence,1);
  t.history=second.history;
  assert.deepEqual(run(t).outcome,{next:'END',winner:'draw',reason:'threefold'});
  t.history.push(t.history[0]);assert(!resolveWego(t).ok);
});
test('Transactional editor: cycles, replacement at full L2, atomic drops and gap preservation',()=>{
  const g=new OD.Game();g.state='PLANNING_RED';
  g.confirmed=['carrier','battlecruiser','battleship','cruiser'].map((type,i)=>({
    id:'red:'+type,type,side:'red',x:i%2,y:Math.floor(i/2)}));
  const [a,b,c,d]=g.ships;
  assert(g.order(a,b,true));assert(g.order(b,c,true)===false);
  assert(g.order(c,a,true));assert(!g.order(b,a,true));
  assert(g.orderWing(a,d));
  const before=[...g.plans.orders];
  assert(!g.order(d,a,true));assert.deepEqual([...g.plans.orders],before);
  assert(g.orderWing(a,b));assert.equal(g.plans.wing.sequence,4);
  assert(g.order(b,{x:2,y:0}));assert.equal(g.initiatives,3);
  assert.equal(g.plans.orders.get('B1').sequence,5);
  assert(!g.plans.orders.has('A1'));
  const chain=[{shipId:'A',targetId:'B'},{shipId:'B',targetId:'C'},{shipId:'C',targetId:'A'}].map(o=>({...o,kind:'SUPPORT'}));
  assert.equal(OD.command.planError(chain,null),'SUPPORT_CYCLE');
});
function session() {
  const g=new OD.Game();
  for(const x of [0,8]) {
    let n=0;
    for(const [type,count] of Object.entries(g.roster)) for(let j=0;j<count;j++,n++)
      assert(g.place(type,{x:x+n%2,y:Math.floor(n/2)}));
    g.confirm();if(!x)g.accept();
  }
  const at=(x,y)=>OD.board.shipAt(g.ships,{x,y});
  assert(g.order(at(1,6),at(8,6)));assert(g.orderWing(at(1,7),at(8,6)));
  g.confirm();g.accept();g.confirm();
  return g;
}
test('Single atomic receipt, stale and foreign tokens, no second spend or repeated tally',()=>{
  const g=session(),token=g.battleInput();
  assert.equal(g.resolveBattle(session().battleInput()),null);
  const r=g.resolveBattle(token);
  assert(r&&Object.isFrozen(r.events[0].payload));assert.equal(r.wings.red.spent,true);
  assert.equal(g.ships.length,31);assert.equal(g.fleet.filter(t=>t.lost).length,1);
  assert(!g.order(g.ships[0],g.ships[1]));
  g.confirm();assert.equal(g.resolveBattle(token),r);assert.equal(g.resolveBattle(),r);
  assert.equal(r.history.length,1);assert.equal(r.repetition.occurrence,1);
});
test('Technical failure preserves locked positions, orders and resources for diagnosis',()=>{
  const g=session(),token=g.battleInput(),core=OD.battle;
  try {
    OD.battle={resolveWego(){throw Error('interrupted');}};
    assert.equal(g.resolveBattle(),null);assert(g.diagnostic.error);assert.equal(g.battleInput(),token);
    assert.equal(g.state,'WEGO_READY');assert.equal(g.ships.length,32);assert.equal(token.wings.red.status,'reserved');
  } finally {OD.battle=core;}
  assert(g.resolveBattle(token));assert.equal(g.diagnostic,null);
});
