'use strict';
const assert=require('node:assert/strict');
const {prepare}=require('./finality-p10.cjs');
const {archive}=require('./inspect-p10.cjs');
const {other}=require('./model.cjs');
const {boundary}=require('./review-p9.cjs');
const {evidence}=require('./evidence-p10.cjs');
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function code(groups,id=x=>x) {
  const ids=a=>a.map(id).sort();
  const sites=a=>a.map(([i,c])=>[id(i),c]).sort();
  return groups.map(g=>JSON.stringify([ids(g.ids),g.kind,g.facts&&[ids(g.facts.active),ids(g.facts.off),
    ids(g.facts.live),ids(g.facts.dead),ids(g.facts.moves),sites(g.facts.identical)],
    g.branches.map(a=>JSON.stringify([ids(a.excluded),ids(a.moves),ids(a.dead),sites(a.positions),a.wings])).sort()])).sort();
}
function transform(t,mode) {
  const flip=mode==='flip',swap=c=>flip&&['red','blue'].includes(c)?other(c):c;
  const labels=new Map(t.rows.map(([id],j)=>[id,mode==='rename'?'unit-'+(t.rows.length-j):id]));
  const name=id=>labels.get(id);
  const rows=t.rows.map(([id,c,type,at,to,n])=>[name(id),swap(c),type,at,...(to?
    [to.startsWith('+')?'+'+name(to.slice(1)):to,n]:[])]);
  if(mode==='reverse') rows.reverse();
  const p=prepare(rows);
  assert.deepEqual(code(t.groups,name),code(p.groups));
  const b=p.B?boundary(p.ships,{positions:p.positions},{...t.prior,holder:swap(t.prior.holder)}):{stage:'OPEN'};
  const a=t.boundary;
  assert.equal(a.stage,b.stage);
  assert.equal(swap(a.control),b.control);
  assert.equal(swap(a.score?.winner),b.score?.winner);
  assert.equal(a.score?.count,b.score?.count);
  assert.equal(a.score?.reason,b.score?.reason);
}
async function check() {
  const out={n:0,transforms:0,mini:0,open50:{},rescue375:{},weakZero:[],C:{},named:{}};
  const held=new Set(require('./full-p6.json').c.opened),risk=new Set(require('./measurements-p7.json').log.map(t=>t.i));
  for await(const t of archive()) {
    out.n++;
    if(t.source==='historical'&&held.has(t.id)) bump(out.open50,t.grade);
    if(t.source==='historical'&&risk.has(t.id)) bump(out.rescue375,t.grade);
    for(const mode of ['flip','rename','reverse']) {transform(t,mode);out.transforms++;}
    for(const g of t.groups.filter(g=>g.kind!=='UNIQUE')) {
      const mini=prepare(g.mini.rows),m=mini.groups.find(h=>h.kind===g.kind);
      assert(m);
      assert.deepEqual(code([m]),code([g.mini.group]));
      out.mini++;
      if(t.source==='finite'&&!g.trace.weak.length) out.weakZero.push(t.id);
      if(t.source==='P9') out.named[t.id]={facts:g.facts,minimum:g.mini.rows,
        branches:g.branches,proposals:g.trace.proposals};
      if(g.kind==='SPLIT') {
        const {flight,greatest}=g.trace.proposals;
        if(flight.length===1&&greatest.length===1) assert.deepEqual(flight,greatest);
        if(flight.length===1) bump(out.C,'flight');
        if(greatest.length===1) bump(out.C,'greatest');
      }
    }
  }
  assert.equal(out.n,require('./archive-p10.json').n);
  return out;
}
module.exports={transform,check};
if(require.main===module) check().then(x=>console.log(JSON.stringify(x,null,2)));
