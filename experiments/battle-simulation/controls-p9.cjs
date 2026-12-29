'use strict';
// Original P8 orders are read verbatim, including sparse COMMAND ranks.
const {named}=require('./audit-p8.json');
const {cases}=require('./tactics-p8.json');
const {log}=require('./measurements-p8.json');
const {fixtures}=require('./fixtures-p5.cjs');
const {initial}=require('./dominium-p7.cjs');
const blue={active:true,holder:'blue',count:1};
const controls=[
  ['CASCADE',named.cascade.original.rows],
  ['62426',log.find(x=>x.i===62426).rows],
  ['MISMATCH',fixtures.mismatch],
  ['SECTOR QUEUE',named.sectorQueue.original.rows,blue],
  ['WAKE',named.wake.original.rows],
  ['SCREEN',named.screen.original.rows],
  ['FULLSCREEN',named.fullScreen.original.rows],
  ['TWINS',named.twins.original.rows],
  ['QUEUE',named.queue.original.rows],
  ['4454',named.case4454.original.rows,blue],
  ['50988',cases[50988].rows,blue],
  ['76928',cases[76928].rows,blue]
].map(([name,rows,prior=initial])=>({name,rows,prior}));
module.exports={controls};
if(require.main===module) {
  const {analyze}=require('./audit-p8.cjs');
  for(const {name,rows,prior} of controls) {
    const {p,r,old,v}=analyze(rows,prior);
    console.log(name,old.stage,v.stage,JSON.stringify(rows.filter(t=>t[4])));
    for(const [i,g] of p.groups.entries()) {
      const d=r.checks[i];
      console.log('core',d.cores,'required',d.required,'cut',d.cut,d.lost,d.hold,d.rule,'trace',g.graph?.assured);
      console.log(JSON.stringify(g.u.alternatives),JSON.stringify(d.answer));
    }
  }
}
