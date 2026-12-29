'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {valid,fits,submit}=require('./common.cjs');
const {archive}=require('../battle-simulation/inspect-p10.cjs');
const {prepare}=require('../battle-simulation/finality-p10.cjs');
const {check,shape}=require('../command-p11/replay.cjs');
const {formation}=require('../command-p11/tactics.cjs');
const {controls}=require('../battle-simulation/controls-p9.cjs');
const {fixtures}=require('../battle-simulation/fixtures-p5.cjs');
const {drop}=require('../battle-simulation/probes-p6.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {boundary}=require('../battle-simulation/review-p9.cjs');
const bump=(o,k)=>o[k]=(o[k]||0)+1;
function verify(rows,prior=initial) {
  const before=check(rows,prior);
  const admissible=valid(rows),L2=fits(rows);
  const submission=L2?submit(rows):null;
  if(L2) assert.equal(submission.ok,admissible);
  if(admissible) {
    const p=prepare(submission?.rows||rows);
    assert.deepEqual(p.groups,before.groups);
    const score=p.B?boundary(p.ships,{positions:p.positions},prior):{stage:'OPEN'};
    assert.deepEqual(score,before.boundary);
  }
  return {before,L2,admissible,after:admissible?before.grade:'REJECTED',
    rejected:submission?.ok===false?submission.source:undefined,
    guarantees:!admissible?'not-executed':before.grade==='EMPTY'?'no-solution':'preserved',
    changed:!admissible,newBranch:false,ambiguous:!admissible?null:['SAME','SPLIT'].includes(before.grade),
    artificialRescue:false,dominium:!admissible?'not-executed':before.boundary.stage==='OPEN'?'open':'unchanged'};
}
function* combinations(options,items=[]) {
  if(!options.length) {yield items;return;}
  for(const t of options[0]) {
    const limit={carrier:1,battleship:1,cruiser:2,battlecruiser:2,corvette:8}[t]||4;
    if(items.filter(x=>x===t).length<limit) yield* combinations(options.slice(1),[...items,t]);
  }
}
function series() {
  const V='corvette',K='cruiser',L='battlecruiser',H='carrier',T='battleship',straight=[L,T,H];
  const families={triangle:[[1,2,0],[straight,straight,[K,V,T,H]]],
    chain:[[1,2,null],[straight,straight,[K,V,T,H]]],fan:[[1,null,1],[straight,straight,straight]],
    chain4:[[1,2,3,null],Array(4).fill(straight)],ring4:[[1,2,3,0],Array(4).fill(straight)]};
  const old=require('../command-p11/tactics.json'),result={},cycles=[];
  for(const [name,[targets,options]] of Object.entries(families)) {
    const d=result[name]={n:0,types:{},admitted:0,opened:0};
    for(const units of combinations(options)) for(const a of combinations(options.map(()=>[null,V,K,H,T]))) {
      if(a.filter(Boolean).length>3) continue;
      const rows=formation(units,targets,a),r=verify(rows);
      bump(d.types,r.before.grade);d.n++;d.admitted+=Number(r.admissible);
      if(r.admissible&&r.after!=='UNIQUE') d.opened++;
      if(!r.admissible&&r.before.grade!=='UNIQUE') {
        const cuts=rows.filter(t=>t[4]?.startsWith('+')).map(t=>verify(drop(rows,t[0])));
        assert(cuts.every(t=>t.after==='UNIQUE'));
        cycles.push({name,id:d.n,...r,cuts});
      }
    }
    assert.equal(d.n,old.data[name].n);
    assert.deepEqual(d.types,old.data[name].types);
  }
  for(const t of old.fans) {
    const r=verify(t.rows);
    assert.deepEqual(r.before.groups,t.groups);assert.equal(r.after,'UNIQUE');
  }
  return {result,cycles,fans:old.fans.length};
}
async function run() {
  const counts={n:0,L2:0,before:{},after:{},dominium:{},support:0},lines=[],anchors=[],named={};
  let next=0;
  const full={n:0,pair:0,cycle:0,relay:0,legalSupport:{},legalRelay:{},cycleConflict:{},nonpair:[]};
  for await(const t of archive()) {
    const q=shape(t.rows);
    full.n++;
    for(const k of ['pair','cycle','relay']) full[k]+=Number(q[k]);
    assert.equal(valid(t.rows),!q.cycle);
    if(q.cycle&&!q.pair) full.nonpair.push({source:t.source,id:t.id,grade:t.grade,L2:fits(t.rows)});
    if(t.rows.some(r=>r[4]?.startsWith('+'))) {
      const current=prepare(t.rows);
      assert.deepEqual(current.groups,t.groups.map(({trace,mini,...g})=>g));
      for(const g of current.groups) {
        const part=t.rows.filter(r=>g.ids.includes(r[0]));
        if(!part.some(r=>r[4]?.startsWith('+'))) continue;
        if(!valid(part)) bump(full.cycleConflict,g.kind);
        if(!q.cycle) {
          bump(full.legalSupport,g.kind);
          if(shape(part).relay) bump(full.legalRelay,g.kind);
        }
      }
    }
    for(const [i,g] of t.groups.entries()) {
      if(!g.mini) continue;
      const {rows,group}=g.mini,r=verify(rows);
      assert.deepEqual(r.before.groups.find(h=>h.kind===group.kind),group);
      const {before,...flags}=r;
      lines.push(JSON.stringify({n:++next,source:t.source,id:t.id,component:i,rows,before:before.grade,
        boundary:before.boundary,facts:group.facts,...flags}));
      counts.n++;counts.L2+=Number(r.L2);bump(counts.before,before.grade);bump(counts.after,r.after);
      bump(counts.dominium,r.dominium);
      if(rows.some(t=>t[4]?.startsWith('+'))) counts.support++;
      if(!r.admissible) {
        const v=verify(t.rows);
        const single=['A','B'].map(id=>verify(drop(t.rows,id)));
        assert(single.every(t=>t.after==='UNIQUE'));
        anchors.push({id:t.id,...v,single});
      }
    }
  }
  for(const [k,v] of Object.entries(require('../command-p11/replay.json').all)) assert.equal(full[k],v);
  const p11=require('../command-p11/replay.json').minimal;
  assert.equal(counts.n,p11.n);assert.equal(counts.L2,p11.L2);
  assert.deepEqual(counts.before,p11.types);
  assert.deepEqual(anchors.map(t=>t.id),p11.rejected);
  for(const c of [...controls,{name:'SECOND',rows:fixtures.second},{name:'75426-full',rows:require('../battle-simulation/phases.cjs').phase(75426)}])
    named[c.name]=verify(c.rows,c.prior);
  const trials=series();
  fs.writeFileSync('ledger.jsonl.gz',zlib.gzipSync(lines.join('\n')+'\n'));
  fs.writeFileSync('results.json',JSON.stringify({counts,full,named,anchors,...trials},null,2)+'\n');
  console.log(counts,trials.result,trials.cycles.length);
}
module.exports={verify,series};
if(require.main===module) run();
