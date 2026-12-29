'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {OD}=require('./battle-fixtures.cjs');
Function('OD',fs.readFileSync(path.join(__dirname,'../js/command-menu.js'),'utf8'))(OD);

function setup(options) {
  const g=new OD.Game(options);
  for(const x of [0,9]) {
    let i=0;
    for(const [type,n] of Object.entries(g.roster)) for(let j=0;j<n;j++,i++)
      assert(g.place(type,{x:i<8?x:x===0?1:8,y:i%8}));
    g.confirm();if(!x)g.accept();
  }
  return {g,at:name=>OD.board.shipAt(g.ships,OD.command.point(name))};
}
const state=g=>JSON.stringify([[...g.plans.orders],g.plans.wing,g.activeWing,g.initiatives,g.rejection]);

test('Preview of a replacement with two incoming supports leaves all three intact',()=>{
  const {g,at}=setup();
  const ship=at('B5');
  for(const ally of ['A4','A6']) assert(g.order(at(ally),ship,true));
  assert(g.order(ship,at('B6'),true));
  const before=state(g);
  for(const [to,kind] of [['I5','ATTACK'],['D5','MOVE']]) {
    const view=g.previewOrder(ship,OD.command.point(to));
    assert.deepEqual(view.drops,['A4','A6']);
    assert.equal(view.kind,kind);
    assert.equal(view.prior.sequence,3);
    assert.equal(view.after,1);
    assert.equal(state(g),before);
  }
  assert(g.order(ship,at('I5')));
  assert.equal(g.initiatives,1);
  assert.equal(g.plans.orders.get('B5').sequence,4);
  assert(g.previewOrder(ship,at('I5')).same);
  assert(g.order(ship,at('I5')));
  assert.equal(g.plans.orders.get('B5').sequence,4);
  assert.equal(g.previewOrder(ship,ship).after,0);
  assert(g.order(ship,ship));
  assert.equal(g.initiatives,0);
});
test('COMMAND distinguishes DAG errors, geometry, budget and unavailable wing',()=>{
  const {g,at}=setup({spentWings:['red']});
  assert(g.order(at('B5'),at('B6'),true));
  assert.equal(g.previewOrder(at('B6'),at('B5'),true).error,'SUPPORT_CYCLE');
  assert(g.order(at('B5'),at('I5')));
  assert.equal(g.previewOrder(at('A4'),at('B5'),true).error,'SUPPORT_MOVING');
  assert(g.order(at('B6'),at('I6')));
  assert(g.order(at('B7'),at('I7')));
  const before=state(g);
  assert.equal(g.previewOrder(at('B1'),OD.command.point('D2')).error,'L2');
  assert.equal(g.previewOrder(at('B1'),OD.command.point('D1')).error,'TARGET');
  assert.equal(g.previewWing(at('B8'),at('I7')).error,'AIR_RESOURCE');
  assert.equal(state(g),before);
});
test('Air and hull previews at 3/3 preserve both channels, handover seals the plan',()=>{
  const {g,at}=setup();
  const c=at('B8'),ship=at('B5');
  assert(g.orderWing(c,at('I7')));
  assert(g.order(c,OD.command.point('C8')));
  assert(g.order(at('A4'),ship,true));
  const before=state(g);
  assert.equal(g.previewWing(c,ship).after,3);
  assert.equal(g.previewOrder(c,at('B7'),true).after,3);
  assert.deepEqual(g.previewOrder(ship,at('I5')).drops,['A4']);
  assert.equal(g.previewOrder(ship,at('I5')).after,3);
  assert.equal(state(g),before);
  assert(g.order(ship,at('I5')));
  assert.equal(g.plans.wing.sequence,1);
  assert.equal(g.plans.orders.get('B8').sequence,2);
  g.confirm();
  assert.equal(g.initiatives,0);
  assert(!g.activeWing);
  g.accept();
  assert(g.previewOrder(ship,ship).error);
  assert(g.previewWing(c,ship).error);
  g.confirm();assert(g.resolveBattle());
  assert.equal(g.state,'WEGO_CALCULATED');
  assert(!g.order(ship,ship));
  assert(!g.orderWing(c,ship));
});
test('Popup remains in CSS viewport at corners, edges, and intermediate zoom levels',()=>{
  for(const [w,h] of [[320,568],[667,375],[1440,900]]) {
    for(let zoom=1;zoom<=12;zoom++) for(const x of [0,w/2,w]) for(const y of [0,h/2,h]) {
      const unit=25*zoom,target={x:4,y:4};
      const camera={w,h,unit,x:4.5+(w/2-x)/unit,y:4.5+(h/2-y)/unit};
      const r=OD.commandMenuPosition(camera,{x:2,y:4},target,226,240,[]);
      assert(r.x>=0&&r.y>=0&&r.x+226<=w&&r.y+240<=h);
      assert(x<r.x||x>r.x+226||y<r.y||y>r.y+240);
    }
  }
});
