'use strict';
const assert=require('node:assert/strict');
const {position,sorted}=require('./model.cjs');
const {probes}=require('./probes-p4.cjs');
const {fixtures}=require('./fixtures-p5.cjs');
const {phase}=require('./phases.cjs');
const {prepare}=require('./final-p5.cjs');
const {resolve}=require('./validation-p6.cjs');
const {finite,indexed}=require('./compare-p4.cjs');
const {outcome}=require('./scenarios-p6.cjs');
const {extensions}=require('./unique-p5.cjs');
const sectorQueue=[['A','red','battlecruiser','D5','E5',1],['B','red','battlecruiser','E2','E5',2],
  ['X','blue','battlecruiser','E5','D5',1],['W','blue','airwing',null,'E5',2],['Q','blue','carrier','J10']];
const wake=[...phase(9414).filter(t=>['A8','B5','J9','I5','I8','redW'].includes(t[0])),['P','red','carrier','A1']];
const previous={active:true,holder:'blue',count:1};
const extra={sectorQueue:{rows:sectorQueue,trigger:'W',reply:'B',prior:previous},
  wake:{rows:wake,trigger:'B5',reply:'I5'},cascade:{rows:fixtures.cascade,trigger:'I9',reply:'A7'}};
const drop=(rows,id)=>rows.filter(r=>r[0]!==id||r[3]).map(r=>r[0]===id?r.slice(0,4):r);
function pair({rows,trigger,reply,prior}) {
  const solve=rs=>resolve(position(rs),undefined,prior);
  const a=solve(drop(rows,trigger)),b=solve(rows),c=solve(drop(rows,reply));
  return {rows,trigger,reply,prior,before:outcome(a),withOrder:outcome(b),counter:outcome(c),
    branches:extensions(position(rows)).answers,checks:b.checks.map(({answer,...d})=>d)};
}
function reduce({rows,trigger,prior},predicate) {
  let legal=0,smaller=0;
  function visit(i,sub) {
    if(i===rows.length) {
      if(sub.length===rows.length&&sub.every((r,j)=>r===rows[j])) return;
      let s;
      try {s=position(sub);} catch(e) {if(e.code==='ERR_ASSERTION') return;throw e;}
      legal++;
      const after=resolve(s,undefined,prior),before=resolve(position(drop(sub,trigger)),undefined,prior);
      if(predicate(before,after,s)) smaller++;
      return;
    }
    const row=rows[i];
    if(row[0]!==trigger) {
      visit(i+1,sub);
      if(row[3]&&row[4]) visit(i+1,[...sub,row.slice(0,4)]);
    }
    visit(i+1,[...sub,row]);
  }
  visit(0,[]);
  return {legal,smaller};
}
function paired() {
  const all={...probes,...extra},pairs=Object.fromEntries(Object.entries(all).map(([k,p])=>[k,pair(p)]));
  const ok=(a,b)=>a.status==='resolved'&&b.status==='resolved';
  const saves=id=>(a,b)=>ok(a,b)&&a.dead.includes(id)&&!b.dead.includes(id)&&b.cancel.length;
  const blocks=(x,y)=>(a,b)=>ok(a,b)&&!a.cancel.length&&b.cancel.includes(x)&&b.cancel.includes(y);
  const mp=(a,b)=>ok(a,b)&&b.checks.some(d=>d.rule==='wing-cycle');
  const tests={
    sectorQueue:(a,b,s)=>ok(a,b)&&a.dominium.true.holder==='red'&&b.dominium.true.winner==='blue'&&
      b.cancel.includes('X')&&extensions(s).answers.length>1&&extensions(s).answers.every(x=>x.dead.includes('X')),
    light:saves('A'),rescueWing:saves('B'),heavy:blocks('A','B'),blockWing:blocks('X','Y'),
    sector:mp,saving:(a,b)=>mp(a,b)&&a.dead.includes('A')&&!b.dead.includes('A'),
    wake:(a,b)=>ok(a,b)&&a.dead.includes('A8')&&b.checks.some(d=>d.backM?.includes('A8')),
    block:(a,b)=>ok(a,b)&&!a.cancel.length&&b.checks.some(d=>d.cores?.some(c=>c.length>=4)),
    repeat:(a,b)=>ok(a,b)&&!a.cancel.length&&b.cancel.includes('A')&&b.cancel.includes('X')
  };
  return {pairs,minimal:Object.fromEntries(Object.entries(tests).map(([k,test])=>[k,reduce(all[k],test)]))};
}
function scan(entries) {
  const counts={phases:0,wingTests:0,wingDifferent:[],replayable:[],rescued:[],revivalDenied:[],
    noRepeatByLoss:0,noRepeatByMove:0,noRepeatByWing:0,stationaryCore:[],
    zero:0,ambiguous:0,reused:0,postLoss:[],mpAlone:0};
  for(const [i,rows] of entries) {
    const s=position(rows),p=prepare(s),r=resolve(s,p);
    if(r.status!=='resolved') continue;
    if(r.cancel.length||r.checks.some(d=>d.rule==='wing-cycle')) {
      counts.phases++;
      if(s.some(t=>t.kind==='wing')) counts.noRepeatByWing++;
      else if(r.dead.length) counts.noRepeatByLoss++;
      else if(r.moves.length) counts.noRepeatByMove++;
      else counts.replayable.push(i);
    }
    if(!r.cancel.length&&r.checks.some(d=>d.rule==='wing-cycle')) counts.mpAlone++;
    for(const [j,d] of r.checks.entries()) {
      if(d.rule==='wing-cycle') {
        // Remove all wings in this component only. Other orders remain unchanged.
        const group=s.filter(t=>d.group.includes(t.id)&&t.at);
        const b=resolve(group);
        counts.wingTests++;
        if(b.status!=='resolved'||b.dead.length||!d.ring.every(id=>b.moves.includes(id)))
          counts.wingDifferent.push(i);
      }
      if(!d.cut?.length) continue;
      const branches=p.groups[j].u.alternatives;
      if(!s.some(t=>d.group.includes(t.id)&&(t.kind==='wing'||r.moves.includes(t.id)||r.dead.includes(t.id))))
        counts.stationaryCore.push([i,d.group]);
      if(!branches.length) {counts.zero++;continue;}
      counts.ambiguous++;
      if(d.backM.length) counts.reused++;
      const newLoss=s.filter(t=>t.at&&d.group.includes(t.id)&&r.dead.includes(t.id)&&branches.every(a=>!a.dead.includes(t.id)));
      if(newLoss.length) counts.postLoss.push([i,sorted(newLoss.map(t=>t.id))]);
      const rescued=s.filter(t=>t.at&&d.group.includes(t.id)&&!r.dead.includes(t.id)&&branches.every(a=>a.dead.includes(t.id)));
      if(rescued.length) counts.rescued.push([i,sorted(rescued.map(t=>t.id))]);
      for(const id of d.backM) {
        const owner=s.find(t=>t.id===id);
        const denied=s.filter(t=>t.side!==owner.side&&t.at&&d.group.includes(t.id)&&
          r.excluded.includes(t.id)&&!r.cancel.includes(t.id)&&branches.some(a=>!a.excluded.includes(t.id)));
        if(denied.length) counts.revivalDenied.push([i,id,sorted(denied.map(t=>t.id))]);
      }
    }
  }
  return counts;
}
module.exports={extra,drop,pair,paired,scan};
if(require.main===module) console.log(JSON.stringify({...paired(),finite:scan(finite()),
  target:scan(indexed(require('./full-p6.json').ids))},null,2));
