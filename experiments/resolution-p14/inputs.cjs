'use strict';
const {inputs,canonical}=require('../resolution-p13/inputs.cjs');
const {cases,families,current}=require('../resolution-p13/trials.cjs');
const {hold,swap,leave}=require('../command-p12/tactics.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {other}=require('../battle-simulation/model.cjs');
const {fixtures}=require('../battle-simulation/fixtures-p5.cjs');
const prior=hold('red'),pillar=['P','red','battleship','E5','F5',3];
const blockade=[...cases.diagonal,pillar],paradox=[...cases.second,pillar];
const support=[['A','red','corvette','D4','+B',1],['B','red','cruiser','E5'],
  ['C','red','corvette','F6','+B',2],['X','blue','battlecruiser','E8','E5',1]];
const multi=[['a','red','corvette','D4','+b',1],['b','red','corvette','E5'],
  ['c','red','corvette','F6','+b',2],['x','blue','battleship','E8','E5',1],['y','blue','carrier','F5','E5',2]];
const mirrored=[['a','red','corvette','D4','+b',1],['b','red','corvette','E5'],
  ['x','blue','corvette','G7','+y',1],['y','blue','corvette','F6'],
  ['r','red','battlecruiser','F2','F6',2],['s','blue','battlecruiser','E9','E5',2]];
const tie=[['r','red','corvette','E5'],['b','blue','corvette','F6']];
const flip=rows=>rows.map(([id,c,...rest])=>[id,other(c),...rest]);
const named={blockade,withoutB:leave(blockade,'B'),paradox,withoutX:leave(paradox,'X'),support,multi,mirrored,tie,
  diagonal:cases.diagonal,central:cases.central,exchange:fixtures.exchange,tree:cases.tree,second:cases.second,
  first:cases.first,wingPivot:cases.wingPivot,nested:cases.nested,flipWinner:cases.flipWinner,
  sector:cases.sector,sectorSwap:swap(cases.sector),twins:cases.twins,mismatch:cases.mismatch};
function context(id) {
  return ['blockade','withoutB','paradox','withoutX','sector','sectorSwap'].includes(id)?prior:
    id==='flipWinner'?hold('blue'):initial;
}
async function* all() {
  for await(const t of inputs()) yield {rows:t.rows,source:t.source,id:t.id,prior:t.prior||initial};
  for(const t of require('../resolution-p13/supplement.json').additional)
    yield {source:'supplement',id:t.location,rows:t.rows,prior:t.prior};
  for(const [id,t] of Object.entries(require('../resolution-p13/minima.json')))
    yield {source:'P13-min',id,rows:t.witness,prior:initial};
  for(const [id,t] of Object.entries(require('../resolution-p13/trials.json').selected))
    yield {source:'P13-test',id,rows:t.rows,prior:t.prior};
  for(const [id,t] of Object.entries(require('../resolution-p13/trials.json').edit))
    yield {source:'P13-edit',id,rows:t.rows,prior:current(t.rows)};
  let n=0;
  for(const [name,rows] of families()) {
    n++;
    yield {source:'P13-'+name,id:n+'a',rows,prior:current(rows)};
    yield {source:'P13-'+name,id:n+'b',rows:swap(rows),prior:current(rows)};
  }
  for(const [id,rows] of Object.entries(named)) yield {source:'P14',id,rows,prior:context(id)};
}
module.exports={named,context,flip,all,canonical};
