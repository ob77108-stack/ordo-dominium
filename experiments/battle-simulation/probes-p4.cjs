'use strict';
const assert=require('node:assert/strict');
const {position,sorted}=require('./model.cjs');
const {causal}=require('./causal.cjs');
const {cases,controls}=require('./families.cjs');
const {experiment,strip}=require('./abort.cjs');
const R='red',U='blue',V='corvette',T='battleship',H='carrier',L='battlecruiser',K='cruiser',W='airwing';
const tests={};
for(const k of ['screen','flanks','contested','mismatch','fragile','double','tied','fullScreen','pressure']) tests[k]=cases[k];
tests.airConverge=[...controls.converge,['P',R,H,'A10'],['W',R,W,null,'D2',9]];
const sector=[['A',R,H,'D5','E5',1],['X',U,H,'E5','D5',1],['W',U,W,null,'E5',2]];
const repeat=[['A',R,V,'D5','E5',1],['X',U,V,'F5','E5',1],['B',U,L,'C5','D5',2],['Y',R,T,'G5','F5',2]];
// A trigger and a legal counter-order withdrawal. Both are compared
// against the same snapshot. No one sees or changes an enemy order in play.
const probes={
  sector:{rows:sector,trigger:'W',reply:'A'},
  twins:{rows:[...sector,['Z',R,W,null,'D5',2]],trigger:'W',reply:'A'},
  repeat:{rows:repeat,trigger:'B',reply:'A'},
  saving:{rows:cases.screen,trigger:'A',reply:'X'},
  saveLine:{rows:[['A',R,T,'B5','B7',1],['X',U,T,'B7','B5',1],['Q',U,H,'E4'],['W',U,W,null,'B7',2]],trigger:'A',reply:'X'},
  block:{rows:cases.double,trigger:'P0',reply:'P1'},
  remote:{rows:cases.mismatch,trigger:'Z',reply:'B'},
  light:{rows:[['A',R,H,'A1','B1',1],['B',R,V,'C2','B3',2],['X',U,H,'B1','C2',2],
    ['Y',U,V,'D3','C2',1],['Z',U,V,'B3','C2',3]],trigger:'B',reply:'Y'},
  heavy:{rows:[['A',R,L,'J7','I7',2],['B',R,H,'H6','I7',1],['X',U,K,'I7','H6',2],
    ['Y',U,L,'J4','J7',1],['Z',U,V,'G5','H6',3]],trigger:'Z',reply:'A'},
  rescueWing:{rows:[['B',R,H,'G8','H8',2],['C',R,K,'H7','G6',1],
    ['X',U,H,'H8','H7',1],['Y',U,K,'G6','H7',2],['W',R,W,null,'G6',3]],trigger:'W',reply:'X'},
  blockWing:{rows:[['A',R,H,'C8','C7',1],['B',R,V,'D6','E5',3],['X',U,H,'E5','D6',2],
    ['Y',U,V,'C7','D6',1],['W',R,W,null,'E5',2]],trigger:'W',reply:'X'}
};

function compact(r) {
  if(r.status==='open') return {status:r.status,reasons:r.reasons};
  const sites=r.events.filter(e=>e.kind==='destroyed').map(e=>[e.id,e.cell]).sort();
  return {cancel:r.cancel||[],excluded:r.excluded,aborted:r.aborted,
    active:sorted(r.contributions.map(t=>t[0])),moves:r.moves,wings:r.wings,sites,
    positions:r.positions,dominium:r.dominium};
}
function pair(rows,trigger,reply) {
  const s=position(rows),first=causal(strip(s,new Set([trigger]))),base=causal(s);
  const out={rows,trigger,reply,before:compact(first)};
  const side=s.find(t=>t.id===trigger).side;
  for(const policy of 'ABC') {
    const after=experiment(s,policy,base), own=after.cancel.filter(id=>s.find(t=>t.id===id).side===side);
    out[policy]={baseline:compact(experiment(strip(s,new Set([trigger])),policy,first)),own:own.length,enemy:after.cancel.length-own.length,after:compact(after),
      counter:compact(experiment(strip(s,new Set([reply])),policy))};
  }
  return out;
}
function paired() {
  return Object.fromEntries(Object.entries(probes).map(([k,{rows,trigger,reply}])=>[k,pair(rows,trigger,reply)]));
}
function repeatTrial(active,included) {
  let prev={active,holder:active?U:null,count:active?1:0};
  const trace=[];
  for(let turn=0;turn<3;turn++) {
    // Only replay if all original cells, hulls and resources were preserved.
    const s=position(repeat);
    const r=experiment(s,'A',undefined,prev);
    assert.deepEqual(r.positions,s.map(t=>[t.id,t.at]).sort());
    assert(!r.dead.length && !s.some(t=>t.kind==='wing'));
    prev=r.dominium[included];
    trace.push(prev);
    if(prev.winner) break;
  }
  return trace;
}

// Local minimality for the very same trigger, fleet, classes and geometry.
// Try all combinations of removed hulls and retained hulls with orders cleared.
function reduceCheck(probe,policy,condition) {
  const {rows,trigger}=probe;
  let smaller=0,legal=0;
  function visit(i,sub) {
    if(i===rows.length) {
      if(sub.length===rows.length && sub.every((r,j)=>r===rows[j])) return;
      let s;
      try {s=position(sub);} catch(e) {if(e.code==='ERR_ASSERTION') return;throw e;}
      legal++;
      const a=causal(strip(s,new Set([trigger]))), b=experiment(s,policy);
      if(a.status==='resolved'&&b.status==='resolved'&&b.cancel.length&&condition(a,b,s)) smaller++;
      return;
    }
    const row=rows[i];
    if(row[0]!==trigger) {
      visit(i+1,sub);
      if(row[3]&&row[4]) visit(i+1,[...sub,row.slice(0,4)]);
    }
    visit(i+1,[...sub,row]);
  }
  visit(0,[]);
  return {legal,smaller};
}
function reductions() {
  const saves=id=>(a,b)=>a.dead.includes(id)&&!b.dead.includes(id);
  const blocks=(...ids)=>(a,b)=>ids.every(id=>b.cancel.includes(id));
  const controlsSector=(a,b)=>a.dominium.true.holder===R && b.dominium.true.holder===U;
  const jobs={sector:['C',controlsSector],repeat:['A',controlsSector],saving:['C',saves('A')],
    saveLine:['C',saves('A')],light:['C',saves('A')],rescueWing:['C',saves('B')],
    block:['C',blocks('X','Y')],heavy:['C',blocks('A','B')],blockWing:['C',blocks('X','Y')],
    remote:['A',blocks('A','B')]};
  return Object.fromEntries(Object.entries(jobs).map(([k,[p,fn]])=>[k,reduceCheck(probes[k],p,fn)]));
}
module.exports={tests,probes,paired,compact,repeatTrial,reductions};
if(require.main===module) console.log(JSON.stringify({pairs:paired(),reductions:reductions(),
  early:repeatTrial(false,true),late:repeatTrial(false,false)},null,2));
