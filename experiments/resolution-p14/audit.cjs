'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {inspect,byPolicy,policies}=require('./study.cjs');
const {all,canonical}=require('./inputs.cjs');
const {other}=require('../battle-simulation/model.cjs');
const bump=(d,k)=>d[k]=(d[k]||0)+1;
function stats() {
  return {n:0,types:{},empty:{},split:{},mirror:{},draw:{},rules:byPolicy(()=>({types:{},transition:{},risks:{}}))};
}
function count(d,p) {
  d.n++;bump(d.types,p.kind);
  if(!p.groups) return;
  for(const g of p.groups) {
    if(g.kinds.strict==='EMPTY') {
      const cls=[g.role,g.weak.length,g.kinds.vacancy,g.kinds.robust,g.kinds.combined];
      bump(d.empty,cls.join('/'));
    }
    if(g.kinds.strict==='SPLIT') {
      bump(d.split,[g.role,g.branches.strict.length,g.kinds.active,g.kinds.fixed].join('/'));
      if(g.mirror) bump(d.mirror,[g.fixedStrict,g.neutral].join('/'));
    }
  }
  for(const [k,v] of Object.entries(p.draw)) if(v===true) bump(d.draw,k);
  for(const k of policies) {
    const t=d.rules[k];
    bump(t.types,p.outcomes[k].kind);bump(t.transition,p.kind+'>'+p.outcomes[k].kind);
    for(const risk of p.risks[k]) bump(t.risks,risk);
  }
}
// Compare complete sets, including cases with more than one board.
function normalized(p,rename=x=>x,flip=x=>x) {
  if(!p.groups) return [p.kind,p.raw];
  const ids=a=>a.map(rename).sort(),board=a=>a.map(([i,c,k,at])=>[rename(i),flip(c),k,at]).sort();
  const encode=a=>JSON.stringify([ids(a.excluded),ids(a.moves),ids(a.dead),
    a.positions.map(([id,c])=>[rename(id),c]).sort(),a.wings,ids(a.veto)]);
  const values=p.states.map(t=>JSON.stringify([board(t.board),ids(t.dead),t.used.map(flip).sort(),
    t.stage,flip(t.control),t.score.active,flip(t.score.holder),t.score.count,flip(t.score.winner),t.score.reason,
    t.occurrence,t.next.map(([side,n,h,w])=>[flip(side),n,ids(h),w]).sort()]));
  return [p.kind,p.groups.map(g=>JSON.stringify([ids(g.ids),g.role,g.weak.map(encode).sort(),
    policies.map(k=>g.branches[k].map(j=>encode(g.weak[j])).sort())])).sort(),
    policies.map(k=>[p.outcomes[k].kind,p.outcomes[k].states.map(j=>values[j]).sort(),p.risks[k]])];
}
function transform(t,p,mode) {
  const change=c=>mode==='flip'&&['red','blue'].includes(c)?other(c):c;
  const labels=new Map(t.rows.map(([id],j)=>[id,mode==='rename'?'u'+(t.rows.length-j):id]));
  const name=id=>labels.get(id);
  const rows=t.rows.map(([id,c,k,at,to,n])=>[name(id),change(c),k,at,...(to?[to.startsWith('+')?'+'+name(to.slice(1)):to,n]:[])]);
  if(mode==='reverse') rows.reverse();
  const q=inspect(rows,{prior:{...t.prior,holder:change(t.prior.holder)},reverse:mode==='reverse'});
  assert.deepEqual(normalized(p,name,change),normalized(q),t.source+' '+t.id+' '+mode);
}
async function run() {
  const seen=new Map(),out={n:0,transforms:0,archive:stats(),distinct:stats(),L2:stats(),oldL2:stats(),minima:stats(),sources:{},samples:{}};
  const fp=fs.openSync('records.jsonl.gz','w');let chunk='';
  function flush() {if(chunk) fs.writeFileSync(fp,zlib.gzipSync(chunk,{level:4}));chunk='';}
  for await(const t of all()) {
    const n=++out.n,key=canonical(t.rows,t.prior),duplicate=seen.get(key);
    const p=inspect(t.rows,{prior:t.prior});
    const src=out.sources[t.source]??={records:0,first:0,types:{}};
    src.records++;bump(src.types,p.kind);
    if(n<=74430) count(out.archive,p);
    if(t.source==='mini-P10') count(out.minima,p);
    if(!duplicate) {
      seen.set(key,n);src.first++;
      count(out.distinct,p);
      if(p.L2&&p.groups) {
        count(out.L2,p);
        if(n<=74430) count(out.oldL2,p);
        for(const k of policies) for(const flag of [p.kind+'>'+p.outcomes[k].kind,...p.risks[k]]) {
          const id=k+' '+flag,old=out.samples[id];
          if(!old||t.rows.length<old.size) out.samples[id]={n,size:t.rows.length,source:t.source,id:t.id};
        }
      }
      for(const mode of ['reverse','rename','flip']) {transform(t,p,mode);out.transforms++;}
    }
    chunk+=JSON.stringify({n,duplicate,...t,...p})+'\n';
    if(chunk.length>1000000) flush();
    if(n%10000===0) console.error(n,seen.size);
  }
  flush();fs.closeSync(fp);
  assert.deepEqual(out.oldL2.types,require('../resolution-p13/audit.json').L2.B.kinds);
  fs.writeFileSync('summary.json',JSON.stringify(out,null,2)+'\n');
  console.log(out.n,out.distinct.n,out.L2.n,out.L2.types,out.L2.draw);
}
module.exports={run,transform,normalized};
if(require.main===module) run();
