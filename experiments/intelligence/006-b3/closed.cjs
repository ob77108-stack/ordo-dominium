'use strict';
const {L,OD}=require('./claritas/engine.cjs');
const {parse}=require('../tactics.cjs');
// red, blue, witness, hidden challenge, objective, mechanism, resources
const tasks=[
['cD6 fA2 kA9','cJ9 fH8 bJ2','D6>E6','','hold','enter'],
['dJ10 cD2','fI8 rB1','J10>F6','','hold','enter'],
['rE2 fD3','cF6 cH4','E2>E5 D3>E5','','hold','enter'],
['kG5 cG8','rI2 cA3','G5>F5','','hold','enter'],
['bF6 rF9','cA1 fH7','F9>F6','H7>F6','win','support'],
['bE6 fC7','cI8 rA6','C7>E6','A6>E6','win','support'],
['fG4 cD4','cE5 kJ1','G4>E5','','deny','cut'],
['rH5 cJ9','fE5 cB2','H5>E5','','deny','cut'],
['cD4 cF4','bE5 kJ9','D4>E5 F4>E5','','deny','double'],
['bD6','rE5','D6>E5','','win','eliminate'],
['cB2 cF5 fH9 kJ3','cC3 rA7 kJ8 cB9','B2>C3','','hold','activate'],
['cG9 bF6 kJ3 fB1','cH8 kJ7 fA2','G9>H8','','hold','activate'],
['cB3 kA8 dF5','cC4 fI2 bJ1 kH8','B3>C4','','hold','activate'],
['cG3 cA2 fE6 rI8 kJ2','cH4 fD3 kJ9','G3>H4 A2>B2','D3>B2','hold','activate'],
['cD2 kI2 rE5','cE3 cC9 fA8 kJ10 cC3','D2>E3 E5>E3','C3>D2','deny','reduce'],
['bF5 kG4','cC3 fI6','G4>G3','','win','sector'],
['kB9 cF3','bG4','F3>G4 *>G4','','win','joint','r'],
['cI7 kA10','rJ8','I7>J8 *>J8','','win','joint','r'],
['kC1 fB6','bD5','B6>D5 *>D5','','win','joint','r'],
['kA2 cD7 cF7','bE6 rE10','D7>E6 F7>E6 *>E6','E10>E6','deny','triple','r'],
['kJ1 cB6','rG6','*>B6','G6>B6','win','airDefense','r'],
['kA7 cI8','dG10','*>I8','G10>I8','win','airDefense','r'],
['kA1 fA2','bJ1','*>A1','J1>A1','win','airDefense','r'],
['kB10 dB3','kE6','B3>E6 *>E6','','win','joint','r'],
['rE9 kA10','bE5','E9>E5 *>E5','','win','joint','r'],
['cC6 kH1 rH6','bD7 fJ2','C6>D7 *>D7 H6>H1','J2>H1','gain','airSupport','r'],
['kJ4 cC7','rD8','C7>D8 *>D8 J4>I3','','win','airMove','r'],
['kA8 cE3','bF4 rA2 fC9','E3>F4 *>F4','A2>A8 C9>A8','gain','last','r'],
['cB4 cD4 fI8','bC5','B4>C5 D4>C5','','win','double'],
['rH7 cJ6 cA6','cH3','H7>H3','','win','eliminate'],
['cE6 cI2 cA4','bJ1','','','win','sector'],
['fH6 cB2 kF5','cI3','H6>I4','','win','sector'],
['rF8 cG3 fA9','cF1','F8>F1','','win','eliminate','2'],
['bI4 cD7 kA1','cF7','I4>F7','','win','eliminate'],
['cJ3','bA10 fF2 rI1','','','draw','p8','2'],
['cA9','kG7 rC7 dJ6','','','draw','p8','2'],
['cD8 cC9','bD1','C9>D8','D1>D8','win','support'],
['cF4 cD4 kH2','bE5 cJ7','F4>E5 D4>E5','','deny','sac'],
['kG1','bG8','*>G1','G8>G1','win','airDefense','r'],
['bC5 cB4','cE5 cC10','C5>E5','','deny','cut']
];
function decode(t){
  const [red,blue,p,q,goal,ars,flags]=t,b=L.position(red,blue,flags);
  return {b,witness:parse(b,'red',p),reply:parse(b,'blue',q),goal,ars};
}
function assess(x,p){
  const {b,reply,goal,ars}=x,r=L.simulate(b,{red:p,blue:reply});
  const win=r.outcome.winner==='red',loss=r.outcome.winner==='blue';
  const victim=r.lossesBySide.blue.length,own=r.lossesBySide.red.length;
  const victoria=win||!loss&&({hold:r.dominium.holder==='red',deny:true,draw:r.outcome.winner==='draw',gain:victim>own}[goal]??false);
  const w=p.find(L.wing),ships=L.live(b),support=p.some(a=>a.kind==='SUPPORT'),attacks=p.filter(a=>a.kind==='ATTACK');
  const same=attacks.some((a,i)=>attacks.some((z,j)=>i!==j&&a.to===z.to));
  const joint=attacks.filter(a=>a.to===w?.to).length;
  const proof={enter:r.dominium.holder==='red'&&p.some(a=>a.kind==='MOVE'&&['E5','E6','F5','F6'].includes(a.to)),
    support,cut:attacks.some(a=>['E5','E6','F5','F6'].includes(a.to))&&victim>0,
    double:same&&victim>0,eliminate:r.outcome.reason==='elimination',activate:!b.dominium.active&&r.dominium.active&&r.dominium.holder==='red',
    reduce:victim>0,sector:r.outcome.reason==='DOMINIUM',joint:joint>0&&victim>0,triple:joint===2&&victim>0,
    airDefense:!!w&&ships.some(h=>h.side==='red'&&h.at===w.to)&&!own,airSupport:joint>0&&support,
    airMove:joint>0&&p.some(a=>a.kind==='MOVE'),last:joint>0&&r.lossesBySide.red.includes(w?.shipId),
    p8:r.outcome.reason==='threefold',sac:own>0&&victim>0}[ars];
  return {victoria,ars:victoria&&!!proof,outcome:r.outcome,dom:r.dominium,own,victim};
}
if(require.main===module)tasks.forEach((t,i)=>{
  try{const x=decode(t),r=assess(x,x.witness);if(!r.ars)throw Error(JSON.stringify(r));}
  catch(e){console.log(i+1,e.message);process.exitCode=1;}
});
module.exports={tasks,decode,assess};
