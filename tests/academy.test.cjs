'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const OD=require('./intelligence-load.cjs')('intelligence-controller','academy');
const {lessons,create,check}=OD.academyLessons;
const at=(g,p)=>OD.board.shipAt(g.ships,OD.command.point(p));
function plan(g,orders) {
  for(const [a,b,k] of orders){
    const u=at(g,a),to=OD.command.point(b);
    assert.ok(k==='wing'?g.orderWing(u,to):g.order(u,to,k==='support'),a+b);
  }
}
function attempt(id,...orders){
  const g=create(id);
  plan(g,orders);
  const {ok,player}=check(id,g);
  if(player) {
    for(let ms=0;!player.finished;ms+=125) player.advance(ms);
    g.finishVisual();
    assert.ok(['BATTLE_RESULT','GAME_ENDED'].includes(g.state));
  }
  return ok;
}
test('Academy · independent sessions and deployment',()=>{
  assert.equal(lessons.length,11);
  const g=create(2);
  assert(!g.place('corvette',{x:2,y:4}));
  assert(!check(2,g).ok);
  for(const x of [0,1]) assert(g.place('corvette',{x,y:4}));
  assert(check(2,g).ok);
  assert.equal(create(2).ships.length,0);
  assert.equal(create(11).ships.length,32);
});
test('Academy · maneuver accepts all three corvette actions and rejects a vertical move',()=>{
  for(const move of [['D5','C5'],['D5','E5'],['D5','E4'],['D5','C4','support']])assert(attempt(3,move));
  const g=create(3);
  assert(!g.order(at(g,'D5'),OD.command.point('D4')));
  assert(!check(3,g).ok);
});
test('Academy · initiative edits and validation',()=>{
  const g=create(4);
  plan(g,[['B1','D2'],['B2','D3'],['B5','D5']]);
  assert(check(4,g).ok);
  plan(g,[['B5','C5'],['B5','B5']]);
  assert(!check(4,g).ok);
});
test('Academy · P18 concentration, defense, wing and simultaneous evacuation',()=>{
  for(let n=5;n<=8;n++) assert(!attempt(n));
  assert(attempt(5,['B5','I5'],['G7','I5']));
  assert(attempt(5,['B5','I5'],['B8','I5','wing']));
  for(const ship of ['A4','A6']) assert(attempt(6,[ship,'B5','support']));
  assert(!attempt(7,['B8','I5','wing']));
  assert(attempt(7,['B8','I5','wing'],['B5','I5']));
  for(const to of ['C5','H5','I5']) assert(attempt(8,['B5',to]));
});
test('Academy · DOMINIUM and repetition are decided by the game receipt',()=>{
  assert(!attempt(9));assert(attempt(9,['D6','E6']));assert(attempt(9,['D6','F6']));
  assert(attempt(10));assert(!attempt(10,['B1','D2']));
});
