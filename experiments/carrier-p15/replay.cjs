'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {records}=require('../resolution-p14/read.cjs');
const {inspect}=require('../resolution-p14/study.cjs');
const {flags,forbidden,byModel,models}=require('./gate.cjs');
const bump=(obj,k)=>obj[k]=(obj[k]||0)+1;
const counters=()=>({strict:{},combined:{},split:{},empty:{},ends:{},opposite:0});
const outcomes=(p,k)=>p.outcomes[k].states.map(i=>p.states[i]);
function variants(rows) {
  const ids=new Map(rows.map(([id],j)=>[id,'m'+(rows.length-j)]));
  const move=c=>!c?c:String.fromCharCode(139-c.charCodeAt(0))+(11-Number(c.slice(1)));
  return [
    rows.toReversed(),
    rows.map(([i,c,...r])=>[i,c==='red'?'blue':'red',...r]),
    rows.map(([i,c,k,a,t,n])=>[ids.get(i),c,k,a,t?.startsWith('+')?'+'+ids.get(t.slice(1)):t,n]),
    rows.map(([i,c,k,a,t,n])=>[i,c,k,move(a),t?.startsWith('+')?t:move(t),n]),
    rows.map(([i,c,k,a,t,n])=>[i,c,k,a,t,t?10000-n:n])
  ];
}
function classify(p,rows) {
  const g=p.groups.find(g=>g.kinds.combined==='SPLIT');
  const units=rows.filter(r=>g.ids.includes(r[0]));
  const mirror=!!g.mirror;
  return [p.kind,mirror?'mirror':g.cycle.length?'cycle':'tree',
    units.some(r=>r[2]==='carrier')?'carrier':units.some(r=>!r[3])?'wingOnly':'otherHull',
    new Set(units.map(r=>r[2])).size===1?units[0][2]:'mixed'].join('/');
}
function aggregate(stat,p,ban) {
  const a=p.kind,b=p.outcomes.combined.kind;
  bump(stat.strict,ban?'INVALID':a);bump(stat.combined,ban?'INVALID':b);
  if(a==='EMPTY') bump(stat.empty,ban?'INVALID':b);
  if(b==='SPLIT') bump(stat.split,ban?'INVALID':a);
  if(ban) return;
  const z=outcomes(p,'strict'),w=new Set(z.map(t=>t.score.winner));
  if(w.has('red')&&w.has('blue'))stat.opposite++;
  if(z.length===1) bump(stat.ends,z[0].score.reason||'continue-'+z[0].stage);
}
async function replay() {
  const stats={paired:{},outside:{},alternatives:{},total:0,checked:0,L2:0,masks:{},splitMasks:{},emptyMasks:{},mini:{},
    models:byModel(counters),splits:{},unchanged:{},examples:{},transforms:0};
  const log=['record\tsource\tid\tmask\tstrict\tcombined\tA\tB\tC\tD'];
  for await(const t of records()) {
    stats.total++;
    const mini=t.source==='mini-P10';
    // Preserve each reference to an EMPTY minimum even when duplicated.
    if(t.duplicate&&!(mini&&t.kind==='EMPTY')) continue;
    const mask=flags(t.rows);
    const p=inspect(t.rows,{prior:t.prior});
    assert.equal(p.kind,t.kind);
    if(p.groups) {
      for(const field of ['groups','states','outcomes','risks','draw'])
        assert.deepEqual(JSON.parse(JSON.stringify(p[field])),t[field],t.n+' '+field);
    }
    if(mini&&p.kind==='EMPTY') bump(stats.mini,(p.L2?'L2':'over')+'/'+mask);
    if(t.duplicate)continue;
    stats.checked++;
    for(const v of variants(t.rows)) {assert.equal(flags(v),mask);stats.transforms++;}
    if(!p.L2||!p.groups) continue;
    stats.L2++;
    bump(stats.masks,mask);
    const split=p.outcomes.combined.kind==='SPLIT';
    if(split) {
      bump(stats.splitMasks,mask);bump(stats.splits,classify(p,t.rows));
      if(!mask) bump(stats.unchanged,classify(p,t.rows));
    }
    if(p.kind==='EMPTY') bump(stats.emptyMasks,mask);
    if(mask===3) {
      // Narrow alternative for #74 only, no information about the enemy plan.
      const duel=['red','blue'].some(side=>{
        const own=t.rows.filter(r=>r[1]===side),h=own.find(r=>r[2]==='carrier'),w=own.find(r=>r[2]==='airwing');
        return w&&h&&w[4]===h[4]&&t.rows.some(r=>r[2]==='carrier'&&r[1]!==side&&r[3]===w[4]);
      });
      if(duel)bump(stats.paired,p.kind+'/'+p.outcomes.combined.kind);
    }
    // Alternative plans where the players voluntarily omitted the prohibited
    // orders. Never apply these as a rewrite of a confirmed input.
    if(mask) {
      const bad=t.rows.filter(r=>r[4]&&flags([r,...t.rows.filter(q=>q[3]).map(q=>q.slice(0,4))]));
      const alt=t.rows.flatMap(r=>!bad.includes(r)?[r]:r[3]?[r.slice(0,4)]:[]);
      const q=inspect(alt,{prior:t.prior});
      const key=split?'split':p.kind==='EMPTY'?'empty':p.kind;
      const statsAlt=stats.alternatives[key]??={strict:{},combined:{}};
      bump(statsAlt.strict,q.kind);bump(statsAlt.combined,q.outcomes.combined.kind);
      if(split||p.kind==='EMPTY') {
        const g=p.groups.find(g=>split?g.kinds.combined==='SPLIT':g.kinds.strict==='EMPTY');
        if(!bad.some(r=>g.ids.includes(r[0]))) {
          (stats.outside[key]??=[]).push(t.n);
          assert.deepEqual(q.groups.find(a=>a.ids.includes(g.ids[0])),g);
        }
      }
    }
    const cols=[t.n,t.source,t.id,mask,p.kind,p.outcomes.combined.kind];
    for(const m of models) {
      const ban=forbidden(mask,m);
      aggregate(stats.models[m],p,ban);
      cols.push(ban?'INVALID':p.outcomes.combined.kind);
    }
    log.push(cols.join('\t'));
    if(split||p.kind==='EMPTY') {
      const k=(split?'split':'empty')+'/'+mask;
      if(!stats.examples[k]||stats.examples[k].size>t.rows.length)stats.examples[k]={n:t.n,size:t.rows.length};
    }
  }
  assert.equal(stats.L2,38438);assert.equal(stats.models.A.combined.SPLIT,3486);
  assert.equal(stats.models.A.strict.EMPTY,6856);
  fs.writeFileSync('plans.tsv',log.join('\n')+'\n');
  fs.writeFileSync('summary.json',JSON.stringify(stats,null,2)+'\n');
  console.log(stats);
}
if(require.main===module) replay();
module.exports={variants,aggregate,classify,outcomes};
