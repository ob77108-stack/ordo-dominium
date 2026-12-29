'use strict';
// Independent local certificates for both the P5 veto and its proposed relaxation.
const assert=require('node:assert/strict');
const {position,clash,evaluate,sorted}=require('./model.cjs');
const {tools:{context,components,propagate,summary}}=require('./global.cjs');
const {local,signature}=require('./review-p9.cjs');
const {analyze,category,verify}=require('./finality-p10.cjs');
function tables(s) {
  const c=context(s),tables=[];
  for(const at of new Set(s.flatMap(t=>[t.at,t.to]).filter(Boolean))) {
    const owner=c.resident.get(at),away=(c.incoming.get(at)||[]).map(t=>({...t,role:t.kind}));
    const columns=away.filter(t=>t.at).map(t=>t.id);
    if(owner?.kind) columns.push(owner.id);
    const rows=[];
    for(const leave of owner?.kind==='attack'?[true,false]:[false]) {
      const units=owner&&!leave?[{...owner,role:'home'}]:[];
      function visit(i,off) {
        if(i<away.length) {
          const t=away[i];
          if(t.at) visit(i+1,[...off,t]);
          units.push(t);visit(i+1,off);units.pop();return;
        }
        const {dead,entrant}=clash(units);
        const veto=off.filter(t=>t.kind==='attack'&&clash([...units,t]).entrant?.id===t.id);
        const values=away.filter(t=>t.at).map(t=>off.includes(t)?'D':entrant===t?'M':'S');
        if(owner?.kind) values.push(leave?'M':dead.some(t=>t.role==='home')?'D':'S');
        rows.push([values.join(''),dead.map(t=>t.id),entrant?.id??null,veto.map(t=>t.id)]);
      }
      visit(0,[]);
    }
    tables.push({at,owner:owner?.id??null,incoming:away.map(t=>t.id),columns,rows});
  }
  return tables;
}
function join(s,ts) {
  const weak=[],strict=[];
  function walk(rest,assigned,blocked) {
    if(!rest.length) {
      const ids=k=>new Set([...assigned].filter(([,v])=>v===k).map(([id])=>id));
      const X=ids('D'),moves=ids('M'),r=evaluate(s,X,moves);
      const a=summary({X,moves,r});
      verify(s,a);weak.push(a);
      if(!blocked) strict.push(a);
      return;
    }
    let next,options;
    for(const t of rest) {
      const rows=t.rows.filter(([v])=>t.columns.every((id,i)=>!assigned.has(id)||assigned.get(id)===v[i]));
      if(!rows.length) return;
      if(!options||rows.length<options.length) {next=t;options=rows;}
    }
    for(const [values,,,veto] of options) {
      const map=new Map(assigned);
      next.columns.forEach((id,i)=>map.set(id,values[i]));
      walk(rest.filter(t=>t!==next),map,blocked||veto.length>0);
    }
  }
  walk(ts,new Map(),false);
  return {weak,strict};
}
function evidence(s,g=analyze(s)) {
  const grid=tables(s),{weak,strict}=join(s,grid);
  assert.equal(strict.length,g.raw);
  if(g.reason==='tables') assert.deepEqual(strict.map(signature).sort(),g.branches.map(signature).sort());
  const ctx=context(s),steps=[];
  propagate(ctx,ctx.domains,new Map(),steps);
  const logs=g.branches.map(a=>{
    const r=verify(s,a);
    const orders=s.filter(t=>t.kind).map(t=>[t.id,t.kind,t.to,a.excluded.includes(t.id)?'D':a.moves.includes(t.id)?'M':'S']);
    return {orders,home:sorted(r.home),remote:sorted(r.remote),battles:r.battles};
  });
  // C: counterfactual queries only. No proposal is used in prepare/session.
  const cycle=ctx.cycle.filter(t=>t.kind==='attack');
  const indices=f=>g.branches.flatMap((a,i)=>f(a)?[i]:[]);
  const flight=cycle.length?indices(a=>cycle.every(t=>a.moves.includes(t.id))):[];
  const greatest=indices(a=>g.branches.every(b=>a.excluded.every(id=>b.excluded.includes(id))));
  const priority={};
  for(const side of ['red','blue']) {
    const ids=s.filter(t=>t.side===side&&t.kind==='attack').map(t=>t.id);
    priority[side]=indices(a=>g.branches.every(b=>ids.every(id=>!b.moves.includes(id)||a.moves.includes(id))));
  }
  return {grid,steps,logs,cycle:cycle.map(t=>t.id),weak,proposals:{flight,greatest,priority}};
}
// Search all connected subsets of the original orders, increasing order count.
// Each hull has <=1 outgoing edge. A connected selection has at most one
// terminal cell without a selected outgoing hull. The only other residents
// required are launch platforms outside this component.
function minimum(input,g) {
  const full=position(input),orders=full.filter(t=>g.ids.includes(t.id)&&t.kind);
  const cells=t=>[t.at,t.to].filter(Boolean);
  const neighbors=orders.map(t=>orders.flatMap((u,j)=>cells(u).some(c=>cells(t).includes(c))?[j]:[]));
  const idle=t=>({...t,kind:undefined,to:undefined,target:undefined,seq:undefined});
  let tried=0;
  let layer=new Map(orders.map((t,i)=>[String(i),[i]]));
  while(layer.size) {
    let best;
    for(const ix of layer.values()) {
      const chosen=ix.map(i=>orders[i]);
      const dest=chosen.find(t=>!chosen.some(u=>u.at===t.to))?.to;
      const owner=dest&&full.find(t=>t.at===dest);
      const carriers=chosen.filter(t=>!t.at).map(w=>full.find(t=>t.side===w.side&&t.type==='carrier')).filter(t=>!chosen.includes(t));
      const base=chosen.concat(carriers.map(idle));
      const extra=owner&&!carriers.includes(owner)?[base.concat(idle(owner))]:[];
      for(const set of [base,...extra]) {
        if(best&&set.length>=best.length) continue;
        if(!['red','blue'].every(c=>set.some(t=>t.at&&t.side===c))) continue;
        if(chosen.some(t=>t.kind==='support'&&!set.some(u=>u.id===t.target)||
          t.type==='corvette'&&t.at[0]!==t.to[0]&&t.at.slice(1)!==t.to.slice(1)&&!set.some(u=>u.at===t.to))) continue;
        const core=components(set).find(c=>c.includes(chosen[0]));
        tried++;
        if(category(local(core))!==g.kind) continue;
        best=set;
      }
    }
    if(best) {
      const rows=best.map(t=>input.find(r=>r[0]===t.id).slice(0,t.kind?6:4));
      const s=components(position(rows)).find(c=>c.some(t=>t.kind)),h=analyze(s);
      assert.equal(h.kind,g.kind);
      return {tried,rows,group:h,trace:evidence(s,h)};
    }
    const next=new Map();
    for(const ix of layer.values()) for(const j of new Set(ix.flatMap(i=>neighbors[i]))) {
      if(ix.includes(j)) continue;
      const ids=[...ix,j].sort((a,b)=>a-b);
      next.set(ids.join(','),ids);
    }
    layer=next;
  }
  throw Error('missing witness '+JSON.stringify(g.ids));
}
module.exports={tables,join,evidence,minimum};
