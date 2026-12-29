'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const OD=vm.runInNewContext(['config','board','movement','command','plans','deployment','game']
  .map(name=>fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8')).join('\n')+'\nOD');

function deploy(options) {
  const game=new OD.Game(options);
  for(const x of [0,8]) {
    let i=0;
    for(const [type,count] of Object.entries(game.roster)) {
      for(let j=0;j<count;j++,i++) assert(game.place(type,{x:x+i%2,y:Math.floor(i/2)}));
    }
    game.confirm();
    if(!x) game.accept();
  }
  assert.equal(game.state,'PLANNING_RED');
  assert.equal(game.ships.length,32);
  return game;
}

test('empty plans, one-way handover and ready state',()=>{
  const game=deploy(),ships=game.ships;
  assert(game.ready);
  game.confirm();
  assert.equal(game.state,'COMMAND_HANDOVER');
  assert.equal(game.ships.length,0);
  assert(!game.ready);
  assert.equal(game.battleInput(),null);
  game.confirm();
  assert.equal(game.state,'COMMAND_HANDOVER');
  game.accept();
  assert.equal(game.state,'PLANNING_BLUE');
  assert.equal(game.ships,ships);
  assert(game.ready);
  game.confirm();
  game.accept();
  game.confirm();
  assert.equal(game.state,'WEGO_READY');
  assert(!game.ready);
  const {red,blue}=game.battleInput().orders;
  assert.notEqual(red,blue);
  assert.equal(red.length+blue.length,0);
});

test('partial plans stay private, independent and immutable',()=>{
  const game=deploy();
  const ships=game.ships,initial=JSON.stringify(ships);
  const at=(x,y)=>OD.board.shipAt(ships,{x,y});
  const red=at(1,6),blue=at(8,6),shared={x:3,y:6};
  assert(!game.order(blue,shared));
  assert(game.order(red,blue));
  assert(!game.order(red,{x:9,y:6}));
  assert.equal(game.plans.orders.get('B7').to.x,8);
  assert(game.order(red,shared));
  assert(game.order(at(1,5),{x:2,y:6}));
  assert(game.order(at(1,4),{x:2,y:6}));
  assert.equal(game.plans.orders.size,3);
  assert(game.order(at(1,4),at(1,4)));
  const stale=game.plans.orders.get('B7');
  game.confirm();
  stale.to.x=0;
  assert.equal(game.plans.orders.size,0);
  assert(!game.order(red,red));
  assert.equal(game.battleInput(),null);
  game.accept();
  assert.equal(game.plans.orders.size,0);
  assert.equal(game.targetsFor(red).length,0);
  assert(!game.order(red,red));
  assert(game.order(blue,shared));
  game.confirm();
  assert.equal(game.plans.orders.size,0);
  assert(!game.order(blue,blue));
  const result=game.battleInput();
  assert.equal(result.orders.red.length,2);
  assert.equal(result.orders.blue.length,1);
  assert.equal(result.orders.red[0].to.x,3);
  assert.equal(result.orders.blue[0].side,'blue');
  for(const side of ['red','blue']) {
    const orders=result.orders[side];
    assert(Object.isFrozen(orders) && Object.isFrozen(orders[0]) && Object.isFrozen(orders[0].to));
    assert.throws(()=>{orders[0].to.x=1},TypeError);
  }
  assert(Object.isFrozen(result.orders));
  assert.equal(JSON.stringify(game.ships),initial);
});

test('both wings can target every cell independently and reserve only on confirmation',()=>{
  const game=deploy(),ships=game.ships;
  const initial=JSON.stringify(ships);
  for(const side of ['red','blue']) {
    const carrier=ships.find(s=>s.side===side && s.type==='carrier');
    const other=ships.find(s=>s.side!==side && s.type==='carrier');
    const move=game.targetsFor(carrier)[0];
    assert(game.order(carrier,move));
    assert(!game.orderWing(other,move));
    assert(!game.orderWing(ships[0],move));
    for(let x=0;x<10;x++) for(let y=0;y<10;y++) {
      assert(game.orderWing(carrier,{x,y}));
      assert.equal(game.plans.wing.to.x,x);
      assert.equal(game.plans.wing.to.y,y);
      assert.equal(game.activeWing.status,'available');
    }
    assert(!game.orderWing(carrier,{x:-1,y:0}));
    assert(!game.orderWing(carrier,{x:10,y:2}));
    game.cancelWing();
    assert.equal(game.plans.wing,null);
    assert.equal(game.plans.orders.size,1);
    assert(game.orderWing(carrier,other));
    assert(game.order(carrier,carrier));
    assert(game.plans.wing);
    assert(game.order(carrier,move));
    game.confirm();
    assert.equal(game.plans.wing,null);
    assert.equal(game.activeWing,null);
    assert(!game.orderWing(carrier,move));
    if(side==='red') {
      assert.equal(game.battleInput(),null);
      game.accept();
      assert.equal(game.activeWing.status,'available');
    }
  }
  const {wings,orders}=game.battleInput();
  for(const side of ['red','blue']) {
    const wing=wings[side];
    assert.equal(wing.status,'reserved');
    assert.equal(wing.order.side,side);
    assert.equal(wing.order.carrierId,side+':carrier');
    assert(Object.isFrozen(wing.order.to) && Object.isFrozen(wing.order));
    assert.equal(orders[side].length,1);
  }
  assert.equal(JSON.stringify(game.ships),initial);
});

test('spent wing cannot be used again, carrier orders remain available',()=>{
  const game=deploy({spentWings:['red']});
  const carrier=game.ships.find(s=>s.type==='carrier' && s.side==='red');
  assert.equal(game.activeWing.status,'spent');
  assert(!game.canPlanWing(carrier));
  assert(!game.orderWing(carrier,{x:9,y:9}));
  assert(game.order(carrier,game.targetsFor(carrier)[0]));
  game.confirm();
  game.accept();
  game.confirm();
  const {wings}=game.battleInput();
  assert.equal(wings.red.status,'spent');
  assert.equal(wings.blue.status,'available');
  assert.equal(wings.blue.order,null);
});

function formation(...positions) {
  const game=new OD.Game();
  game.state='PLANNING_RED';
  game.confirmed=Object.freeze(positions.map(([x,y,type='battleship',side='red'],i)=>
    Object.freeze({x,y,type,side,id:side+':'+(type==='carrier'?'carrier':i)})));
  return game;
}

for(const [type,dx,dy] of [
  ['corvette',1,1],['carrier',1,0],['frigate',2,1],['cruiser',3,3],
  ['battlecruiser',0,3],['battleship',3,0]
]) {
  test(type+' — support geometry, allegiance, identity and obstruction',()=>{
    for(const side of ['red','blue']) {
      const game=formation([4,4,type],[4+dx,4+dy,'battleship',side],[6,7]);
      const [source,target,invalid]=game.ships;
      assert(!game.order(source,source,true));
      assert(!game.order(source,invalid,true));
      assert.equal(game.order(source,target,true),side==='red');
      if(side==='red') {
        const order=game.plans.orders.get('E5');
        assert.equal(order.kind,'SUPPORT');
        assert.equal(order.shipId,source.id);
        assert.equal(order.targetId,target.id);
        assert.equal(order.side,'red');
        assert.equal(order.sequence,1);
      }
    }
    for(const side of ['blue','red']) {
      const game=formation([4,4,type],[4+dx,4+dy],[4+Math.sign(dx),4+Math.sign(dy),'corvette',side]);
      if(Math.max(dx,dy)>1) assert.equal(game.order(game.ships[0],game.ships[1],true),type==='frigate');
    }
  });
}

test('corvette supports only diagonally, carrier supports in all eight directions',()=>{
  for(const type of ['corvette','carrier']) {
    const positions=[[4,4,type]];
    for(let x=3;x<=5;x++) for(let y=3;y<=5;y++) if(x!==4||y!==4) positions.push([x,y]);
    const game=formation(...positions);
    for(const target of game.ships.slice(1)) {
      assert.equal(game.order(game.ships[0],target,true),type==='carrier'||(target.x!==4&&target.y!==4));
    }
  }
});

for(const attack of [false,true]) test('incoming supports removed on '+(attack?'attack':'move'),()=>{
  const game=formation([1,1],[2,1],[3,1],[4,1],...(attack?[[2,4,'corvette','blue']]:[]));
  const [a,b,c,d]=game.ships;
  for(const [from,to] of [[a,b],[c,b],[d,c]]) assert(game.order(from,to,true));
  assert.equal(game.plans.orders.size,3);
  assert(game.order(b,{x:2,y:4}));
  assert.equal(game.plans.orders.size,2);
  assert.equal(game.plans.orders.get('C2').kind,attack?'ATTACK':'MOVE');
  assert.equal(game.plans.orders.get('E2').targetId,c.id);
  assert(!game.order(a,b,true));
  assert(!game.order(c,b,true));
  assert(game.order(b,b));
  assert.equal(game.plans.orders.size,1);
  assert(game.order(a,b,true));
  assert.equal(game.plans.orders.get('B2').sequence,5);
});

test('mixed sequence, replacement, cancellation, wing and independent immutable fleets',()=>{
  const game=formation([1,1,'carrier'],[2,1],[2,2],[9,9,'battleship','blue'],[8,9,'carrier','blue']);
  const [a,b,c,d,e]=game.ships;
  const orders=game.plans.orders;
  assert(game.orderWing(a,d));
  assert(game.orderWing(a,d));
  assert.equal(game.plans.wing.sequence,1);
  assert(game.order(a,b,true));
  const first=orders.get('B2');
  assert.equal(first.sequence,2);
  assert(!game.order(a,d,true));
  assert(!game.order(a,b));
  assert(game.order(a,b,true));
  assert.equal(orders.get('B2'),first);
  assert(game.order(c,{x:3,y:2}));
  assert(game.order(a,b,true));
  assert(!game.order(a,c,true));
  assert.equal(orders.get('B2'),first);
  assert(game.order(c,c));
  assert(game.order(a,c,true));
  assert.equal(orders.get('B2').sequence,4);
  assert(game.order(a,a));
  assert(game.order(a,c,true));
  assert.equal(orders.get('B2').sequence,5);
  assert(game.orderWing(a,b));
  assert.equal(game.plans.wing.sequence,6);
  game.confirm();
  game.accept();
  assert.equal(orders.size,0);
  assert(game.order(d,e,true));
  assert.equal(orders.get('J10').sequence,1);
  game.confirm();
  const result=game.battleInput();
  assert.equal(result.orders.red[0].sequence,5);
  assert.equal(result.orders.red[0].targetId,c.id);
  assert.equal(result.orders.blue[0].sequence,1);
  assert.equal(result.orders.blue[0].targetId,e.id);
  assert.equal(result.wings.red.order.sequence,6);
  assert.throws(()=>{result.orders.red[0].targetId=e.id},TypeError);
  assert(Object.isFrozen(result.orders.blue[0].to));
});

test('corvette — illegal replacements preserve the order and sequence',()=>{
  const game=formation([4,4,'corvette'],[4,3],[5,4,'carrier','blue'],[3,3],[5,5,'frigate','blue']);
  const [ship,ally,enemy,diagonal,hostile]=game.ships;
  const current=()=>game.plans.orders.get('E5');
  assert(game.order(ship,{x:3,y:4}));
  const move=current();
  for(const to of [{x:4,y:5},{x:3,y:5},enemy,ally,{x:2,y:4}]) {
    assert(!game.order(ship,to));
    assert.equal(current(),move);
  }
  assert(game.order(ship,diagonal,true));
  assert(!game.order(ship,ally,true));
  assert.equal(current().kind,'SUPPORT');
  assert(game.order(ship,hostile));
  assert.equal(current().sequence,3);
  assert.equal(current().kind,'ATTACK');
});
