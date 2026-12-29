'use strict';
// Research only. No fallback, iteration limit, or ordering preference.
const {compare, sorted} = require('./model.cjs');
const {D,S,M,fixed,uncertain,ids,components,context,range,propagate,candidates,
  classify,symmetricPair,summary,finalize} = require('./global.cjs').tools;

// An over-approximation of the order-dependency graph. Edges point to
// prerequisites. The cell owner matters at a target only if it can depart.
function logic(ctx) {
  const edges=new Map();
  for (const s of ctx.domains.keys()) {
    if (!s.at) continue;
    const deps=new Set(ctx.incoming.get(s.at));
    if (s.kind==='attack') {
      const owner=ctx.resident.get(s.to);
      if (owner?.kind==='attack') deps.add(owner);
      for (const t of ctx.incoming.get(s.to)) if (s!==t) deps.add(t);
    }
    edges.set(s, [...deps].filter(t=>t.at));
  }
  const index=new Map(), low=new Map(), stack=[], active=new Set(), scc=[];
  function visit(s) {
    index.set(s,index.size);
    low.set(s,index.get(s));
    stack.push(s);
    active.add(s);
    for (const t of edges.get(s)) {
      if (!index.has(t)) {
        visit(t);
        low.set(s,Math.min(low.get(s),low.get(t)));
      } else if (active.has(t)) low.set(s,Math.min(low.get(s),index.get(t)));
    }
    if (low.get(s)!==index.get(s)) return;
    const component=[];
    let u;
    do {
      u=stack.pop();
      active.delete(u);
      component.push(u);
    } while (u!==s);
    scc.push(ids(component));
  }
  for (const s of edges.keys()) if (!index.has(s)) visit(s);
  return {scc,edges:[...edges].map(([s,deps])=>[s.id,ids(deps)])};
}

// If a threatened external order remains active, it MUST enter. Follow
// forced vacancies while retaining every optional competitor as optional.
// A contradiction refutes that order without choosing a speculative death.
function impossibleDeparture(ctx,d,start) {
  const trial=new Map(d), path=[], forced=new Set();
  let s=start;
  while (!forced.has(s)) {
    if (!(trial.get(s)&M)) return [...path,s.id];
    forced.add(s);
    trial.set(s,M);
    path.push(s.id);
    // A newly required mover may have taken another's sole destination.
    if ([...forced].some(t=>!(range(ctx,trial,t,true)&2))) return path;
    const owner=ctx.resident.get(s.to);
    if (!owner || !(trial.get(owner)&M) || forced.has(owner)) break;
    const standing=trial.get(owner)&(D|S);
    if (!standing || (range(ctx,new Map(trial).set(owner,standing),s,true)&2)) break;
    s=owner;
  }
  return null;
}

// An even ring can exchange sides by a rotation of order > 2. Require
// transitivity on the entire disputed orbit, not merely equal group strength.
function rotationalOrbit(ctx,top,choices) {
  const ring=ctx.cycle;
  if (choices.length!==2 || top.length!==ring.length || ring.length<4) return false;
  const [a,b]=choices;
  if (!ring.every(s=>(a.X.has(s.id)&&b.moves.has(s.id)) ||
                    (b.X.has(s.id)&&a.moves.has(s.id)))) return false;
  const rotation=new Map();
  for (const [i,s] of ring.entries()) rotation.set(s,ring[(i+1)%ring.length]);
  // The certificate is deliberately limited to leaf reinforcements.
  for (const [s,t] of [...rotation]) {
    const leaves=u=>ctx.incoming.get(u.at).filter(v=>!ring.includes(v)).sort((x,y)=>
      x.type===y.type?x.seq-y.seq:x.type<y.type?-1:1);
    const l=leaves(s),r=leaves(t);
    if (l.length!==r.length || l.some(v=>ctx.incoming.has(v.at))) return false;
    for (const [j,v] of l.entries()) rotation.set(v,r[j]);
  }
  if (rotation.size!==ctx.ships.length) return false;
  for (const [s,t] of rotation) {
    if (s.type!==t.type || s.side===t.side || s.kind!==t.kind) return false;
    if (a.X.has(s.id)!==b.X.has(t.id) || a.moves.has(s.id)!==b.moves.has(t.id)) return false;
    for (const u of ctx.incoming.get(s.to)) if (u.type===s.type && u.side===s.side &&
        (s.seq<u.seq)!==(t.seq<rotation.get(u).seq)) return false;
  }
  return true;
}

