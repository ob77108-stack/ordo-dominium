'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {analyze,models,signature,grade}=require('./solver.cjs');
const {inputs,canonical}=require('./inputs.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {other}=require('../battle-simulation/model.cjs');
const inc=(d,k,n=1)=>d[k]=(d[k]||0)+n;
const byModel=fn=>Object.fromEntries(models.map(m=>[m,fn(m)]));
function bucket() {
  return byModel(()=>({kinds:{},vsB:{},risks:{},empty:{},split:{},weak:{},end:{}}));
}
const code=g=>g.strict.map(signature).sort();
function risks(base,p) {
  const events=new Set(),a=base.state,b=p.state;
  for(const [i,g] of base.groups.entries()) {
    const h=p.groups[i];
    assert.deepEqual(g.ids,h.ids);
    if(!g.facts||!h.facts) continue;
    for(const [field,risk] of [['active','lost'],['off','restored'],['dead','saved'],['live','killed'],['moves','displaced']])
      if(g.facts[field].some(id=>!h.facts[field].includes(id))) events.add(risk);
    if(JSON.stringify(code(g))!==JSON.stringify(code(h))) events.add('branchChange');
  }
  if(a&&b) {
    if(JSON.stringify(a.board)!==JSON.stringify(b.board)) events.add('board');
    if(a.control!==b.control) events.add('control');
    if(a.score.winner!==b.score.winner) {
      events.add('winner');
      if(a.score.winner==='draw') events.add('fromDraw');
      if(b.score.winner==='draw') events.add('toDraw');
    }
    if(a.score.reason==='DOMINIUM'&&b.score.reason!=='DOMINIUM') events.add('lostHold');
    if(b.score.reason==='DOMINIUM'&&a.score.reason!=='DOMINIUM') events.add('newHold');
  }
  return [...events];
}
function count(d,p,ref,events) {
  inc(d.kinds,p.kind);inc(d.vsB,ref.kind+'>'+p.kind);
  for(const e of events) inc(d.risks,e);
  inc(d.end,p.state?.score.winner||p.state?.stage||'OPEN');
  if(p.groups.some(g=>g.strict.some(a=>a.extra))) inc(d.risks,'excess');
  if(p.groups.some(g=>g.strict.some(a=>a.residual))) inc(d.risks,'residual');
  for(const g of p.groups) {
    if(g.kind==='EMPTY') {
      inc(d.empty,(g.cycle.length?'cycle':'tree')+'-'+grade(g.weak));
    } else {
      if(g.weak.length>g.strict.length) {
        inc(d.weak,'expanded');
        if(g.weak.some(a=>g.facts.active.some(id=>a.excluded.includes(id)))) inc(d.weak,'lost');
        if(g.weak.some(a=>g.facts.dead.some(id=>!a.dead.includes(id)))) inc(d.weak,'saved');
        if(g.weak.some(a=>g.facts.live.some(id=>a.dead.includes(id)))) inc(d.weak,'killed');
      }
      if(g.kind!=='SPLIT') continue;
      const all=g.strict.filter(a=>g.strict.every(b=>a.excluded.every(id=>b.excluded.includes(id))));
      const ring=g.cycle.length?g.strict.filter(a=>g.cycle.every(id=>a.moves.includes(id))):[];
      const unique=a=>['UNIQUE','SAME'].includes(grade(a));
      const g1=unique(all),g2=unique(ring);
      inc(d.split,g1&&g2?(JSON.stringify(all[0].positions)===JSON.stringify(ring[0].positions)?'agree':'conflict'):
        g1?'greatest':g2?'flight':'neither');
    }
  }
}
function transform(rows,prior,p,m,mode) {
  const flip=c=>mode==='flip'&&['red','blue'].includes(c)?other(c):c;
  const labels=new Map(rows.map(([id],j)=>[id,mode==='rename'?'u'+(rows.length-j):id]));
  const name=id=>labels.get(id);
  const ts=rows.map(([id,c,k,at,to,n])=>[name(id),flip(c),k,at,...(to?[to.startsWith('+')?'+'+name(to.slice(1)):to,n]:[])]);
  if(mode==='reverse') ts.reverse();
  const q=analyze(ts,m,{prior:{...prior,holder:flip(prior.holder)},diagnostic:true,reverse:mode==='reverse'});
  assert.equal(p.kind,q.kind);assert.equal(p.admissible,q.admissible);
  function proof(t,f) {
    const ids=a=>a.map(f).sort();
    return t.groups.map(g=>JSON.stringify([ids(g.ids),g.kind,g.weak.map(a=>JSON.stringify(
      [ids(a.excluded),ids(a.moves),ids(a.dead),a.positions.map(([id,c])=>[f(id),c]).sort(),a.wings,ids(a.veto),a.extra])).sort()])).sort();
  }
  assert.deepEqual(proof(p,name),proof(q,x=>x));
  const a=p.state,b=q.state;
  if(a) {
    assert.equal(a.stage,b.stage);assert.equal(flip(a.control),b.control);
    for(const k of ['active','holder','winner','count','reason']) assert.equal(flip(a.score[k]),b.score[k]);
    assert.deepEqual(a.used.map(flip).sort(),b.used);
    assert.deepEqual(a.board.map(([i,c,k,at])=>[name(i),flip(c),k,at]).sort(),b.board);
  }
}
async function run() {
  const out={sources:{},archive:bucket(),minima:bucket(),unique:bucket(),L2:bucket(),invalid:bucket(),triangles:bucket(),named:{},examples:{},n:0,distinct:0,mirrors:0};
  const seen=new Map(),lines=[];
  for await(const t of inputs()) {
    const {rows,prior=initial,source,id}=t;
    const key=canonical(rows,prior),dup=seen.get(key);
    const n=++out.n;
    if(!dup) {seen.set(key,n);out.distinct++;}
    const sourceStats=out.sources[source]??={records:0,new:0,invalid:0};
    sourceStats.records++;sourceStats.new+=Number(!dup);
    const plans=byModel(m=>analyze(rows,m,{diagnostic:true,prior})),ref=plans.B;
    sourceStats.invalid+=Number(!ref.admissible);
    if(ref.admissible&&t.groups) {
      assert.equal(ref.kind,t.grade,source+'-'+id);
      assert.deepEqual(ref.groups.map(code),t.groups.map(g=>g.branches.map(signature).sort()));
      if(ref.state) {
        assert.deepEqual(ref.state.score,t.boundary.score);
        assert.equal(ref.state.stage,t.boundary.stage);
      }
    }
    if(ref.admissible&&t.expected) assert.deepEqual(code(ref.groups.find(g=>g.kind===t.expected.kind)),t.expected.branches.map(signature).sort());
    const detail={n,source,id,duplicateOf:dup,admissible:ref.admissible,L2:ref.L2};
    for(const m of models) {
      const p=plans[m],events=risks(ref,p);
      if(!dup) {
        for(const mode of ['flip','rename','reverse']) {transform(rows,prior,p,m,mode);out.mirrors++;}
        count(ref.admissible?out.unique[m]:out.invalid[m],p,ref,events);
        if(ref.L2&&ref.admissible) {
          count(out.L2[m],p,ref,events);
          const markers=[...events,ref.kind+'>'+p.kind];
          for(const k of markers) {
            const tag=m+'-'+k,old=out.examples[tag];
            if(!old||old.rows.length>rows.length) out.examples[tag]={n,source,id,rows,prior};
          }
        }
      }
      if(t.series&&ref.admissible) count(out.archive[m],p,ref,events);
      if(source==='mini-P10'&&ref.admissible) count(out.minima[m],p,ref,events);
      if(source==='P11-triangle') count(out.triangles[m],p,ref,events);
      detail[m]=[p.kind,p.state?.score,events];
    }
    if(['named','controls'].includes(source)||id==='anchors-252'||source==='P11-triangle'&&ref.kind!=='UNIQUE')
      out.named[source+'-'+id]={rows,prior,...detail};
    lines.push(JSON.stringify(detail));
    if(n%10000===0) console.error(n,seen.size);
  }
  fs.writeFileSync('ledger.jsonl.gz',zlib.gzipSync(lines.join('\n')+'\n'));
  fs.writeFileSync('audit.json',JSON.stringify(out,null,2)+'\n');
  console.log(out.n,out.distinct,out.mirrors);
}
module.exports={run,transform,risks};
if(require.main===module) run();
