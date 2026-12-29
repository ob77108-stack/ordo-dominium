'use strict';
const assert=require('node:assert/strict');
const {supportShape}=require('./command.js');
const {archive}=require('../battle-simulation/inspect-p10.cjs');
const {prepare}=require('../battle-simulation/finality-p10.cjs');
const {transform}=require('../battle-simulation/verify-p10.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {boundary}=require('../battle-simulation/review-p9.cjs');
const {drop}=require('../battle-simulation/probes-p6.cjs');
const {finite}=require('../battle-simulation/compare-p4.cjs');
const shape=rows=>supportShape(new Map(rows.filter(t=>t[4]?.startsWith('+')).map(t=>[t[0],t[4].slice(1)])));
const count=(o,k)=>o[k]=(o[k]||0)+1;
function check(rows,prior=initial) {
  const p=prepare(rows);
  const b=p.B?boundary(p.ships,{positions:p.positions},prior):{stage:'OPEN'};
  const t={rows,groups:p.groups,prior,boundary:b};
  for(const mode of ['flip','rename','reverse']) transform(t,mode);
  return {...t,grade:p.A?'UNIQUE':p.B?'SAME':p.groups.some(g=>g.kind==='EMPTY')?'EMPTY':'SPLIT'};
}
async function replay() {
  const minimal={n:0,types:{},support:0,rejected:[],accepted:{},L2:0,L2rejected:0},all={n:0,pair:0,cycle:0,relay:0};
  for await(const t of archive()) {
    all.n++;
    const q=shape(t.rows);
    for(const k of Object.keys(q)) all[k]+=Number(q[k]);
    for(const {mini} of t.groups.filter(g=>g.mini)) {
      const {rows,group}=mini,v=check(rows);
      const g=v.groups.find(t=>t.kind===group.kind);
      assert.deepEqual(g,group);
      const fits=['red','blue'].every(c=>rows.filter(t=>t[1]===c&&t[4]).length<=3);
      minimal.L2+=Number(fits);minimal.n++;count(minimal.types,group.kind);
      if(rows.some(t=>t[4]?.startsWith('+'))) minimal.support++;
      const x=shape(rows);
      if(x.relay) {
        assert(x.cycle&&x.pair);
        minimal.rejected.push(t.id);
        minimal.L2rejected+=Number(fits);
      } else count(minimal.accepted,group.kind);
    }
  }
  const old=require('../battle-simulation/verification-p10.json');
  assert.equal(minimal.n,old.mini);assert.deepEqual(minimal.rejected,old.weakZero);
  const oneWay=[];
  for(const [id,rows] of finite()) if(old.weakZero.includes(id)) {
    const base=check(rows);
    assert.equal(base.grade,'EMPTY');
    const changes=['A','B'].map(i=>check(drop(rows,i)));
    assert(changes.every(t=>t.grade==='UNIQUE'&&!shape(t.rows).relay));
    oneWay.push({id,base,changes});
  }
  return {minimal,all,oneWay};
}
if(require.main===module) replay().then(v=>console.log(JSON.stringify(v,null,2)));
module.exports={shape,check,replay};
