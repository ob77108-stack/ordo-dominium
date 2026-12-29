'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {OD}=require('./battle-fixtures.cjs');
Function('OD',['demo','timeline','player','camera','renderer'].map(name=>
  fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8')).join('\n'))(OD);
const at=(g,cell)=>OD.board.shipAt(g.ships,OD.command.point(cell));
const sites=ships=>ships.filter(s=>s.type!=='airwing').map(s=>[s.id,OD.board.label(s)]).sort();
function deploy(g=new OD.Game()) {
  for(const x of [0,9]) {
    let i=0;
    for(const [type,n] of Object.entries(g.roster)) for(let j=0;j<n;j++,i++)
      assert(g.place(type,{x:i<8?x:x===0?1:8,y:i%8}));
    g.confirm();if(!x)g.accept();
  }
  assert.equal(g.round,1);
  return g;
}

// Orders are given through the editor. Only the player's clock is advanced.
function play(g,red=[],blue=[],previous=null) {
  const prior=g.visibleDominium;
  const before=sites(g.ships),number=g.round;
  for(const side of OD.sides) {
    const orders=side==='red'?red:blue;
    assert.equal(g.commander,side);
    assert.equal(g.initiatives,0);
    assert.equal(g.battleInput(),null);
    assert.equal(g.result,null);
    for(const [from,to,mode] of orders) {
      const ship=at(g,from),cell=OD.command.point(to);
      assert(mode==='wing'?g.orderWing(ship,cell):g.order(ship,cell,mode==='support'),from+' → '+to);
    }
    assert.equal(g.visibleDominium,prior);
    assert.equal(g.initiatives,orders.length);
    g.confirm();g.confirm();
    assert.equal(g.initiatives,0);
    if(side==='red') {
      assert(g.handingOver);
      assert.equal(g.visibleDominium,null);
      assert.equal(g.activeWing,null);
      assert.deepEqual(g.ships,[]);
      g.accept();
    }
  }
  const token=g.battleInput();
  if(previous) assert.equal(g.resolveBattle(previous.token),null);
  const r=g.resolveBattle(token);
  assert(r,g.diagnostic?.error?.message);
  assert.equal(r.wegoId,String(number));
  assert.equal(g.resolveBattle(token),r);
  const queue=r.events[0].payload.confirmedQueue;
  for(const side of OD.sides) {
    const orders=side==='red'?red:blue;
    assert.deepEqual(queue[side].map(o=>o.sequence),orders.map((_,i)=>i+1));
  }
  assert.deepEqual(g.visibleDominium,prior);
  const player=g.startVisual();
  assert.equal(g.phase,'WEGO');
  assert.equal(g.startVisual(),null);
  assert.equal(g.nextRound(),false);
  assert.deepEqual(sites(g.visual.ships),before);
  assert.equal(g.visual.fleet.filter(h=>h.lost).length,32-before.length);
  if(previous) g.finishVisual(Error('stale'),previous.player);
  if(!player.finished) g.finishVisual();
  assert.equal(g.state,'WEGO_PLAYING');
  for(let t=0;!player.finished&&t<300000;t+=125) {
    player.advance(t);
    assert.deepEqual(g.visibleDominium,prior);
  }
  assert(player.finished);
  assert.deepEqual(sites(player.frame.ships),r.board.map(b=>[b.id,b.cell]).sort());
  assert.equal(player.frame.effects.length,0);
  assert.equal(player.frame.fleet.filter(h=>h.lost).length,32-r.board.length);
  assert.equal(g.finishVisual(null,player),r.dominium.active&&!prior);
  assert(!g.finishVisual(null,player));
  assert.equal(g.visibleDominium,r.dominium.active?r.dominium:null);
  assert.equal(g.visual,null);
  assert.equal(g.diagnostic,null);
  assert.equal(g.resolveBattle(token),r);
  assert.equal(g.round,number);
  assert.deepEqual(sites(g.ships),sites(player.frame.ships));
  assert.equal(g.fleet.length,32);
  assert.equal(g.fleet.filter(h=>h.lost).length,32-g.ships.length);
  assert.equal(g.state,r.outcome.next==='END'?'GAME_ENDED':'BATTLE_RESULT');
  return {r,token,player};
}
function next(g) {
  const number=g.round,result=g.result;
  assert(g.nextRound(result));
  assert(!g.nextRound(result));
  assert.equal(g.round,number+1);
  assert.equal(g.commander,'red');
  assert.equal(g.result,null);
  assert.equal(g.initiatives,0);
  assert.equal(g.visual,null);
  assert.deepEqual(sites(g.ships),result.board.map(b=>[b.id,b.cell]).sort());
}
test('Continuous COMMAND · queues, fresh geometry, cumulative losses, wings and stale callbacks',()=>{
  const g=deploy(),attacker=at(g,'B5'),victim=at(g,'I5');
  const a=play(g,[['B5','I5'],['B8','I5','wing'],['B1','D2']],[['I6','B6']]);
  assert.deepEqual(a.r.liveCounts,{red:15,blue:14});
  next(g);
  assert.equal(at(g,'I5').id,attacker.id);
  assert(!g.order(attacker,OD.command.point('I4')));
  assert.equal(g.activeWing.status,'spent');
  assert(!g.orderWing(at(g,'B8'),OD.command.point('I4')));
  assert(!g.ships.some(s=>s.id===victim.id));
  const b=play(g,[['I5','I4'],['D2','F3'],['A6','B6']],[['I1','G2']],a);
  assert.deepEqual(b.r.liveCounts,{red:15,blue:13});
  assert.equal(b.r.wings.blue.availableNext,true);
  assert(!g.nextRound(a.r));
  next(g);
  const c=play(g,[],[['I8','E5','wing']],b);
  assert(c.r.wings.blue.spent&&c.r.wings.red.spent);
  assert.equal(c.r.history.length,3);
  assert.equal(c.r.board.length,28);
  assert.equal(at(g,'I4').id,attacker.id);
  next(g);
  assert.equal(g.resolveBattle(c.token),null);
});

// Prepared full-strength position, NOT a deployment. Twelve equal pairs
// fight in two rounds, a thirteenth pair brings both fleets to three.
function endgame(red=['E5','D6','D8'],blue=['F3','G6','E8']) {
  const g=deploy();
  const pairs=[...Array.from({length:8},(_,i)=>['A'+(i+1),'B'+(i+2)]),
    ['C1','E2'],['C3','E4'],['G1','H2'],['G3','H4'],['G9','H9']];
  const cells=[...pairs,[red[0],blue[0]],[red[1],blue[1]],[red[2],blue[2]]];
  g.confirmed=Object.freeze(g.ships.map((h,i)=>Object.freeze({...h,
    ...OD.command.point(cells[i%16][Number(h.side==='blue')])})));
  for(const i of [0,6]) {
    const {r}=play(g,pairs.slice(i,i+3),pairs.slice(i+3,i+6).map(([a,b])=>[b,a]));
    assert.equal(r.board.length,20-2*i);
    assert(!r.dominium.active);
    next(g);
  }
  return g;
}
function final(g,winner,reason) {
  const result=g.result;
  assert.deepEqual(result.outcome,{next:'END',winner,reason});
  assert.equal(g.state,'GAME_ENDED');
  assert(!g.ready&&!g.nextRound()&&!g.order(g.ships[0],{x:0,y:0}));
  g.confirm();g.accept();g.finishVisual();
  assert.equal(g.state,'GAME_ENDED');
  assert.equal(g.result,result);
  assert.equal(g.startVisual(),null);
  assert.equal(result.repetition.registered,reason==='threefold');
  assert(!g.newGame({}));
  const fresh=g.newGame();
  assert.equal(fresh.state,'DEPLOYMENT_RED');
  assert.equal(fresh.round,0);
  assert.equal(fresh.result,null);
  assert.equal(fresh.dominium,null);
  assert.equal(fresh.visibleDominium,null);
  assert.equal(fresh.fleet.length,0);
  assert.equal(fresh.initiatives,0);
  assert.equal(fresh.remaining('corvette'),8);
  const first=play(deploy(fresh)).r;
  assert.equal(first.history.length,1);
  assert.equal(first.repetition.occurrence,1);
  assert.equal(first.board.length,32);
  assert(OD.sides.every(s=>first.wings[s].availableNext));
}
const activate=[['G9','H9']];
test('DOMINIUM · activation counts, wing allowed, empty sector flight leaves control with red',()=>{
  const g=endgame();
  play(g,activate);
  assert.deepEqual(g.dominium,{active:true,holder:'red',count:1});
  assert.equal(g.result.repetition.occurrence,1);
  next(g);
  assert.equal(g.dominium.count,1);
  play(g,[],[['E8','F6','wing']]);
  assert(g.result.wings.blue.spent);
  assert.equal(g.dominium.count,2);
  assert.equal(g.result.history.length,3);
  final(g,'red','DOMINIUM');
});
test('DOMINIUM · tied sector interrupts, control changes, blue wins after two phases',()=>{
  const g=endgame();
  play(g,activate);next(g);
  play(g,[],[['F3','F5']]);
  assert.deepEqual(g.dominium,{active:true,holder:null,count:0});
  next(g);
  play(g,[],[['F5','F3']]);
  assert.equal(g.dominium.holder,'red');
  assert.equal(g.result.repetition.occurrence,2);
  next(g);
  play(g,[['E5','D5']],[['F3','F5']]);
  assert.deepEqual(g.dominium,{active:true,holder:'blue',count:1});
  next(g);
  play(g);
  assert.equal(g.dominium.count,2);
  final(g,'blue','DOMINIUM');
});
for(const winner of ['red','blue','draw']) {
  test('Elimination before sector credit · '+winner,()=>{
    const g=endgame(['F8','D6','E5'],['F9','G6','D5']);
    play(g,[...activate,['F8','F9'],['D6','G6']]);
    assert.deepEqual(g.result.liveCounts,{red:1,blue:1});
    assert.equal(g.dominium.holder,'red');
    next(g);
    const red=winner==='red'?[['E5','E5','wing']]:[];
    const blue=winner==='blue'?[['D5','E5'],['D5','E5','wing']]:[['D5','E5']];
    play(g,red,blue);
    assert.deepEqual(g.result.liveCounts,{red:Number(winner==='red'),blue:Number(winner==='blue')});
    assert.equal(g.dominium.count,1);
    assert(!g.result.events.some(e=>e.type==='DOMINIUM_EVALUATED'));
    final(g,winner,'elimination');
  });
}
test('A destroyed carrier cannot launch again and a confirmed sortie survives its loss',()=>{
  for(const launch of [true,false]) {
    const g=endgame();
    play(g,[...activate,['D8','E8'],...(launch?[['D8','J10','wing']]:[])]);
    assert.equal(g.result.wings.red.spent,launch);
    assert.equal(g.result.events.filter(e=>e.type==='WING_REMOVED').length,Number(launch));
    assert(!g.result.wings.blue.availableNext);
    assert(!g.ships.some(s=>s.type==='carrier'||s.type==='airwing'));
    next(g);
    assert.equal(g.activeWing.status,launch?'spent':'unavailable');
    const {r}=play(g,[['E5','D5']]);
    assert(!r.wings.blue.spent&&!r.wings.blue.availableNext);
    assert.equal(r.wings.red.spent,launch);
  }
});
test('Threefold · identical board, different spent flag, empty WEGO, no extra registrations',()=>{
  const g=deploy();
  assert(!g.newGame());
  assert(g.orderWing(at(g,'B8'),OD.command.point('E5')));
  g.cancelWing();
  const first=play(g);
  assert(first.r.wings.red.availableNext);
  assert.equal(first.player.timeline.duration,0);
  assert.equal(first.r.repetition.occurrence,1);
  next(g);
  const second=play(g,[['B8','C8','wing']]);
  assert.deepEqual(second.r.board,first.r.board);
  assert.notEqual(second.r.repetition.key,first.r.repetition.key);
  assert.equal(second.r.repetition.occurrence,1);
  for(const n of [2,3]) {
    next(g);
    const {r}=play(g);
    assert.equal(r.repetition.key,second.r.repetition.key);
    assert.equal(r.repetition.occurrence,n);
    assert.equal(r.history.length,2);
    assert.equal(r.events.filter(e=>e.type==='POSITION_REGISTERED').length,1);
  }
  assert.equal(g.round,4);
  final(g,'draw','threefold');
});
test('Sector follows the board transform and leaves all four cells selectable',()=>{
  const cam=new OD.Camera(),rects=[];
  cam.resize(1440,900,140,113);
  const ctx=new Proxy({strokeRect(...args){if(this.strokeStyle==='#D6B66E') rects.push(args);}},
    {get:(target,k)=>target[k]??(()=>{})});
  const scene={ships:[]};
  OD.render(ctx,cam,null,scene);
  assert.equal(rects.length,0);
  scene.visibleDominium={active:true,holder:null,count:0};
  for(const zoom of [1,3,7]) {
    cam.transform({x:720,y:450},{x:735,y:464},zoom);
    OD.render(ctx,cam,null,scene);
    const u=cam.unit;
    assert.deepEqual(rects.pop(),[4*u,4*u,2*u,2*u]);
    for(const x of [4,5]) for(const y of [4,5]) {
      const pos=cam.world({x:720+(x+.5-cam.x)*u,y:450+(y+.5-cam.y)*u});
      assert.deepEqual(OD.board.cell(pos.x,pos.y),{x,y});
    }
  }
});
test('Empty sector stays visible through Threefold and resets on restart',()=>{
  const g=endgame(['D5','D6','D8']);
  for(let i=0;i<3;i++) {
    play(g,i?[]:activate);
    assert.deepEqual(g.visibleDominium,{active:true,holder:null,count:0});
    if(i<2) next(g);
  }
  final(g,'draw','threefold');
});
test('Elimination from four hulls per fleet never reveals a sector',()=>{
  const g=endgame(['F8','D6','E5'],['F9','G6','D5']);
  play(g,[...activate,['F8','F9'],['D6','G6']],[['D5','E5']]);
  assert.equal(g.visibleDominium,null);
  final(g,'draw','elimination');
});
