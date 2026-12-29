'use strict';
const {phase,modes}=require('./phases.cjs');
const {causal}=require('./causal.cjs');
const {position}=require('./model.cjs');
const assert=require('node:assert/strict');
const bump=(obj,key)=>obj[key]=(obj[key]||0)+1;
function distribution(values) {
  values.sort((a,b)=>a-b);
  return [0.5,0.95,0.99,1].map(q=>Number(values[Math.ceil(q*values.length)-1]?.toFixed(4)));
}
function measure(n=100000) {
  const groups={}, counts={}, samples={}, errors={}, alternatives={}, evidence={}, time=[], rounds=[], sizes=[], branches=[], byStatus={};
  let searched=0, rescan=0, maxAlt=0, twoWings=0,maxOrders=0, maxLocal=0, peak=0, slowest, slow=0, peakBranches=0, branchIndex;
  const start=performance.now();
  for (let i=0;i<n;i++) {
    const rows=phase(i), ships=position(rows), mode=modes[i%modes.length];
    const g=groups[mode]??={};
    const orders=ships.filter(s=>s.kind);
    assert.equal(orders.length,rows.filter(r=>r[4]).length);
    if (orders.filter(s=>s.kind==='wing').length===2) twoWings++;
    if (mode==='center') assert.equal(orders.filter(s=>s.to==='E5').length,14);
    maxOrders=Math.max(maxOrders,orders.length);
    const t=performance.now();
    const r=causal(ships);
    const ms=performance.now()-t;
    if(ms>slow) {slow=ms;slowest=i;}
    time.push(ms);
    (byStatus[r.status]??=[]).push(ms);
    bump(counts,r.status);
    bump(g,r.status);
    let b=0,h=0,k=0;
    for(const p of r.parts) {
      h+=p.stats.rounds;
      b+=p.stats.branches;
      maxLocal=Math.max(maxLocal,p.stats.local);
      for (const c of p.graph.scc) k=Math.max(k,c.length);
      if (p.reason) {
        bump(errors,p.reason);
        maxAlt=Math.max(maxAlt,p.alternatives.length);
        bump(alternatives,p.reason+'/'+Math.min(2,p.alternatives.length));
        const examples=samples[p.reason]??=[];
        examples.push([p.group.length,i]);
        examples.sort((a,b)=>a[0]-b[0]);
        examples.length=Math.min(8,examples.length);
      }
    }
    if(r.status==='resolved') {
      const certs=r.parts.flatMap(p=>p.certificates);
      assert.deepEqual(certs.map(c=>c.id).sort(),r.excluded);
      for(const c of certs) bump(evidence,c.why);
    }
    if(b) searched++;
    if (r.parts.some(p=>p.stats.rounds>3)) rescan++;
    if(b>peakBranches) {peakBranches=b;branchIndex=i;}
    sizes.push(k);rounds.push(h);branches.push(b);
    if (i%100===0) peak=Math.max(peak,process.memoryUsage().heapUsed);
  }
  return {node:process.version,platform:process.platform,arch:process.arch,counts,groups,errors,alternatives,evidence,samples,maxAlt,searched,rescan,
    twoWings,maxOrders,maxLocal,peakBranches,branchIndex,slowest,
    ms:distribution(time),byStatus:Object.fromEntries(Object.entries(byStatus).map(([k,a])=>[k,distribution(a)])),
    rounds:distribution(rounds),largestSCC:distribution(sizes),branches:distribution(branches),
    peakHeapMiB:peak/1048576,maxRSS:process.resourceUsage().maxRSS,seconds:(performance.now()-start)/1000};
}
module.exports={measure,distribution};
if (require.main===module) console.log(JSON.stringify(measure(Number(process.argv[2]||100000)),null,2));
