'use strict';
const assert = require('node:assert/strict');
const {cases} = require('./scenarios.cjs');
const {reference, position} = require('./model.cjs');
const {resolve} = require('./global.cjs');
const R='red', U='blue', L='battlecruiser', V='corvette', H='carrier', W='airwing';
const symmetric = [...cases.second.slice(0,2), ['X',U,L,'E1','D1',2], ['Y',U,L,'C1','D1',1]];
const asymmetric = [...symmetric.slice(0,3), ['Y',U,V,'C2','D1',1]];
const carriers = [['P',R,H,'A10'],['Q',U,H,'J10']];
const wingAbort = [symmetric[0],symmetric[2],['B',R,W,null,'E1',1],['Y',U,W,null,'D1',1],...carriers];
const mixed = [...cases.loop,['Z',R,L,'A1','D1',3],['W',R,W,null,'D4',4],carriers[0],
  ['F',U,V,'J3','I3',3]];
const wingClaim = [carriers[0],['W',R,W,null,'D4',1],['A',R,L,'D1','D4',2]];
const wingPivot = [...cases.exchange,['W',R,W,null,'E1',2],carriers[0]];
const nested = [...cases.second,['Y',U,L,'F4','F1',2]];
const converge = [['A',R,L,'C2','D2',1],['X',U,L,'E2','D2',1],
  ['B',U,L,'B2','C2',2],['Y',R,L,'F2','E2',2]];
const independent = [...cases.odd,['F',R,'battleship','I8','J8',4],
  ['G',U,'battleship','J8','I8',3],['P',R,H,'I10','J10',5],['Q',U,H,'J10','I10',4],
  ['W',R,W,null,'J10',6],['T',U,W,null,'I10',5]];

function fleet() {
  const links={A2:'B2',A3:'B5',A4:'B5',A5:'B5',A6:'B6',A7:'B8',A8:'B6',A9:'B9'};
  for(let i=2;i<=9;i++) links['B'+i]='A'+(i===9?8:i+1);
  const flip=c=>({A:'J',B:'I',J:'A',I:'B'}[c[0]]+c.slice(1));
  const n={red:0,blue:0};
  return [...reference().map(([id,side,type,at])=>[id,side,type,at,
    '+'+(side===R?links[at]:flip(links[flip(at)])),++n[side]]),
    ['rw',R,W,null,'E5',17],['bw',U,W,null,'F6',17]];
}

// Alternating diagonal attacks form a zigzag. The last corvette leaves horizontally.
function longChain() {
  return Array.from({length:16},(_,i)=>{
    const cell=j=>String.fromCharCode(65+(j<8?j:16-j))+(j<8?1+j%2:3+j%2);
    return [String(i),i%2?U:R,V,cell(i),i===15?'A4':cell(i+1),1+Math.floor(i/2)];
  });
}

function fullAsymmetric() {
  let rows=reference();
  for (const step of [{A2:'A1',A9:'A10',J2:'J1'},{A1:'D1',A10:'F10',J1:'E1'},
    {F10:'F1'}, {I2:'H2'}, {H2:'G2'}, {G2:'F2'}, {F2:'E2'}, {E2:'D2'}, {D2:'C2'}]) {
    const seq={red:0,blue:0};
    const ordered=rows.map(([id,side,type,at])=>step[at]?
      [id,side,type,at,step[at],++seq[side]]:[id,side,type,at]);
    const r=resolve(position(ordered));
    assert.equal(r.status,'resolved');
    assert.equal(r.moves.length,Object.keys(step).length);
    assert.equal(r.dead.length,0);
    const next=new Map(r.positions);
    rows=rows.map(([id,side,type])=>[id,side,type,next.get(id)]);
  }
  for (const [,side,type,at] of asymmetric)
    assert(rows.some(s=>s[1]===side && s[2]===type && s[3]===at));
  // Keep the original fleet IDs. Only the four orders change.
  return rows.map(row=>{
    const order=asymmetric.find(s=>s[3]===row[3]);
    return order ? [...row,...order.slice(4)] : row;
  });
}

const trials = {...cases,symmetric,asymmetric,wingAbort,wingClaim,wingPivot,mixed,nested,converge,independent,
  fleet:fleet(),longChain:longChain()};

// All one-to-four battlecruiser placements on five contiguous cells,
// adjacent orders only, including supports, holds and both time orders.
function* strip() {
  const cells = ['B2','C2','D2','E2','F2'];
  for (let code=1;code<3**cells.length;code++) {
    const sides = cells.map((_,i)=>[null,R,U][Math.floor(code/3**i)%3]);
    if ([R,U].some(side=>sides.filter(v=>v===side).length>2)) continue;
    function* assign(i,rows) {
      if (i===cells.length) {
        if (rows.some(s=>s[4]?.startsWith('+') && rows.some(t=>t[0]===s[4].slice(1) &&
          t[4] && !t[4].startsWith('+')))) return;
        const both = [R,U].filter(side=>rows.filter(r=>r[1]===side && r[4]).length===2);
        for (let mask=0;mask<2**both.length;mask++) {
          const seq={red:0,blue:0};
          yield rows.map(row=>{
            if (!row[4]) return row;
            const side=row[1], n=++seq[side];
            return [...row,both.includes(side) && (mask & (1<<both.indexOf(side))) ? 3-n : n];
          });
        }
        return;
      }
      const side=sides[i], at=cells[i];
      if (!side) return yield* assign(i+1,rows);
      const base=[at,side,L,at];
      yield* assign(i+1,[...rows,base]);
      for (const j of [i-1,i+1]) if (cells[j]) {
        yield* assign(i+1,[...rows,[...base,(sides[j]===side?'+':'')+cells[j]]]);
      }
    }
    yield* assign(0,[]);
  }
}

function census(generator=strip()) {
  const counts={}, examples={};
  for (const rows of generator) {
    const result=resolve(position(rows));
    const key=result.status==='open' ? result.parts.find(p=>p.reason).reason :
      result.parts.find(p=>p.rule!=='ordinary')?.rule || 'ordinary';
    counts[key]=(counts[key]||0)+1;
    if (!examples[key] || examples[key].length>rows.length) examples[key]=rows;
  }
  return {counts,examples};
}
module.exports={trials,strip,census,fullAsymmetric};

// Two opposing files of attackers. All feasible classes in this geometry,
// both sequence orders per fleet, and no class above its stock limit.
function* flanks(red) {
  const [side,id,j,at,to,line,diag,jump]=red?
    [R,'A','B','D1','E1','F1','F2','G2']:[U,'X','Y','E1','D1','C1','C2','B2'];
  const straight=[L,'battleship',H];
  for (const a of straight) for (const b of [...straight,'frigate','cruiser',V]) {
    if (a===b && a!==L) continue;
    const origin=straight.includes(b)?line:b==='frigate'?jump:diag;
    for (const n of [1,2]) yield [[id,side,a,at,to,n],[j,side,b,origin,to,3-n]];
  }
}

function* pairs() {
  for (const r of flanks(true)) for (const b of flanks(false)) yield [...r,...b];
}
module.exports.pairs=pairs;
