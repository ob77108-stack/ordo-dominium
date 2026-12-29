'use strict';
// P4: experimental policies. A P3 outcome, including an open one, is never
// mutated. Counterfactual calculations run on independent snapshots.
const assert=require('node:assert/strict');
const {causal}=require('./causal.cjs');
const {tools}=require('./global.cjs');
const {D,S,M,fixed,uncertain,ids,context,range,propagate}=tools;
const {sorted,evaluate}=require('./model.cjs');
const states=m=>[D,S,M].filter(b=>m&b);
const strip=(ships,off)=>ships.map(s=>off.has(s.id)?
  {...s,to:undefined,kind:undefined,target:undefined}:s);

// The edge i -> j exists if varying j alone can change the ordinary
// state of i. Test joint values, including the case when one order affects
// both the occupancy of the objective and the battle at home.
function influence(ctx,d,s) {
  const inputs=new Set();
  for (const t of ctx.incoming.get(s.at)||[]) if (uncertain(d.get(t))) inputs.add(t);
  if (s.kind==='attack') {
    for(const t of ctx.incoming.get(s.to)) if (s!==t && uncertain(d.get(t))) inputs.add(t);
    const t=ctx.resident.get(s.to);
    if(t && (d.get(t)&M) && !fixed(d.get(t))) inputs.add(t);
  }
  const vars=[...inputs], tmp=new Map(d), deps=[];
  // Hash-cons the finite truth table from its leaves upward. Equal
  // subfunctions are assigned the same number regardless of traversal.
  const table=new Map();
  function visit(i) {
    if(i===vars.length) {
      if(s.kind==='attack' && (range(ctx,tmp,s,true)&2)) return M;
      return range(ctx,tmp,s,false)&2 ? D : S;
    }
    const t=vars[i];
    const children=states(d.get(t)).map(value=>{tmp.set(t,value);return visit(i+1);});
    if(children.every(v=>v===children[0])) return children[0];
    if(!deps.includes(t)) deps.push(t);
    const key=i+'/'+children.join(',');
    if(!table.has(key)) table.set(key,table.size+8);
    return table.get(key);
  }
  visit(0);
  return deps;
}

// Reachability in both directions defines SCCs. Only sink SCCs can be
// tested independently. Ignore cycles with just one ordinary solution.
function sinks(edges) {
  const reach=new Map();
  for(const s of edges.keys()) {
    const set=new Set([s]);
    for(const t of set) for(const u of edges.get(t)) set.add(u);
    reach.set(s,set);
  }
  const seen=new Set(), groups=[];
  for(const [s,set] of reach) if(!seen.has(s)) {
    const group=[...set].filter(t=>reach.get(t).has(s));
    for(const t of group) seen.add(t);
    if(group.length===set.size) groups.push(group);
  }
  return groups;
}

function diagnose(ships,p) {
  const ctx=context(ships), pinned=new Map();
  const already=new Set(p.certificates.map(c=>c.id));
  for (const s of ships) if(already.has(s.id)) pinned.set(s,D);
  let d=propagate(ctx,new Map([...ctx.domains,...pinned]),pinned);
  if (!d) return {hold:'empty-domain',cores:[]};
  const fixedOff=ids(ships.filter(s=>d.get(s)===D));
  const live=ships.filter(s=>s.at&&s.kind&&d.get(s)!==D);
  const info={reason:p.reason,ordinary:p.alternatives.length,locked:fixedOff,
    potential:p.graph.scc,live:ids(live),fixed:ids(live.filter(s=>fixed(d.get(s)))),
    depart:ids(live.filter(s=>d.get(s)===M)),assured:ids(live.filter(s=>!(d.get(s)&D))),cores:[],layers:[]};
  if (p.reason==='conditional' && p.alternatives.length===1)
    return {...info,hold:'uncertified-single'};
  if (!['multiple','conditional','equal-maxima','no-solution'].includes(p.reason))
    return {...info,hold:'unclassified'};
  while (d) {
    const edges=new Map();
    for(const [s,m] of d) if(!fixed(m)) edges.set(s,influence(ctx,d,s));
    if(!edges.size) break;
    const groups=sinks(edges);
    const layer={edges:[...edges].map(([s,dep])=>[s.id,ids(dep)]),sinks:[]};
    info.layers.push(layer);
    const determined=new Map();
    for (const group of groups) {
      // External variables cannot affect these functions. Any single
      // external valuation suffices. Pinned external equations are not tested.
      const vals=new Map(d), frozen=new Map();
      for(const [s,m] of d) if(!group.includes(s)) {
        const val=states(m)[0];
        vals.set(s,val);
        frozen.set(s,val);
      }
      const solutions=[];
      function extend(v) {
        if(!v || solutions.length===2) return;
        const s=group.find(t=>!fixed(v.get(t)));
        if(!s) {solutions.push(v);return;}
        for(const bit of states(v.get(s))) {
          extend(propagate(ctx,new Map(v).set(s,bit),frozen));
          if(solutions.length===2) break;
        }
      }
      extend(propagate(ctx,vals,frozen));
      layer.sinks.push({orders:ids(group),solutions:solutions.length});
      if(solutions.length===1) for(const s of group) determined.set(s,solutions[0].get(s));
      else if(group.length>1) info.cores.push(ids(group));
    }
    if(info.cores.length || !determined.size) break;
    d=propagate(ctx,new Map([...d,...determined]),pinned);
  }
  if(!info.cores.length) info.hold='no-certified-cycle';
  return info;
}

