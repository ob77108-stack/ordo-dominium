'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {isDeepStrictEqual:eq}=require('node:util');
const {solve}=require('./law.cjs');
const {verify,mirror}=require('./check.cjs');
const {records}=require('../resolution-p14/read.cjs');
const {intersection}=require('../battle-simulation/finality-p10.cjs');
const {position}=require('../battle-simulation/model.cjs');
const {required,plain}=require('./polygon.cjs');
const choices=['C','D'];
function ready() {
  const polygon=require('./polygon.json'),ordinary=require('./ordinary.json'),ch=require('./challenges.json');
  assert(fs.existsSync('PROOF.md'));
  for(const m of choices) {
    for(const n of required)assert(polygon[n].models[m].final);
    for(const n of Object.keys(plain))assert.equal(ordinary[n].models[m].comparison,'MATCH');
    assert(ch.tests.screen.models[m].comparison==='MATCH');
    assert(ch.tests.holdL.models[m].final&&ch.sessions[m].spent[4].score.reason==='threefold');
  }
}
const bump=(d,k)=>d[k]=(d[k]||0)+1;
const result=t=>t.score.winner||'play';
function diff(t,p) {
  const olds=t.outcomes.strict.states.map(i=>t.states[i]);
  const v=p.final,fields=olds.length===1?Object.keys({...olds[0],...v}).filter(k=>k!=='rules'&&!eq(olds[0][k],v[k])):[];
  const change=olds.length===0?'EMPTY':olds.some(u=>eq({...u,rules:null},{...v,rules:null}))?'match':'new';
  const flags=[];
  if(olds.length){
    if(olds.every(u=>u.control!==v.control))flags.push('control');
    if(olds.every(u=>result(u)!==result(v)))flags.push('result');
    if(olds.every(u=>u.score.winner==='red'&&v.score.winner==='blue'||u.score.winner==='blue'&&v.score.winner==='red'))flags.push('opposite');
    if(olds.every(u=>u.score.winner!=='draw')&&v.score.winner==='draw')flags.push('draw');
  }
  // Old guarantees are measured against R only. W in an EMPTY is not a guarantee.
  const losses={};
  if(olds.length)for(const g of t.groups) {
    for(const k of ['active','off','moves','dead','live','identical']) {
      const bad=g.known[k].filter(id=>k==='live'?p.dead.includes(id):k==='identical'?
        !p.positions.some(u=>u[0]===id[0]&&u[1]===id[1]):!p[k].includes(id));
      if(bad.length)(losses[k]??=[]).push(...bad);
    }
  }
  const exact=olds.length>0&&t.groups.every(g=>g.branches.strict.some(j=>{
    const a=g.weak[j],r=p.groups.find(u=>u.ids.includes(g.ids[0]));
    return eq(a.excluded,r.off)&&['dead','moves','positions','wings'].every(k=>eq(a[k],r[k]));
  }));
  return {change,fields,flags,losses,exact};
}
function facts(rows,p) {
  const a={excluded:p.off,moves:p.moves,positions:p.positions,dead:p.dead};
  const known=intersection(position(rows),[a]);
  assert.deepEqual(known.active,p.active);assert.deepEqual(known.identical,p.positions);
  return known;
}
function stats(){return {total:0,types:{},ends:{},oldLoss:{},checks:0,twoBattles:0,contacts:0,examples:{}};}
async function audit() {
  ready();
  const data={count:0,C:stats(),D:stats(),different:{},explain:{}};
  const list=['P14\tstrict\tmodel\tprojection\tsameOldAssignments\tresult\tcontrol\tflags\toldGuaranteesChanged'];
  const changes=['P14\tstrict\tmodel\tprevious\tcurrent\tfields\toldBoard\tnewBoard\toldLosses\tnewLosses'];
  const board=t=>t.board.map(([i,,,at])=>i+'@'+at).join(',');
  for await(const t of records()){
    if(!t.L2||t.duplicate||!t.groups)continue;
    const {prior,rows,kind,n}=t;
    data.count++;
    const pair={};
    for(const m of choices) {
      const p=solve(rows,m,{prior}),v=pair[m]=p.final,delta=diff(t,p);
      const d=data[m];d.total++;
      const twice=verify(rows,p);
      facts(rows,p);
      if(twice.length)d.twoBattles++;
      if(p.groups.some(g=>g.log.some(e=>e.phase==='contact')))d.contacts++;
      for(const mode of ['mirror','rename','reverse']) {mirror(rows,prior,p,mode);d.checks++;}
      const q=d.types[kind]??={n:0,match:0,new:0,EMPTY:0,exact:0,flags:{},guarantees:{},outcomes:{}};
      q.n++;q[delta.change]++;if(delta.exact)q.exact++;
      bump(q.outcomes,result(v));bump(d.ends,v.score.reason||v.stage+'-next');
      for(const k of delta.flags)bump(q.flags,k);
      for(const k of Object.keys(delta.losses)){bump(d.oldLoss,k);bump(q.guarantees,k);}
      for(const flag of [delta.change,...delta.flags,...Object.keys(delta.losses)]) {
        const key=kind+'-'+flag,old=d.examples[key];
        if(!old||old.length>rows.length)d.examples[key]={n,length:rows.length};
      }
      list.push([n,kind,m,delta.change,delta.exact,result(v),v.control||'-',delta.flags.join(),Object.keys(delta.losses).join()].join('\t'));
      if(delta.fields.length){
        const before=t.states[t.outcomes.strict.states[0]];
        changes.push([n,kind,m,result(before),result(v),delta.fields.join(),board(before),board(v),before.dead.join(),v.dead.join()].join('\t'));
      }
    }
    if(!eq({...pair.C,rules:null},{...pair.D,rules:null}))bump(data.different,kind);
  }
  for(const m of choices)assert.deepEqual(Object.fromEntries(Object.entries(data[m].types).map(([k,v])=>[k,v.n])),
    {UNIQUE:21232,SAME:604,SPLIT:9746,EMPTY:6856});
  assert.equal(data.count,38438);
  fs.writeFileSync('archive.json',JSON.stringify(data,null,2)+'\n');
  fs.writeFileSync('results.tsv',list.join('\n')+'\n');
  fs.writeFileSync('changed.tsv',changes.join('\n')+'\n');
}
async function read(id) {
  const t=await require('../resolution-p14/read.cjs').find(id);
  const variants={};
  for(const m of choices) {
    const p=solve(t.rows,m,{prior:t.prior});
    variants[m]={...p,twice:verify(t.rows,p),facts:facts(t.rows,p),difference:diff(t,p)};
  }
  return {n:t.n,source:t.source,id:t.id,rows:t.rows,prior:t.prior,strict:t.kind,
    old:t.outcomes.strict.states.map(i=>t.states[i]),variants};
}
module.exports={diff,facts,audit,read};
if(require.main===module) {
  if(process.argv[2])read(process.argv[2]).then(t=>console.log(JSON.stringify(t,null,2)));
  else audit();
}
