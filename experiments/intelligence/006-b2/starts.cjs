'use strict';
const {Lab:L,OD}=require('../006-b/load.cjs');
function start(seed) {
  if(seed<9000) return L.opening(seed);
  const fleets=OD.command.bySide(s=>L.deploy(L.briefing(s),seed*111+(s==='red'?0:305),
    [1,8,16,32][(seed+(s==='red'?0:1))%4]));
  if(seed%2) return L.reveal(OD.command.bySide(s=>fleets[L.other(s)].map(h=>({...h,side:s,x:9-h.x}))));
  return L.reveal(fleets);
}
module.exports={start};
if(require.main===module) {
  const starts=Array.from({length:100},(_,i)=>start(9000+i));
  const stats=starts.flatMap(b=>OD.command.sides.map(s=>{
    const a=L.actions(b,s);
    return [a.filter(x=>x.kind==='MOVE').length,a.filter(x=>x.kind==='ATTACK').length,
      a.filter(x=>x.kind==='ATTACK'&&a.some(z=>z!==x&&z.kind==='ATTACK'&&z.to===x.to)).length];
  }));
  console.log(new Set(starts.map(x=>JSON.stringify(x.board))).size,[0,1,2].map(j=>[Math.min(...stats.map(t=>t[j])),Math.max(...stats.map(t=>t[j]))]));
  require('./io.cjs').save('starts',starts);
}
