'use strict';
const {cases,controls}=require('./families.cjs');
const {probes,tests}=require('./probes-p4.cjs');
const R='red',U='blue',V='corvette',H='carrier',W='airwing';
const fixtures={...controls,...cases,...tests,twins:probes.twins.rows,sector:probes.sector.rows,
  // Connected component of phase 75426, original COMMAND ranks.
  cascade:[['A3',R,'frigate','G2','F4',17],['A7',R,'cruiser','F3','E4',8],
    ['B5',R,V,'D3','E4',12],['B7',R,V,'G3','F4',2],['J2',U,'battlecruiser','F4','F3',12],
    ['J6',U,H,'F1','G2',14],['I9',U,V,'E4','F3',5],['blueW',U,W,null,'F3',6]],
  outside:[['A',R,'cruiser','B10','A9',1],['X',U,'battleship','A9','B10',1],
    ['Y',U,H,'A10','B10',2],['W',U,W,null,'A9',3]],
  contingent:[['B',R,'cruiser','G3','I5',2],['A',R,V,'J4','I5',1],
    ['Y',U,'battleship','G4','G3',1],['X',U,V,'I5','J4',2],['W',R,W,null,'J4',3],['P',R,H,'A1']],
  queue:[...controls.first,['W',U,W,null,'E1',2],['Q',U,H,'J10']]
};
module.exports={fixtures};
