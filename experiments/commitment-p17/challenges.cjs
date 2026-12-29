'use strict';
const assert=require('node:assert/strict');
const {solve}=require('./law.cjs');
const {verify,mirror}=require('./check.cjs');
const {compare}=require('./polygon.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {hold,leave}=require('../command-p12/tactics.cjs');
const ex=require('../symmetry-p16/examples.json');
const variants=['B','C','D'];
const R='red',B='blue',V='corvette',T='battleship',K='cruiser',L='battlecruiser',H='carrier';
const screen=[['P',R,H,'E5','F5',2],['A',R,L,'F1','F5',1],
  ['X',B,L,'E1','E5',1],['Y',B,K,'C3','E5',2]];
const volley=[['A',R,V,'D4','E5',1],['B',R,L,'E1','E5',2],
  ['X',B,T,'E5'],['Y',B,H,'D5','D4',1]];
const crowd=[['A',R,H,'E5','F5',2],['B',R,L,'F1','F5',1],
  ['X',B,H,'F5','E5',2],['Y',B,L,'E1','E5',1]];
const probes={screen,stay:leave(screen,'P'),volley,noVolley:leave(volley,'A'),crowd,
  bypass:[...ex.first.rows,['Y',B,L,'F4','F1',2]],
  reserve:[['A',R,L,'D5','E5',1],['B',R,L,'F5','E5',2],['X',B,K,'G4','F5',1]],
  bystander:[...ex.second.rows,['P',R,V,'A9','B9',3],['Q',B,V,'C9','B9',2]],
  enemyHome:[['P',R,H,'E5','F5',1],['A',R,L,'F1','F5',2],
    ['X',B,L,'E1','E5',1],['Y',B,K,'C3','E5',2],['Q',B,H,'J10'],['Z',B,'airwing',null,'E5',3]]};
function series(m,plans) {
  let board,history=new Map(),prior=initial,spent=[];
  const log=[];
  for(const rows of plans) {
    assert(!prior.winner);
    if(board)assert.deepEqual(rows.filter(r=>r[3]).map(r=>r.slice(0,4)).sort(),board);
    const p=solve(rows,m,{prior,history,spent});verify(rows,p,spent);
    const t=p.final;log.push(t);board=t.board;spent=t.used;prior=t.score;history=new Map(t.history);
    assert.equal([...history.values()].reduce((a,b)=>a+b,0),log.filter(z=>z.registered).length);
  }
  return log;
}
function sequences(m) {
  const idle=[['P',R,H,'A1'],['Q',B,H,'J10']],launch=[...idle,['W',R,'airwing',null,'B2',1]];
  const wait=[[ 'A',R,L,'E5'],['X',B,L,'F4']];
  const neutral=[wait[0],['X',B,L,'F4','F5',1]];
  const d={three:series(m,[idle,idle,idle]),spent:series(m,[idle,idle,launch,idle,idle]),
    hold:series(m,[wait,wait]),reset:series(m,[wait,neutral]),
    draw:series(m,[wait,[[...wait[0],'E4',1],[...wait[1],'E4',1]]])};
  for(const k of ['holdL','freeze','sector','sectorSwap','flipWinner','paradox','blockade']){
    const rows=ex[k].rows;d[k]=series(m,[rows.filter(t=>t[3]).map(t=>t.slice(0,4)),rows]);
  }
  assert.equal(d.three[2].score.reason,'threefold');assert.equal(d.spent[2].occurrence,1);
  assert.equal(d.spent[4].score.reason,'threefold');
  assert.equal(d.hold[0].score.count,1);assert.equal(d.hold[1].score.reason,'DOMINIUM');
  assert.equal(d.reset[1].score.count,0);assert.equal(d.draw[1].score.winner,'draw');
  assert.equal(d.freeze[1].score.winner,R);assert.equal(d.sector[1].score.winner,R);
  assert.equal(d.sectorSwap[1].score.holder,B);assert.equal(d.flipWinner[1].score.winner,R);
  return d;
}
function run() {
  const tests={},sessions={};
  function check(k,rows,prior=initial) {
    const t=tests[k]=compare(rows,prior,false,variants);
    for(const p of Object.values(t.models)) {
      p.twice=verify(rows,p);
      for(const mode of ['reverse','rename','mirror'])mirror(rows,prior,p,mode);
    }
  }
  for(const [k,v] of Object.entries(probes))check(k,v);
  for(const [k,t] of Object.entries(ex))if(t.L2&&t.kind!=='INVALID')check(k,t.rows,t.prior);
  for(const [k,t] of Object.entries(require('../symmetry-p16/challenges.json').minima))check('P16-'+k,t.witness.rows,t.witness.prior);
  for(const [k,t] of Object.entries(require('../resolution-p14/attacks.json').probes))
    for(const [label,u] of Object.entries(t))check('P14-'+k+'-'+label,u.rows,u.prior);
  for(const m of variants)sessions[m]=sequences(m);
  return {tests,sessions};
}
if(require.main===module){
  const d=run();require('node:fs').writeFileSync('challenges.json',JSON.stringify(d)+'\n');
  for(const [k,t] of Object.entries(d.tests))console.log(k,t.strict,...variants.map(m=>{
    const p=t.models[m];return [m,p.positions.map(q=>q.join('')).join(),p.final.score.winner||p.final.score.holder||'-',p.comparison,p.twice].join(' ');
  }));
}
module.exports={run,probes,sequences,variants,series};
