'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {records}=require('../resolution-p14/read.cjs');
const {position}=require('../battle-simulation/model.cjs');
const {components}=require('../battle-simulation/global.cjs').tools;
const {local}=require('../resolution-p13/solver.cjs');
const {research,receipt}=require('./models.cjs');
const file=name=>__dirname+'/'+name;
const json=JSON.stringify;
const bump=(obj,k)=>obj[k]=(obj[k]||0)+1;
function writer(name) {
  let data='';
  const fd=fs.openSync(file(name+'.jsonl.gz'),'w');
  function flush() {if(data)fs.writeSync(fd,zlib.gzipSync(data,{level:5}));data='';}
  return {append(t){data+=json(t)+'\n';if(data.length>1000000)flush();},end(){flush();fs.closeSync(fd);}};
}
// Removing an order leaves its hull at home. No removal in a played WEGO.
function minima(rows,goal) {
  const orders=rows.filter(t=>t[4]).map(t=>t[0]),found=[];
  let checked=0;
  for(let n=0;n<=orders.length;n++) {
    for(let i=0;i<2**orders.length;i++) {
      const ids=orders.filter((_,j)=>i&(1<<j));
      if(ids.length!==n)continue;
      const subset=rows.flatMap(r=>!r[4]||ids.includes(r[0])?[r]:r[3]?[r.slice(0,4)]:[]);
      const states=components(position(subset)).map(s=>local(s,'B').kind);
      const kind=['EMPTY','SPLIT','SAME'].find(k=>states.includes(k))||'UNIQUE';
      checked++;
      if(kind===goal)found.push(ids);
    }
    if(found.length)return {n,checked,found};
  }
  throw Error(goal);
}
function report(p,v) {
  const scores=v.states.map(i=>p.pool[i].score.winner||'play');
  const sets=new Set(v.histories.map(a=>json(a.excluded)));
  return {h:v.histories.length,s:v.states.length,f:v.fixed.length,
    common:v.common,results:[...new Set(scores)].sort(),sets:sets.size,
    sizes:[...new Set(v.histories.map(a=>a.excluded.length))]};
}
async function run(){
  const stats={total:0,mini:{},strict:{},C:{},combined:{},survive:{},sets:{},states:{},residual:{},
    fixed:{},surviveFixed:{},scores:{},cores:{},conditional:{},emptyOther:0,example:{},partial:{},mirror:{},localFixed:{},changed:{},checks:0};
  const indices=fs.readFileSync(file('../carrier-p15/plans.tsv'),'utf8').trim().split('\n').slice(1);
  const plans=new Map(indices.map(l=>[Number(l.split('\t')[0]),l.split('\t')]));
  const split=writer('split'),empty=writer('empty'),mini=writer('mini');
  const tsv=['P14\tstrict\thistories\tstates\tC.histories\tC.states\tC.sets\tfixed\tcombined\tcombined.histories\tcombined.states\tcombined.fixed\tmask\tP15.D'];
  for await(const t of records()) {
    const row=plans.get(t.n),isMini=t.source==='mini-P10'&&t.kind==='EMPTY';
    if(!row&&!isMini)continue;
    const p=research(t.rows,{prior:t.prior,diagnostic:!row});
    assert.equal(p.kind,t.kind);
    for(const [j,g] of p.groups.entries())assert.deepEqual(g.weak.length,t.groups[j].weak.length);
    if(isMini){
      bump(stats.mini,p.L2?'L2':'over');
      mini.append({n:t.n,id:t.id,ref:t.duplicate||t.n,L2:p.L2,rows:p.rows,groups:p.groups,
        minimum:minima(p.rows,p.kind)});
    }
    if(!row)continue;
    assert.deepEqual([p.mask+'',p.kind,p.legacy.kind],[row[3],row[4],row[5]]);
    assert.equal(row[9],p.mask?'INVALID':p.legacy.kind);
    stats.total++;plans.delete(t.n);
    bump(stats.strict,p.kind);bump(stats.C,p.C.kind);bump(stats.combined,p.legacy.kind);
    for(const m of 'ABCDE'){
      assert.equal(!!receipt(p,m),(m==='C'?p.C:p.A).states.length===1);stats.checks++;
    }
    if(p.kind==='UNIQUE'||p.kind==='SAME')continue;
    const a=report(p,p.A),c=report(p,p.C),l=report(p,p.legacy);
    const rec={n:t.n,source:t.source,id:t.id,rows:p.rows,prior:p.prior,mask:p.mask,symmetries:p.symmetries,
      groups:p.groups,pool:p.pool,A:p.A,C:p.C,combined:p.legacy};
    tsv.push([t.n,p.kind,a.h,a.s,c.h,c.s,c.sets,a.f,p.legacy.kind,l.h,l.s,l.f,p.mask,row[9]].join('\t'));
    if(p.kind==='EMPTY'){
      rec.minimum=minima(p.rows,'EMPTY');bump(stats.cores,rec.minimum.n);
      bump(stats.conditional,p.legacy.kind);
      if(p.groups.some(g=>g.terminal==='POSITION'&&g.common.active.length))stats.emptyOther++;
      empty.append(rec);
    }else{
      bump(stats.states,[a.h,a.s]);bump(stats.fixed,a.f);bump(stats.scores,a.results);
      bump(stats.sets,[c.h,c.s,c.sets,c.sizes.length]);bump(stats.changed,[a.results.join('/'),c.results.join('/')]);
      const partial=p.A.histories.some(h=>json(h.positions)===json(a.common.identical));
      bump(stats.partial,[partial,a.common.live.length>a.common.identical.length]);
      for(const [label,yes] of Object.entries({unequal:c.sizes.length>1,partial,mobile:a.common.live.length>a.common.identical.length,
        forcedWin:a.results.length===1&&['red','blue'].includes(a.results[0]),nonfixed:!a.f})) {
        if(yes&&(!stats.example[label]||p.rows.length<stats.example[label].rows.length)) stats.example[label]={n:t.n,rows:p.rows};
      }
      split.append(rec);
    }
    if(p.legacy.kind==='SPLIT') {
      bump(stats.residual,[p.kind,l.h,l.s]);
      if(!p.mask){
        bump(stats.survive,[p.kind,l.h,l.s,l.sets]);bump(stats.surviveFixed,l.f);
        for(const g of p.groups)if(g.mirror&&g.combined.length>1)bump(stats.localFixed,g.localFixed.combined.length);
        bump(stats.mirror,p.groups.some(g=>g.mirror&&g.combined.length>1));
      }
    }
  }
  split.end();empty.end();mini.end();
  assert.equal(plans.size,0);
  assert.deepEqual(stats.strict,require('../carrier-p15/summary.json').models.A.strict);
  assert.deepEqual(stats.mini,{L2:9901,over:45});
  fs.writeFileSync(file('index.tsv'),tsv.join('\n')+'\n');
  fs.writeFileSync(file('summary.json'),json(stats,null,2)+'\n');
  console.log(stats);
}
module.exports={minima,run};
if(require.main===module)run();
