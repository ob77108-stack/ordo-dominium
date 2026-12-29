'use strict';
const {L,OD,II,III,profiles,measure}=require('./claritas/engine.cjs');
const P=require('./primus.js')(L,OD,II);
const {seedOf}=require('./io.cjs');
const {bySide,sides}=OD.command;
const {effect}=require('./claritas/avia.cjs');
const assert=require('node:assert/strict');
function decide(v,id,seed,profile='commander',budgetMs,trace=false){
  const width=profiles[profile],opt={seed,profile,budgetMs,trace};
  const {value:d,calls,elapsed}=measure(width[2],()=>{
    if(['I','random','greedy'].includes(id))return L.decide(v,{...opt,algorithm:id==='I'?'robust':id,width});
    if(id==='II')return II.decide(v,opt);
    if(id==='III')return III.decide(v,{...opt,features:'t'});
    assert.ok(['D','A','DA','R'].includes(id));
    return P.decide(v,{...opt,width,variant:id});
  });
  assert.equal(calls,d.simulations);
  OD.command.prepare(L.snapshot(v,{[v.side]:d.plan,[L.other(v.side)]:[]}));
  return {plan:d.plan,calls,elapsed,rows:d.completed,complete:d.complete,exact:!!d.exhaustive,
    reason:!d.complete?(d.completed?'partial':'empty'):'complete',gen:d.generationMs??d.planMs??0,
    ...(trace?{detail:d}:{})};
}
function run(c){
  let b=c.initial;
  const rounds=[],launches=[];
  for(let j=1;j<=c.cap;j++){
    const d=bySide(s=>decide(L.observe(b,s),c.players[s],seedOf(c.seed,b.round,s),c.levels[s],c.ms));
    const plans=bySide(s=>d[s].plan);
    const r=L.simulate(b,plans);
    for(const s of sides)if(plans[s].some(L.wing)){
      const w=plans[s].find(L.wing);
      launches.push({j,s,joint:plans[s].some(x=>x.kind==='ATTACK'&&x.to===w.to),...effect(b,plans,s)});
    }
    const material=bySide(s=>L.live(r).filter(x=>x.side===s).reduce((a,x)=>a+L.value[x.type]+.55,0));
    rounds.push({d,board:r.board,counts:r.liveCounts,material,dom:r.dominium,repeat:r.repetition.occurrence,losses:r.lossesBySide});
    if(r.outcome.winner||j===c.cap)return {c,rounds,launches,...r.outcome};
    b=L.advance(r);
  }
}
module.exports={L,OD,II,III,P,profiles,decide,run};
