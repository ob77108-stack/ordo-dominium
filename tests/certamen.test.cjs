'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const OD=require('./intelligence-load.cjs')('intelligence-controller');
const I=OD.intelligence,core=OD.primusCore(),{point,bySide}=OD.command;
const {Lab}=require('../experiments/intelligence/load.cjs');
const pairs=[...Array.from({length:8},(_,i)=>['A'+(i+1),'B'+(i+2)]),
  ['C1','E2'],['C3','E4'],['G1','H2'],['G3','H4'],['G9','H9']];
function prepare(cells) {
  const fleets=bySide(side=>{
    const d=new OD.Deployment();
    d.state='DEPLOYMENT_'+side.toUpperCase();
    let i=0;
    for(const [type,n] of Object.entries(d.roster)) for(let j=0;j<n;j++,i++)
      d.place(type,{x:side==='red'?Number(i>=8):9-Number(i>=8),y:i%8});
    return d.draft;
  });
  const b=Lab.reveal(fleets);
  // Match Hot-seat's historical carrier IDs for exact event-by-event comparison.
  for(const h of [...b.board,...b.hulls]) h.id=h.id.replace('carrier0','carrier');
  if(cells) b.board.forEach((h,i)=>h.cell=cells[i%16][Number(i>=16)]);
  return {fleets,b};
}
function write(g,orders) {
  for(const [from,to,mode] of orders) {
    const ship=OD.board.shipAt(g.ships,point(from));
    assert.ok(mode==='wing'?g.orderWing(ship,point(to)):g.order(ship,point(to),mode==='support'),from+' '+to);
  }
  g.confirm();
}
function control(view,orders) {
  const actions=Lab.actions(view,view.side);
  return orders.map(([from,to,mode])=>{
    const shipId=view.board.find(h=>h.cell===from).id;
    const a=actions.find(a=>a.shipId===shipId&&a.to===to&&(mode==='wing')===Lab.wing(a)&&
      (mode==='support')===(a.kind==='SUPPORT'));
    assert.ok(a,from+' '+to);
    return a;
  });
}
function play(g) {
  const token=g.battleInput(),r=g.resolveBattle();
  assert.ok(r,g.diagnostic?.error);
  assert.equal(g.resolveBattle(token),r);
  const player=g.startVisual();
  assert.ok(!g.nextRound());
  for(let t=0;!player.finished&&t<=300000;t+=125) player.advance(t);
  assert.ok(player.finished);
  g.finishVisual();
  return {r,timeline:player.timeline,frame:player.frame};
}
async function match(human,cells,rounds) {
  const {fleets,b}=prepare(cells);
  const hot=new OD.Game();
  for(const side of OD.sides) {
    hot.draft=fleets[side].slice();hot.confirm();if(hot.handingOver) hot.accept();
  }
  let calls=0;
  const computer=new OD.Computer(human,'Commander',81,({view})=>{
    calls++;
    return control(view,rounds[view.round-1][Number(view.side==='blue')]||[]);
  });
  computer.reveal=()=>b;
  const solo=new OD.Game({computer});
  solo.draft=fleets[human].slice();solo.confirm();
  hot.confirmed=solo.confirmed;
  let previous=null,boundary=b;
  for(const [red=[],blue=[]] of rounds) {
    if(previous) {
      assert.ok(solo.nextRound()&&hot.nextRound());
      assert.equal(solo.resolveBattle(previous),null);
      assert.ok(!solo.nextRound());
    }
    write(hot,red);hot.accept();write(hot,blue);
    write(solo,human==='red'?red:blue);
    await new Promise(r=>setImmediate(r));
    assert.equal(solo.computerError,null);
    previous=solo.battleInput();
    const plans=bySide(side=>control(Lab.observe(boundary,side),side==='red'?red:blue));
    const direct=Lab.snapshot(boundary,plans);
    // Timeline tracks follow the input board array. Match the application's
    // stable rendering order, including after P18 sorted the prior receipt.
    direct.board=previous.ships.map(h=>direct.board.find(p=>p.id===h.id));
    const expected=OD.battle.resolveWego(direct).result;
    const a=play(solo),b2=play(hot);
    assert.deepEqual(a,b2);
    assert.deepEqual(a.r,expected);
    assert.deepEqual(a.timeline,OD.visualTimeline.compile(direct,expected));
    if(expected.outcome.next!=='END') boundary=Lab.advance(expected);
  }
  assert.equal(calls,rounds.length);
  if(solo.state==='GAME_ENDED') {
    assert.ok(!solo.nextRound());
    assert.equal(solo.newGame().round,0);
  }
  return solo.result;
}
const reduce=[0,6].map(i=>[pairs.slice(i,i+3),pairs.slice(i+3,i+6).map(([a,b])=>[b,a])]);
const end=[...pairs,['E5','F3'],['D6','G6'],['D8','E8']];
const activate=[['G9','H9']];
for(const human of OD.sides) {
  test('P18 / solo / Hot-seat · support chain, joint attack, aviation · '+human,async()=>{
    await match(human,null,[[[['A4','B5','support'],['B5','B6','support']]],
      [[['B5','I5'],['B8','I5','wing']],[['I8','B5','wing']]]]);
  });
  test('DOMINIUM activation and victory · '+human,async()=>{
    const r=await match(human,end,[...reduce,[activate],[[],[['E8','F6','wing']]]]);
    assert.deepEqual(r.outcome,{winner:'red',reason:'DOMINIUM',next:'END'});
  });
}
test('Both carriers destroyed after sortie',async()=>{
  const r=await match('blue',end,[...reduce,[[...activate,['D8','E8'],['D8','J10','wing']]]]);
  assert.ok(r.wings.red.spent&&!r.wings.blue.availableNext);
});
for(const winner of ['red','blue','draw']) test('Elimination · '+winner,async()=>{
  const cells=[...pairs,['F8','F9'],['D6','G6'],['E5','D5']];
  const red=winner==='red'?[['E5','E5','wing']]:[];
  const blue=winner==='blue'?[['D5','E5'],['D5','E5','wing']]:[['D5','E5']];
  const r=await match('red',cells,[...reduce,[[...activate,['F8','F9'],['D6','G6']]],[red,blue]]);
  assert.deepEqual(r.outcome,{winner,reason:'elimination',next:'END'});
});
test('Empty legal plan, Threefold and restart',async()=>{
  const r=await match('blue',null,[[],[],[]]);
  assert.equal(r.outcome.reason,'threefold');
});
for(const human of OD.sides) test('Complete deployment to END · '+human,async()=>{
  const seed=human==='red'?181:235;
  const computer=new OD.Computer(human,'Cadet',seed,job=>core.decide(job.view,job.options).plan);
  const g=new OD.Game({computer});
  const fleet=I.deployment(human,seed+1);
  fleet.forEach(h=>assert.ok(g.place(h.type,h)));
  let boundary=I.reveal(fleet,I.deployment(computer.side,seed));
  g.confirm();
  for(let i=1;i<=128;i++) {
    assert.equal(g.commander,human);
    const job=I.request(boundary,human,1,i,'Cadet',seed+i);
    const plan=core.decide(job.view,job.options).plan;
    write(g,plan.map(a=>[boundary.board.find(h=>h.id===a.shipId).cell,a.to,
      Lab.wing(a)?'wing':a.kind==='SUPPORT'?'support':null]));
    await new Promise(r=>setImmediate(r));
    assert.equal(g.computerError,null);
    const {r}=play(g);
    if(g.state==='GAME_ENDED') {
      console.log({human,seed,rounds:i,...r.outcome});
      return;
    }
    boundary=I.advance(r);
    assert.ok(g.nextRound());
  }
  assert.fail('control game did not finish');
});
