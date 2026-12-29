'use strict';
const assert=require('node:assert/strict');
const {position,sorted}=require('../battle-simulation/model.cjs');
const {components,context}=require('../battle-simulation/global.cjs').tools;
const {allowed}=require('../carrier-p15/gate.cjs');
const {fight}=require('../resolution-p13/solver.cjs');
const {state}=require('../resolution-p14/study.cjs');
const models=['A','B','C','D'];
const mobile=t=>t?.kind==='attack';
const ids=s=>sorted(s.map(t=>t.id));
function part(s,model) {
  const {resident,incoming,cycle}=context(s);
  const ring=new Set(cycle.map(u=>u.at));
  assert(cycle.every(mobile));
  const detached=at=>mobile(resident.get(at))&&(model==='A'||model==='B'||ring.has(at));
  const dead=new Set(),moves=new Set(),off=new Set(),active=new Set(),wings=new Set();
  const claims=new Map(),log=[],done=new Set();
  const cells=new Set([...resident.keys(),...incoming.keys()]);
  const deps=new Map();
  for(const at of cells) {
    const owner=resident.get(at);
    const needs=(incoming.get(at)||[]).filter(t=>t.kind==='support').map(t=>t.at);
    if(mobile(owner)&&!detached(at))needs.push(owner.to);
    deps.set(at,needs);
  }
  let stage=0;
  function battle(at,team,contact=false) {
    assert.equal(new Set(team.map(t=>t.id)).size,team.length);
    for(const t of team)assert(!dead.has(t.id));
    const r=fight(team,'B');
    let entrant=r.entrant;
    if(model==='D'&&ring.has(at)) {
      const through=team.find(t=>t.at&&ring.has(t.at));
      assert(through);
      if(!r.dead.includes(through))entrant=through;
    }
    const event={stage,at,phase:contact?'contact':'target',
      team:team.map(t=>[t.id,t.role]).sort(),dead:ids(r.dead),entry:entrant?.id??null};
    return {event,entrant};
  }
  function consume(event) {
    for(const id of event.dead) {assert(!dead.has(id));dead.add(id);}
    log.push(event);
  }
  function enter(t) {
    if(t.role==='wing') wings.add(t.to);
    else {assert(mobile(t));moves.add(t.id);}
  }
  while(done.size<cells.size) {
    stage++;
    const ready=[...cells].filter(c=>!done.has(c)&&deps.get(c).every(d=>done.has(d)));
    assert(ready.length,'dependency cycle');
    const used=new Set();
    const batch=ready.map(at=>{
      const home=resident.get(at),team=[];
      if(home&&!detached(at)&&!dead.has(home.id)&&!moves.has(home.id))
        team.push({...home,role:'home'});
      for(const u of incoming.get(at)||[]) {
        if(dead.has(u.id)) {assert.equal(u.kind,'support');off.add(u.id);continue;}
        assert(!active.has(u.id));active.add(u.id);
        team.push({...u,role:u.kind});
      }
      for(const u of team){assert(!used.has(u.id),'two roles in one stage');used.add(u.id);}
      return battle(at,team);
    });
    for(const {event,entrant} of batch) {
      done.add(event.at);consume(event);
      if(entrant) {
        if(detached(event.at)&&model!=='D'&&model!=='A')claims.set(event.at,entrant);
        else enter(entrant);
      }
    }
    if(model==='C'&&stage===1) contacts();
  }
  if(model==='B')contacts();
  function contacts() {
    // The target entitlement is fixed even if the entrant later dies in contact.
    const forward=new Set([...claims.values()].map(t=>t.id));
    const duels=[];
    stage++;
    for(const [at,u] of claims) {
      const owner=resident.get(at);
      if(dead.has(owner.id)||forward.has(owner.id)||moves.has(owner.id))enter(u);
      else duels.push(battle(at,[{...owner,role:'home'},u],true));
    }
    const touched=new Set();
    for(const {event,entrant} of duels) {
      for(const [id] of event.team){assert(!touched.has(id));touched.add(id);}
      consume(event);
      if(entrant)enter(entrant);
    }
    claims.clear();
  }
  assert(s.every(t=>!t.kind||active.has(t.id)!==off.has(t.id)));
  assert(s.every(t=>!mobile(t)&&t.kind!=='wing'||active.has(t.id)));
  const positions=[],unplaced=[];
  for(const t of s) {
    if(!t.at||dead.has(t.id)){assert(!moves.has(t.id));continue;}
    if(mobile(t)&&model==='A'&&!moves.has(t.id))unplaced.push(t.id);
    else positions.push([t.id,moves.has(t.id)?t.to:t.at]);
  }
  assert.equal(new Set([...positions.map(t=>t[1]),...wings]).size,positions.length+wings.size);
  assert.equal(positions.length+unplaced.length+s.filter(t=>t.at&&dead.has(t.id)).length,resident.size);
  return {ids:ids(s),cycle:ids(cycle),dependencies:[...deps],log,unplaced:sorted(unplaced),
    active:sorted(active),off:sorted(off),moves:sorted(moves),dead:sorted(dead),wings:sorted(wings),positions:positions.sort()};
}
function solve(rows,model,opts={}) {
  assert(models.includes(model));
  if(!opts.diagnostic)assert(allowed(rows,'A',opts.spent),'invalid COMMAND');
  const ships=position(rows,opts.spent);
  const groups=components(ships).map(s=>part(s,model));
  const output={model,groups};
  for(const k of ['active','off','moves','dead','wings','unplaced','positions'])output[k]=groups.flatMap(g=>g[k]).sort();
  if(!output.unplaced.length)output.final=state(ships,output.positions,{...opts,rules:'P17-'+model});
  return output;
}
module.exports={solve,models,part};
