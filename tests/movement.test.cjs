'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const OD=vm.runInNewContext(['config','board','movement','plans'].map(name=>
  fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8')).join('\n')+'\nOD');

const adjacent=(x,y)=>Math.max(x,y)===1;
const rules={
  corvette:(x,y)=>x===1 && y===0,carrier:adjacent,
  frigate:(x,y)=>x*y===2,
  cruiser:(x,y)=>x===y,
  battlecruiser:(x,y)=>!x || !y,
  battleship:(x,y)=>!x || !y || x===y
};
const cells=Array.from({length:100},(_,i)=>({x:i%10,y:Math.floor(i/10)}));
for(const [type,rule] of Object.entries(rules)) {
  test(type+' — all origins, destinations and boundaries',()=>{
    for(const origin of cells) {
      const ship={...origin,type,side:'red'};
      const targets=OD.movement.targets([ship],ship);
      const expected=cells.filter(c=>c!==origin && rule(Math.abs(c.x-ship.x),Math.abs(c.y-ship.y)));
      assert.equal(targets.length,expected.length);
      for(const cell of expected) assert(OD.movement.allows(targets,cell));
    }
  });
  test(type+' — allies, attacks and blocked rays',()=>{
    const ship={x:4,y:4,side:'blue',type};
    for(const side of ['red','blue']) {
      const blockers=cells.filter(c=>Math.max(Math.abs(c.x-4),Math.abs(c.y-4))===1)
        .map(c=>({...c,side}));
      const targets=OD.movement.targets([ship,...blockers],ship);
      if(type==='frigate') {
        assert.equal(targets.length,8);
        const occupied=OD.movement.targets([ship,...blockers,{x:6,y:5,side}],ship);
        assert.equal(occupied.length,side==='red'?8:7);
        assert.equal(occupied.filter(t=>t.attack).length,side==='red'?1:0);
      } else {
        const count=['corvette','cruiser','battlecruiser'].includes(type)?4:8;
        assert.equal(targets.length,side==='blue'?0:count);
        assert(targets.every(t=>t.attack && adjacent(Math.abs(t.x-4),Math.abs(t.y-4))));
      }
    }
  });
}

for(const type of ['corvette','carrier']) {
  test(type+' — each neighboring cell empty, hostile or friendly, including edges',()=>{
    for(const origin of cells) {
      const ship={...origin,type,side:'red'};
      for(const cell of cells) {
        const dx=Math.abs(cell.x-origin.x),dy=Math.abs(cell.y-origin.y);
        if(!adjacent(dx,dy)) continue;
        const diagonal=dx===1 && dy===1;
        for(const side of [null,'blue','red']) {
          const ships=side?[ship,{...cell,side}]:[ship];
          const target=OD.movement.targets(ships,ship).find(t=>t.x===cell.x && t.y===cell.y);
          const allowed=side!=='red' && (type==='carrier' || (side ? diagonal : dx===1 && dy===0));
          assert.equal(!!target,allowed);
          if(target) assert.equal(target.attack,side==='blue');
        }
      }
    }
  });
}

test('corvette — no chained attack from projected position, replacement only',()=>{
  const ship={x:4,y:4,type:'corvette',side:'red'};
  const move={x:5,y:4}, beyond={x:6,y:5,side:'blue'}, enemy={x:3,y:3,side:'blue'};
  const ships=[ship,beyond,enemy];
  const plans=new OD.Plans();
  assert.equal(plans.orders.size,0);
  plans.target(ship,move);
  const targets=OD.movement.targets(ships,ship);
  assert(!OD.movement.allows(targets,beyond));
  assert(OD.movement.allows(targets,enemy));
  plans.target(ship,{x:enemy.x,y:enemy.y});
  assert.equal(plans.orders.size,1);
  assert.equal(OD.board.label([...plans.orders.values()][0].to),'D4');
});

for(const side of ['red','blue']) {
  test(side+' corvette — horizontal moves, diagonal attacks and support from every cell',()=>{
    for(const origin of cells) {
      const ship={...origin,id:'source',type:'corvette',side};
      for(const to of cells) {
        const dx=Math.abs(to.x-origin.x),dy=Math.abs(to.y-origin.y);
        if(!dx && !dy) continue;
        for(const owner of [null,'red','blue']) {
          const board=owner?[ship,{...to,id:'other',side:owner}]:[ship];
          const target=OD.movement.targets(board,ship).find(c=>c.x===to.x && c.y===to.y);
          const support=OD.movement.targets(board,ship,true);
          const diagonal=dx===1 && dy===1;
          assert.equal(!!target,owner ? owner!==side && diagonal : dx===1 && dy===0);
          if(target) assert.equal(target.attack,!!owner);
          assert.equal(support.length,owner===side && diagonal?1:0);
          if(support.length) assert.equal(support[0].targetId,'other');
        }
      }
    }
  });
}