function resolveGroup(ships) {
  const ctx=context(ships);
  const {cycle,domains,stats}=ctx;
  const graph=logic(ctx), pinned=new Map(), certificates=[], trace=[];
  const info={group:ids(ships),circuit:ids(cycle),graph,stats,certificates,trace,rule:'ordinary'};
  const gap=(reason,list=[])=>({...info,reason,alternatives:list.map(summary)});
  const pin=(s,mask,why,proof={})=>{
    pinned.set(s,mask);
    if (mask===D) certificates.push({id:s.id,why,round:stats.rounds,...proof});
  };
  const recompute=()=>propagate(ctx,new Map([...domains,...pinned]),pinned,trace);
  let d=recompute();
  if (!d) return gap('empty-domain');
  while (true) {
    const cuts=[];
    for (const [s,m] of d) {
      if (m!==(D|M) || cycle.includes(s) || range(ctx,d,s,false)!==2) continue;
      const path=impossibleDeparture(ctx,d,s);
      if (path) cuts.push([s,path]);
    }
    if (!cuts.length) break;
    for (const [s,path] of cuts) pin(s,D,'forced-vacancy-conflict',{path});
    d=recompute();
    if (!d) return gap('after-vacancy');
  }

  const rule=classify(ctx,d,true), initial=d;
  info.rule=rule.kind;
  let joint=null, list;
  function abort(pair,choices) {
    info.rule='aborted';
    info.pivots=ids(pair);
    info.beforeAbort=choices.map(summary);
    for (const s of pair) pin(s,D,'mirror',{pair:info.pivots});
  }
  if (rule.kind==='conditional') return gap('conditional',candidates(ctx,d,pinned));
  if (rule.kind==='free' || rule.kind==='ungrounded') {
    for (const s of cycle) pin(s,rule.kind==='free'?M:D,'no-anchor',{circuit:ids(cycle)});
  }
  if (rule.kind==='joint') {
    const groups=rule.pivots.map(owner=>({owner,units:ctx.incoming.get(owner.at)
      .filter(s=>s.side!==owner.side && d.get(s)!==D)}));
    info.groups=groups.map(g=>({target:g.owner.id,units:ids(g.units)}));
    const top=groups.filter(g=>groups.every(t=>compare(g.units,t.units)>=0));
    info.pivots=ids(top.map(g=>g.owner));
    if (top.length===1) {
      joint=top[0];
      pin(joint.owner,D,'dominant-inversion',{groups:info.groups});
    } else {
      const choices=candidates(ctx,d,pinned);
      const pair=top.map(g=>g.owner);
      if (!(groups.length===2 && symmetricPair(ctx,pair,choices)) &&
          !rotationalOrbit(ctx,pair,choices)) return gap('equal-maxima',choices);
      abort(pair,choices);
    }
  }
  if (rule.kind!=='ordinary') d=recompute();
  if (d && [...d].some(([s,m])=>s.kind==='support'&&!fixed(m))) return gap('support',candidates(ctx,d,pinned));
  list=candidates(ctx,d,pinned);
  if (!cycle.length && list.length===2 && d) {
    const pair=ships.filter(s=>list[0].X.has(s.id)!==list[1].X.has(s.id));
    if (pair.length===2 && pair[0].to===pair[1].to && !ctx.resident.has(pair[0].to) &&
        graph.scc.some(c=>pair.every(s=>c.includes(s.id))) &&
        pair.every(s=>range(ctx,d,s,false)===2) && symmetricPair(ctx,pair,list)) {
      abort(pair,list);
      d=recompute();
      list=candidates(ctx,d,pinned);
    }
  }
  if (list.length!==1) return gap(list.length?'multiple':'no-solution',list);
  const [result]=list;
  if (pinned.size) for (const s of cycle) for (const t of ctx.incoming.get(s.to)) {
    if (t!==s && !uncertain(initial.get(t)) && result.X.has(t.id)!==(initial.get(t)===D))
      return gap('changed-premise',list);
  }
  if (joint && (!result.r.home.has(joint.owner.id) ||
      joint.units.some(t=>result.X.has(t.id)))) return gap('lost-group',list);
  for (const s of ships) if (result.X.has(s.id) && !pinned.has(s)) {
    const step=trace.findLast(t=>t.id===s.id && t.mask===D);
    certificates.push({id:s.id,why:step?'home-loss':'single-extension',
      round:step?.round??stats.rounds,home:s.at,target:s.to});
  }
  return {...info,...summary(result)};
}

function causal(ships,previous={active:false,holder:null,count:0}) {
  const parts=components(ships).map(resolveGroup);
  const r=finalize(ships,previous,parts);
  if (r.status==='resolved') {
    const X=new Set(r.excluded);
    r.contributions=ships.filter(s=>s.kind&&!X.has(s.id)).map(s=>[s.id,s.kind,s.to]);
  }
  return r;
}
module.exports={causal};
