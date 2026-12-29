'use strict';
const {position,reference,branches}=require('./model.cjs');
const assert=require('node:assert/strict');
const R='red',U='blue',L='battlecruiser',K='cruiser',V='corvette',F='frigate',H='carrier';
const triple=n=>[
  ['A',R,L,'D1','E1',n],['B',R,L,'F1','E1',3-n],['X',U,L,'E1','D1',1]
];
const ring=[
  ['A',R,L,'D4','E4',1],['X',U,L,'E4','E5',1],
  ['C',R,L,'E5','D5',2],['Y',U,L,'D5','D4',2]
];
const cases={
  escape:[['A',R,L,'D4','E4',1],['Y',U,L,'D5','D4',1]],
  exchange:[['A',R,L,'D1','E1',1],['X',U,L,'E1','D1',1]],
  first:triple(1),second:triple(2),ring,
  odd:[...ring,['B',R,V,'D3','E4',3]],
  revoke:[
    ['A',R,K,'E5','F6',1],['B',U,V,'D4','E5',1],['E',U,F,'G6','E5',2],
    ['C',R,L,'D1','D4',2],['X',U,H,'F6']
  ],
  loop:[
    ['A',R,K,'D4','+B',1],['B',R,K,'E5','+A',2],
    ['X',U,L,'D1','D4',1],['Y',U,L,'E8','E5',2]
  ],
  chain:[
    ['A',R,L,'A1','+B',1],['B',R,L,'D1','+C',2],['C',R,H,'D4'],
    ['X',U,L,'J1','D1',1],['Y',U,L,'J4','D4',2]
  ],
  unsupported:[
    ['A',R,L,'A1','+B',1],['B',R,L,'D1','+C',2],['C',R,H,'D4'],
    ['X',U,L,'J1','D1',1],['Y',U,L,'J4','D4',2],['Z',U,'battleship','A4','A1',3]
  ],
  costly:[['A',R,H,'D4','+B',1],['B',R,V,'E4'],['X',U,L,'E8','E4',1]],
  wing:[
    ['A',R,H,'A1'],['X',U,L,'A3','A1',1],['Y',U,L,'C1','A1',2],
    ['W',R,'airwing',null,'E5',1]
  ]
};
// Reconstruct the examples from the full reference formation, without a
// speculative collision. Each approach phase must have a unique result.
function approach(name) {
  assert(['first','second','ring','odd','escape'].includes(name),'No full approach: '+name);
  const full=reference();
  const phases=name==='odd'||name==='ring'||name==='escape'?[
    {A2:'A1',A9:'A10',J2:'J1',J9:'J10'},
    {A1:'D1',A10:'E10',J1:'E1',J10:'D10'},
    {D1:'D4',E10:'E5',E1:'E4',D10:'D5',B3:'C3'},
    {C3:'D3'}
  ]:[
    {A2:'A1',A9:'A10',J2:'J1'},
    {A1:'D1',A10:'F10',J1:'E1'},
    {F10:'F1'}
  ];
  if(name==='escape') delete phases[2].E1;
  let rows=full;
  for(const phase of phases) {
    const seq={red:0,blue:0};
    const orders=rows.map(([id,side,type,at])=>phase[at]?
      [id,side,type,at,phase[at],++seq[side]]:[id,side,type,at]);
    const [branch,...rest]=branches(position(orders));
    assert(!rest.length&&branch.final&&!branch.history.length);
    assert.equal(branch.final.r.elected.size,Object.keys(phase).length);
    rows=branch.final.r.survivors;
    assert.equal(rows.length,32);
  }
  const trial=cases[name];
  for(const [,side,type,at] of trial)
    assert(rows.some(s=>s[1]===side&&s[2]===type&&s[3]===at));
  return position([...trial,...rows.filter(s=>!trial.some(t=>t[3]===s[3]))]);
}
module.exports={cases,approach};
