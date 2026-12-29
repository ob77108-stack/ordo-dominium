'use strict';
const {trials,fullAsymmetric}=require('./trials.cjs');
const R='red',U='blue',L='battlecruiser',K='cruiser',V='corvette',F='frigate',H='carrier',T='battleship',W='airwing';
const controls={...trials,fullAsymmetric:fullAsymmetric()};
const additions=[
  [R,'E4','D3','G5','F3'], [U,'E5','F4','G4','F6'],
  [R,'D5','E6','B4','C6'], [U,'D4','C5','B5','C3']
];
function ring(code) {
  const rows=trials.ring.slice();
  for (const [i,[side,to,...from]] of additions.entries()) {
    const n=(code>>(2*i))&3;
    if (n) rows.push(['P'+i,side,[null,V,F,K][n],from[n-1],to,3+(i>>1)]);
  }
  return rows;
}
function* rings() {
  for(let code=0;code<256;code++) yield ring(code);
}
function* claims() {
  // D2 is vacant, C2 and E2 may be attacked independently.
  for(const a of [V,L,H,T]) for(const x of [V,L,H,T])
  for(const b of [null,L,T,H,V,K,F]) for(const y of [null,L,T,H,V,K,F]) {
    if ((!b&&!y) || (a===y && [T,H].includes(a)) || (x===b && [T,H].includes(x))) continue;
    const rows=[['A',R,a,'C2','D2',1],['X',U,x,'E2','D2',1]];
    if (b) rows.push(['B',U,b,b===F?'A3':[V,K].includes(b)?'B3':'B2','C2',2]);
    if (y) rows.push(['Y',R,y,y===F?'G3':[V,K].includes(y)?'F3':'F2','E2',2]);
    yield rows;
  }
}
function* air() {
  for (const base of [trials.exchange,trials.first,trials.second,trials.symmetric,trials.asymmetric,
    trials.nested,trials.converge,trials.loop,trials.odd]) {
    const targets=[null,...new Set(base.flatMap(r=>[r[3],r[4]]).filter(c=>!c.startsWith('+')))];
    for(const red of targets) for(const blue of targets) {
      const rows=[...base,['P',R,H,'A10'],['Q',U,H,'J10']];
      if(red) rows.push(['RW',R,W,null,red,9]);
      if(blue) rows.push(['UW',U,W,null,blue,9]);
      yield rows;
    }
  }
}
function* anchors() {
  // A and B support one another. Each has an optional external attacker.
  for (const a of [K,V,T,H]) for (const b of [K,V,T,H])
  for (const x of [null,L,T,H,K,V,F]) for (const y of [null,L,T,H,K,V,F]) {
    if ((!x&&!y) || (x===y && [T,H].includes(x)) || (a===b && [T,H].includes(a))) continue;
    for (const anchor of [false,true]) {
      const rows=[['A',R,a,'D4','+B',1],['B',R,b,'E5','+A',2]];
      if (x) rows.push(['X',U,x,x===F?'B3':[K,V].includes(x)?'C3':'D3','D4',1]);
      if (y) rows.push(['Y',U,y,y===F?'G6':[K,V].includes(y)?'F6':'E6','E5',2]);
      if(anchor) rows.push(['P',R,L,'A4','+A',3]);
      yield rows;
    }
  }
}
function* chains() {
  // Incoming attacks on an external participant, with and without a
  // second pivot. Opposite fleets alternate along the F file.
  for (let n=1;n<=4;n++) for (const base of [trials.first,trials.second,trials.symmetric])
  for (let bits=0;bits<2**n;bits++) {
    const rows=base.slice();
    for(let i=0;i<n;i++) {
      const side=i%2?R:U;
      const to=(i%2?'G':'F')+(i+1), from=(i%2?'F':'G')+(i+2);
      rows.push(['K'+i,side,bits&(1<<i)?K:V,from,to,3+i]);
    }
    yield rows;
  }
}

function pressure() {
  const ranks=[V,L,K,K,V,L,K,K], origins=['D5','E4','D4','D6','F5','E6','F6','F4'];
  const rows=origins.map((at,i)=>[at,i<4?R:U,ranks[i],at,'E5',1+i%4]);
  for(const [side,attacks] of [[U,['C4','E3','C3','C7','C5']],[R,['G6','E7','G7','G3','G5']]]) {
    attacks.forEach((at,i)=>rows.push([at,side,[V,T,H,V,V][i],at,
      origins[(side===U?0:4)+Math.min(3,i)],5+i]));
  }
  return rows;
}
function fullScreen() {
  const {reference,position}=require('./model.cjs');
  const {causal}=require('./causal.cjs');
  const assert=require('node:assert/strict');
  let rows=reference();
  for(const step of [{A2:'A1',J2:'J1'},{A1:'D1',J1:'E1'}]) {
    const orders=rows.map(r=>step[r[3]]?[...r,step[r[3]],1]:r);
    const r=causal(position(orders));
    assert.deepEqual(r.moves,['A2','J2']);
    assert.equal(r.dead.length,0);
    const next=new Map(r.positions);
    rows=rows.map(([id,side,type])=>[id,side,type,next.get(id)]);
  }
  return [...rows.map(r=>r[3]==='D1'?[...r,'E1',1]:r[3]==='E1'?[...r,'D1',1]:r),
    ['W',U,W,null,'E1',2]];
}

function* tails() {
  const path=['E4','F3','G2','H1','I2','J3','I4','H5','G6','F7','E8','D9','C10','B9'];
  for(let n=1;n<=path.length;n++) for (const earlier of [true,false]) {
    const rows=[['A',R,V,'C4','D5',earlier?2:1],['X',U,V,'D5','C4',1]];
    for (let i=0;i<n;i++) rows.push(['T'+i,i%2?U:R,V,path[i],i?path[i-1]:'D5',i?i+2:earlier?1:2]);
    yield rows;
  }
}
const cases={
  pressure:pressure(),fullScreen:fullScreen(),
  double:ring(5),
  shield:[...trials.second,['P',R,H,'A10'],['Q',U,H,'J10'],
    ['RW',R,W,null,'E1',3],['UW',U,W,null,'E1',2]],
  contested:[['A',R,V,'F1','G1',1],['B',R,V,'H1','G1',2],['C',R,H,'E2','F3',3],
    ['X',U,F,'F3','G1',1],['Y',U,T,'I1','H1',2]],
  fragile:[['A',R,K,'D3','E4',1],['B',R,V,'F3','E4',2],['Z',R,F,'E3','C4',3],
    ['X',U,K,'E4','D3',1],['Y',U,V,'C4','D3',2]],
  flanks:[...trials.converge.slice(0,3),['Y',R,T,'F2','E2',2]],
  screen:[['A',R,H,'D1','E1',1],['X',U,H,'E1','D1',1],['W',U,W,null,'E1',2]],
  mismatch:[...trials.symmetric,['Z',U,V,'G2','F1',3]],
  three:ring(1+4*2+16*3),
  four:ring(85),
  tied:ring(1+4+16),
  count:[...trials.asymmetric,['Z',U,H,'E2','D1',3]],
  strongerWing:[...trials.exchange,['W',R,W,null,'E1',2],['P',R,H,'A10'],['Y',U,V,'C2','D1',2]]
};
module.exports={controls,cases,rings,claims,air,anchors,chains,tails};
