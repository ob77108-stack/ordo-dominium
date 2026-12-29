'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {isDeepStrictEqual:eq}=require('node:util');
const {solve,models}=require('./law.cjs');
const ex=require('../symmetry-p16/examples.json');
const {inspect}=require('../resolution-p14/study.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {cases}=require('../carrier-p15/cases.cjs');
const {fixtures}=require('../battle-simulation/fixtures-p5.cjs');
const {submit}=require('../command-p12/common.cjs');
const required=['second','first','carrierDuel','symmetricL','central','diagonal','twins','tree','wingPivot','remaining','nested','62426','minRemaining','CASCADE','full75426'];
const R='red',B='blue',V='corvette',T='battleship',K='cruiser',L='battlecruiser',H='carrier';
const plain={
  lone:[['A',R,T,'D5','E5',1],['X',B,V,'E5']],
  stronger:[['A',R,V,'D4','E5',1],['X',B,T,'E5']],
  equal:[['A',R,L,'D5','E5',1],['X',B,L,'E5']],
  joint:cases.twoAxes,
  support:ex.support.rows,chain:ex.flipWinner.rows,relay:ex.relay.rows,unsupported:fixtures.unsupported,
  exchange:fixtures.exchange,
  allies:[['A',R,L,'D5','E5',1],['B',R,L,'F5','E5',2],['X',B,V,'J10']],
  race:cases.otherDraw,afterLaunch:cases.afterLaunch,wingCell:cases.moving,
  wingAndHull:cases.redPair,cover:cases.support,
  temporary:[['P',R,H,'A1'],['W',R,'airwing',null,'E5',1],['B',B,K,'J8']],
};
const summary=t=>({board:t.board,dead:t.dead,used:t.used,score:t.score,stage:t.stage});
function compare(rows,prior=initial,diagnostic=false,choices=models) {
  if(!diagnostic)assert(submit(rows).ok);
  const old=inspect(rows,{prior});
  const base=old.outcomes.strict.states.map(i=>old.states[i]);
  const data={rows,prior,L2:old.L2,strict:old.kind,priorOutcomes:base.map(summary),models:{}};
  for(const m of choices) {
    const p=solve(rows,m,{prior,diagnostic});
    const same=p.final&&base.some(t=>eq({...t,rules:null},{...p.final,rules:null}));
    data.models[m]={...p,comparison:!p.final?'NO_SPACE':!base.length?'NO_BASE':same?'MATCH':'DIFFERENT'};
  }
  return data;
}
function run() {
  const polygon={},ordinary={};
  for(const k of required) {
    const t=ex[k];polygon[k]=compare(t.rows,t.prior,!t.L2);
  }
  const pass=models.filter(m=>required.every(k=>polygon[k].models[m].final));
  assert.deepEqual(pass,['B','C','D']);
  for(const [k,rows] of Object.entries(plain)){
    const c=ordinary[k]=compare(rows,initial,false,pass);
    assert.equal(c.strict,'UNIQUE',k);
    for(const m of pass)assert.equal(c.models[m].comparison,'MATCH',k+' '+m);
  }
  for(const [name,data] of Object.entries({polygon,ordinary}))fs.writeFileSync(name+'.json',JSON.stringify(data,null,2)+'\n');
  return {polygon,ordinary};
}
module.exports={required,plain,compare,run};
if(require.main===module){
  const {polygon}=run();
  for(const [id,t] of Object.entries(polygon)) {
    console.log(id,t.strict,t.L2,...models.map(m=>{
      const a=t.models[m];return m+' '+(a.final?a.comparison+' '+a.positions.map(p=>p.join('@')).join()+' '+(a.final.score.winner||a.final.score.holder||'-'):'NO_SPACE '+a.unplaced);
    }));
  }
}