// Inclusion-minimal successful interventions on the original disputed
// orders. Never rank by cardinality, casualties, ID or order of enumeration.
function minimal(ships,diag,core) {
  const minima=[];
  let probes=0;
  function succeeds(sub) {
    probes++;
    const reduced=strip(ships,new Set([...diag.locked,...sub]));
    const test=causal(reduced);
    // Other independent open components need their own intervention.
    return test.parts.every(p=>!p.reason || !p.group.some(id=>core.includes(id)&&!sub.includes(id)));
  }
  function visit(start,sub) {
    if(minima.some(a=>a.every(id=>sub.includes(id)))) return;
    if(sub.length && succeeds(sub)) {
      for(let j=minima.length-1;j>=0;j--)
        if(sub.every(id=>minima[j].includes(id))) minima.splice(j,1);
      minima.push(sub);
      return;
    }
    for(let i=start;i<core.length;i++) visit(i+1,[...sub,core[i]]);
  }
  visit(0,[]);
  const union=sorted(new Set(minima.flat()));
  const intersection=union.filter(id=>minima.every(m=>m.includes(id)));
  return {core,minima,union,intersection,probes};
}

function decision(ships,p,policy) {
  const group=ships.filter(s=>p.group.includes(s.id)), diag=diagnose(group,p);
  if(diag.hold) return {...diag,cancel:[]};
  const involved=sorted(new Set(diag.cores.flat()));
  let cancel;
  if(policy==='A') cancel=diag.live;
  else if(policy==='B') cancel=involved;
  else {
    diag.cuts=diag.cores.map(core=>minimal(group,diag,core));
    cancel=sorted(new Set(diag.cuts.flatMap(c=>policy==='I'?c.intersection:c.union)));
    if(!cancel.length) diag.hold='empty-intersection';
  }
  return {...diag,cancel,extra:cancel.filter(id=>!involved.includes(id)),
    fixedHit:cancel.filter(id=>diag.fixed.includes(id)),
    assuredHit:cancel.filter(id=>diag.assured.includes(id))};
}

function experiment(ships,policy,base,previous) {
  base??=causal(ships,previous);
  assert(['A','B','C','I'].includes(policy));
  if(base.status==='resolved') return {...base,policy,history:[],cancel:[],locked:[]};
  const cancel=new Set(),locked=new Set(),history=[];
  let active=ships,r=base;
  while(r.status==='open') {
    const decisions=r.parts.filter(p=>p.reason).map(p=>decision(active,p,policy));
    history.push(decisions);
    const batch=decisions.flatMap(p=>p.cancel);
    if(!batch.length) return {policy,status:'open',history,cancel:sorted(cancel),locked:sorted(locked),
      reasons:decisions.map(t=>t.hold)};
    for(const p of decisions) if(p.cancel.length) for(const id of p.locked) locked.add(id);
    for(const id of batch) {
      assert(!cancel.has(id)&&!locked.has(id)&&ships.some(s=>s.at&&s.kind&&s.id===id));
      cancel.add(id);
    }
    active=strip(ships,new Set([...cancel,...locked]));
    r=causal(active,previous);
  }
  const excluded=sorted(new Set([...r.excluded,...cancel,...locked]));
  const check=evaluate(ships,new Set(excluded),new Set(r.moves));
  assert.deepEqual(check.elected,new Set(r.moves));
  assert(!check.twice.length && [...check.interrupted].every(id=>excluded.includes(id)));
  assert.deepEqual(sorted(check.losses),r.dead);
  assert.deepEqual(check.survivors.map(([id,,,at])=>[id,at]).sort(),r.positions);
  const events=[];
  for (const s of ships) {
    const emit=(kind,cell)=>events.push({id:s.id,kind,cell});
    if(locked.has(s.id)) emit('interrupted',s.at);
    if(!cancel.has(s.id)) continue;
    emit('start',s.at);
    emit('approach',s.to);
    emit('causal-abort',s.to);
    if(!check.home.has(s.id)) emit('return',s.at);
    if(active.some(t=>t.to===s.at&&t.side!==s.side&&!excluded.includes(t.id))) emit('home-combat',s.at);
  }
  return {...r,policy,history,cancel:sorted(cancel),locked:sorted(locked),excluded,
    events:events.concat(r.events)};
}
module.exports={experiment,diagnose,strip};
