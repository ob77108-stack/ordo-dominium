'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const OD=vm.runInNewContext(['config','board','movement'].map(n=>
  fs.readFileSync(path.join(__dirname,'../../js/'+n+'.js'),'utf8')).join('\n')+'\nOD');
const {permits,acyclic,command}=require('./command.js');
const {position,other}=require('../battle-simulation/model.cjs');
const cell=s=>({x:s.charCodeAt(0)-65,y:Number(s.slice(1))-1});
const fits=rows=>OD.sides.every(c=>rows.filter(t=>t[1]===c&&t[4]).length<=3);
function valid(rows) {
  const edges=new Map();
  for(const [id,,,at,to] of rows) if(to?.startsWith('+')) {
    if(edges.has(id)||!permits(edges,id,to.slice(1))) return false;
    edges.set(id,to.slice(1));
  }
  return acyclic(edges);
}
// Feed the actual L2 editor in the original fleet sequence. Sparse numeric
// labels can compact, but the order at equal class is unchanged.
function submit(rows) {
  const g=command(OD,rows.filter(t=>t[3]));
  for(const side of ['red','blue']) {
    const queue=rows.filter(t=>t[1]===side&&t[4]).sort((a,b)=>a[5]-b[5]);
    for(const [id,,,at,to] of queue) {
      const t=to.startsWith('+')?g.ships.find(a=>a.id===to.slice(1)):null;
      const dest=t||cell(to);
      const source=at?id:g.ships.find(a=>a.side===side&&a.type==='carrier').id;
      const kind=!at?'AIR_WING':t?'SUPPORT':OD.board.shipAt(g.ships,dest)?'ATTACK':'MOVE';
      const prior=g.orders();
      if(!g.apply(source,dest,kind)) {
        assert.deepEqual(g.orders(),prior);
        return {ok:false,source,to,prior};
      }
    }
    assert.equal(g.left,3-queue.length);
    assert(g.confirm());
    if(side==='red') assert(g.accept());
  }
  const snapshot=g.snapshot();
  const normalized=rows.map(r=>r.slice());
  for(const side of ['red','blue']) normalized.filter(r=>r[1]===side&&r[4]).sort((x,y)=>x[5]-y[5]).forEach((r,j)=>r[5]=j+1);
  // Archive labels for wings can be arbitrary. Rebind the generated names
  // bijectively and restore array order before comparing all fields.
  const converted=normalized.map(([id,c,,at])=>{
    const row=snapshot.find(r=>at?r[0]===id:!r[3]&&r[1]===c);
    return [id,...row.slice(1)];
  });
  assert.equal(snapshot.length,rows.length);
  assert.deepEqual(converted,normalized);
  return {ok:true,rows:converted};
}
module.exports={OD,permits,acyclic,command,cell,valid,fits,submit,position,other};
