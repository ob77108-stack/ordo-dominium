'use strict';
const {position,evaluate,sorted}=require('./model.cjs');
const {strip}=require('./abort.cjs');
const {extensions}=require('./unique-p5.cjs');
const {fixtures}=require('./fixtures-p5.cjs');
const {resolve,replay}=require('./validation-p6.cjs');
const {prepare,resolve:p5,profiles}=require('./final-p5.cjs');
const {compact}=require('./probes-p4.cjs');
const names=['screen','fullScreen','twins','sector','exchange','ring','queue','outside','contingent','cascade'];
function detail(s,a,cut=[]) {
  const x=new Set([...cut,...a.excluded]),m=new Set(a.moves),r=evaluate(s,x,m);
  const contributions=s.filter(t=>t.kind&&!x.has(t.id)).map(t=>[t.id,t.kind,t.to]);
  const losses=s.filter(t=>r.losses.has(t.id)).map(t=>[t.id,r.home.has(t.id)?t.at:t.to]);
  return {cut,excluded:sorted(x),moves:a.moves,contributions,losses,positions:a.positions,
    temporary:a.wings,battles:r.battles};
}
function outcome(r) {
  return r.status==='open'?{open:r.holds,checks:r.checks}:compact(r);
}
function scenario(k) {
  const rows=fixtures[k],s=position(rows),p=prepare(s),r=resolve(s,p);
  const raw=extensions(s).answers;
  const free=p.prior.parts.some(a=>a.rule==='free');
  const out={rows,ordinary:raw.map(a=>detail(s,a)),free,
    eligible:raw.map((a,i)=>!free||a.moves.length===r.moves.length?i:null).filter(i=>i!==null),
    checks:r.checks,result:r.status==='open'?{open:r.holds}:detail(s,r,r.cancel)};
  if(k==='cascade') {
    out.P5=Object.fromEntries(Object.keys(profiles).map(q=>[q,outcome(p5(s,q,p))]));
    out.trials=[['A7'],['I9'],['A7','I9'],['A7','I9','J2']].map(cut=>{
      const a=extensions(strip(s,new Set(cut))).answers;
      return {cut,branches:a.map(b=>detail(s,b,cut)),fresh:replay(s,cut)};
    });
  }
  return out;
}
module.exports={scenario,names,outcome};
if(require.main===module) console.log(JSON.stringify(Object.fromEntries(names.map(k=>[k,scenario(k)])),null,2));
