'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {position,sorted,evaluate,other}=require('./model.cjs');
const {prepare,resolve:p5,profiles}=require('./final-p5.cjs');
const {resolve}=require('./validation-p6.cjs');
const {experiment}=require('./abort.cjs');
const {phase}=require('./phases.cjs');
const {finite,indexed}=require('./compare-p4.cjs');
const {format,prefix}=require('./initiatives-p5.cjs');
const {distribution}=require('./measure.cjs');
const inc=(c,k,n=1)=>c[k]=(c[k]||0)+n;
const previous=['P3','P4B',...Object.keys(profiles)];
function counts() {
  return {n:0,open:0,orders:0,wings:0,priorOpen:0,holds:{},mp:0,mpPhases:0,ringSizes:{},mpWithTwoWings:0,
    attempts:0,ca:0,cuts:0,cores:{},backM:0,backS:0,returnedPhases:0,returnedAccepted:0,
    displaced:0,lost:0,externalVeto:0,ms:[],opened:[]};
}
function verify(s,r) {
  if(r.status==='open') {
    assert(!r.events&&!r.dominium&&!r.positions&&!r.contributions);
    return;
  }
  const check=evaluate(s,new Set(r.excluded),new Set(r.moves));
  assert.deepEqual(check.elected,new Set(r.moves));
  assert(!check.twice.length&&[...check.interrupted].every(id=>r.excluded.includes(id)));
  assert.equal(new Set(r.positions.map(a=>a[1])).size,r.positions.length);
  assert.deepEqual(sorted(check.losses),r.dead);
  assert.deepEqual(sorted(r.events.filter(e=>e.kind==='destroyed').map(e=>e.id)),r.dead);
  assert.deepEqual(sorted(r.contributions.map(t=>t[0])),sorted(s.filter(t=>t.kind&&!r.excluded.includes(t.id)).map(t=>t.id)));
  for(const t of s) if(t.kind==='wing') assert(!r.excluded.includes(t.id));
  for(const d of r.checks) {
    assert(!d.hold);
    assert(d.required?.every(id=>!r.excluded.includes(id))??true);
    assert(d.moves?.every(id=>r.moves.includes(id))??true);
  }
}
function record(c,i,s,p,r,ms) {
  c.n++;c.ms.push(ms);
  c.orders+=s.filter(t=>t.kind).length;
  c.wings+=s.filter(t=>t.kind==='wing').length;
  if(p.prior.status==='open') c.priorOpen++;
  const done=r.status==='resolved';
  if(!done) {
    c.open++;c.opened.push(i);
    for(const h of r.holds) inc(c.holds,h);
  }
  if(r.cancel.length) {
    c.attempts++;
    if(done) {c.ca++;c.cuts+=r.cancel.length;}
  }
  if(r.checks.some(d=>d.rule==='wing-cycle')) c.mpPhases++;
  if(r.checks.some(d=>d.backM?.length||d.backS?.length)) {
    c.returnedPhases++;
    if(done) c.returnedAccepted++;
  }
  for(const d of r.checks) {
    if(d.rule==='wing-cycle') {
      c.mp++;inc(c.ringSizes,d.ring.length);
      if(d.group.length-d.ring.length===2) c.mpWithTwoWings++;
    }
    if(d.veto==='external-hull') c.externalVeto++;
    for(const k of ['backM','backS','displaced','lost']) c[k]+=d[k]?.length||0;
    for(const core of d.cores||[]) inc(c.cores,core.length);
  }
}
function signature(r,id=x=>x) {
  const keys=['cancel','excluded','moves','dead','aborted'];
  return [r.status,r.holds,...keys.map(k=>r[k]?.map(id).sort()),r.wings,
    r.positions?.map(([i,c])=>[id(i),c]).sort(),r.events?.map(e=>[id(e.id),e.kind,e.cell]).sort(),
    ...['backM','backS','lost','displaced'].map(k=>r.checks.flatMap(d=>d[k]||[]).map(id).sort())];
}
function transform(rows,r) {
  const names=new Map(rows.map(([id],j)=>[id,'u'+(rows.length-j)])),rename=id=>names.get(id);
  const s=position(rows.map(([id,side,type,at,to,n])=>[rename(id),other(side),type,at,
    to?.startsWith('+')?'+'+rename(to.slice(1)):to,n]).reverse());
  const v=resolve(s);
  verify(s,v);
  assert.deepEqual(signature(r,rename),signature(v));
  for(const flag of [true,false]) if(r.dominium) {
    const d={...r.dominium[flag]};
    if(d.holder) d.holder=other(d.holder);
    if(['red','blue'].includes(d.winner)) d.winner=other(d.winner);
    assert.deepEqual(d,v.dominium[flag]);
  }
}
// An ordered ledger of differences. kind identifies the earlier decision;
// minus/plus are relative to that answer, including a change only in CA.
function delta(a,b) {
  if(b.status==='open') return {withdrawn:true};
  const diff={};
  for(const k of ['cancel','excluded','moves','aborted','dead','positions','wings']) {
    const x=(a[k]||[]).map(v=>Array.isArray(v)?v.join('@'):v);
    const y=(b[k]||[]).map(v=>Array.isArray(v)?v.join('@'):v);
    const minus=x.filter(v=>!y.includes(v)),plus=y.filter(v=>!x.includes(v));
    if(minus.length||plus.length) diff[k]={minus,plus};
  }
  return Object.keys(diff).length?diff:null;
}
function describe(d) {
  const {ring,rule,hold,cut,cores,required,priorD,backM,backS,lost,displaced,veto}=d;
  return Object.fromEntries(Object.entries({rule,ring,hold,cut,cores,required,priorD,backM,backS,lost,displaced,veto})
    .filter(([,v])=>v&&v.length));
}
function explain(d) {
  const ids=a=>a.join(', ');
  if(d.rule==='wing-cycle') return 'Единственная ветвь полного входа против крыльев. Уходят '+ids(d.ring)+'.';
  if(d.rule==='grounded') return 'Нет независимого основания взаимной поддержки '+ids(d.ring)+'. Применена единственная оставшаяся ветвь.';
  if(d.rule==='unique') return 'У группы одна согласованная ветвь до вмешательства.';
  const reasons=[];
  if(d.veto==='external-hull') reasons.push('Внешний корпус исключает приоритет манёвра.');
  if(d.hold==='protected-core') reasons.push('Защищено всё ядро '+ids(d.cores.flat())+'.');
  if(d.cut) reasons.push('Пробный срыв '+ids(d.cut)+'.');
  if(d.required) reasons.push('Требуется вклад '+ids(d.required)+'.');
  if(d.backM) reasons.push('Восстановлен вход '+ids(d.backM)+'.');
  if(d.lost) reasons.push('Утрачен вклад '+ids(d.lost)+'.');
  if(d.displaced) reasons.push('Изменён общий вход '+ids(d.displaced)+'.');
  if(d.hold) reasons.push('Итог отложен.');
  return reasons.join(' ');
}
function compare(entries,ledger,checkSymmetry=false) {
  const c=counts(),ids=[],stats={},reasons={};
  for(const k of previous) stats[k]={oldOpen:0,closed:0,changed:0,withdrawn:0};
  for(const [i,rows] of entries) {
    const s=position(rows),start=performance.now(),p=prepare(s),r=resolve(s,p);
    record(c,i,s,p,r,performance.now()-start);
    verify(s,r);
    if(checkSymmetry) transform(rows,r);
    if(p.prior.status==='resolved') {
      assert(!delta(p.prior,r));
      continue; // all earlier P4/P5 profiles pass through this same P3 answer
    }
    ids.push(i);
    const variants=new Map();
    for(const k of previous) {
      const old=k==='P3'?p.prior:k==='P4B'?experiment(s,'B',p.prior):p5(s,k,p);
      const st=stats[k];
      if(old.status==='open') {
        st.oldOpen++;
        if(r.status==='resolved') st.closed++;
        continue;
      }
      const diff=delta(old,r);
      if(!diff) continue;
      st[diff.withdrawn?'withdrawn':'changed']++;
      const detail={oldCA:old.cancel,oldD:old.excluded,oldMP:old.history.flat()
        .filter(d=>d.chosen==='maneuver').map(d=>d.scope),...diff};
      const key=JSON.stringify(detail);
      if(!variants.has(key)) variants.set(key,{from:[],...detail});
      variants.get(key).from.push(k);
    }
    if(variants.size) {
      const why=r.checks.map(describe);
      const changes=[...variants.values()];
      for(const d of why) inc(reasons,d.hold||d.rule);
      ledger.push({i,why,changes,notes:why.map(explain)});
    }
  }
  c.ms=distribution(c.ms);
  return {c,stats,reasons,ids};
}
function limits(n=10000) {
  const formats=[1,3,6,10,16,'ULTIMA'].map(k=>format(k)),out={};
  for(const f of formats) out[f.mode]=counts();
  for(let i=0;i<n;i++) {
    const rows=phase(i);
    for(const f of formats) {
      const {ships:s}=f.command(prefix(rows,f.cap));
      const t=performance.now(),p=prepare(s),r=resolve(s,p);
      record(out[f.mode],i,s,p,r,performance.now()-t);
      verify(s,r);
    }
  }
  for(const c of Object.values(out)) c.ms=distribution(c.ms);
  return out;
}
module.exports={verify,signature,transform,compare,limits,explain};
if(require.main===module) {
  const ledger=[],start=performance.now(),mode=process.argv[2];
  const write=(file,data)=>fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');
  if(mode==='cases') {
    const data=compare(finite(),ledger,true);
    delete data.ids;
    write('finite-p6.json',data);
  } else if(mode==='full') {
    const data=compare(indexed(Array.from({length:100000},(_,i)=>i)),ledger);
    assert.equal(data.ids.length,5766);
    write('full-p6.json',data);
  } else if(mode==='target') {
    const {ids}=require('./full-p6.json');
    const data=compare(indexed(ids),ledger,true);
    delete data.ids;
    write('target-p6.json',data);
  } else if(mode==='limits') write('limits-p6.json',limits());
  else throw Error('cases | full | target | limits');
  if(mode==='cases'||mode==='full') fs.writeFileSync('changes-'+mode+'-p6.jsonl',ledger.map(v=>JSON.stringify(v)+'\n').join(''));
  console.log(mode,ledger.length,(performance.now()-start)/1000);
}
