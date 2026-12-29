'use strict';
// Isolated P5. 'B' is the P4 benchmark upgraded with UNIQUE CONSISTENCY.
// Other profiles are counterfactuals, not additional rules of the game.
const assert=require('node:assert/strict');
const {causal}=require('./causal.cjs');
const {tools:{finalize}}=require('./global.cjs');
const {evaluate,sorted}=require('./model.cjs');
const {diagnose,strip}=require('./abort.cjs');
const {unique}=require('./unique-p5.cjs');
const {maneuver,allows}=require('./priority-p5.cjs');

const profiles={
  unique:['none','hold'],B:['none','all'],wings:['wings','all'],
  guard:['wings','stop'],plainKeep:['none','retain'],keep:['wings','retain'],
  reduced:['reduced','retain'],common:['reduced','common'],stable:['stable','retain'],wide:['wide','retain']
};
function prepare(ships,prior=causal(ships)) {
  return {ships,prior,groups:prior.parts.filter(p=>p.reason).map(p=>{
    const group=ships.filter(s=>p.group.includes(s.id));
    const u=unique(group,p);
    const graph=u.alternatives?diagnose(group,p):null;
    const proposal=u.alternatives?maneuver(group,p,u.alternatives,graph):null;
    return {p,u,proposal,graph};
  })};
}

function decision({p,u,proposal,graph},level,policy) {
  const info={group:p.group,reason:p.reason,proof:u.proof,scope:proposal?.scope};
  if(u.hold) return {...info,hold:u.hold};
  if(u.answer) return {...info,chosen:'unique',answer:u.answer};
  if(allows(level,proposal)) return {...info,chosen:'maneuver',answer:proposal.branch};
  if(graph.hold) return {...info,hold:graph.hold};
  const core=sorted(new Set(graph.cores.flat()));
  const guaranteed=new Set(graph.assured);
  // No vacuous implication when there are zero solutions. A wing is
  // never in a hull SCC. Include guarantees outside the intervention too.
  if(u.alternatives.length) for(const id of graph.live) {
    if(u.alternatives.every(a=>!a.excluded.includes(id))) guaranteed.add(id);
  }
  const protectedIDs=core.filter(id=>guaranteed.has(id));
  const affected=core.filter(id=>graph.assured.includes(id));
  const sharedMoves=u.alternatives.length?u.alternatives[0].moves.filter(id=>
    u.alternatives.every(a=>a.moves.includes(id))):[];
  // Separate sensitivity test: a veto common to ALL ordinary branches
  // is carried forward only outside the disputed SCC and only at abort.
  const sharedOff=policy==='common'&&u.alternatives.length?
    u.alternatives[0].excluded.filter(id=>!graph.locked.includes(id)&&!core.includes(id)&&
      u.alternatives.every(a=>a.excluded.includes(id))):[];
  const audit={...info,sharedMoves,sharedOff,cores:graph.cores,guaranteed:sorted(guaranteed),protectedIDs,affected,
    fixed:graph.fixed,depart:graph.depart,locked:sorted([...graph.locked,...sharedOff])};
  if(policy==='hold') return {...audit,hold:'ordinary-not-unique'};
  if(policy==='stop' && protectedIDs.length) return {...audit,hold:'protected-order'};
  const cancel=['retain','common'].includes(policy)?core.filter(id=>!guaranteed.has(id)):core;
  if(!cancel.length) return {...audit,hold:'entire-core-protected'};
  assert(cancel.every(id=>!graph.fixed.includes(id)));
  return {...audit,cancel};
}

function resolve(ships,profile='B',prepared,previous={active:false,holder:null,count:0}) {
  assert(Object.hasOwn(profiles,profile));
  const [level,policy]=profiles[profile];
  // A cached phase carries its own DOMINIUM context. Rebuild on explicit override.
  let step=prepared && arguments[3]===undefined ? prepared : prepare(ships,causal(ships,previous));
  const cancelled=new Set(),locked=new Set(),required=new Set(),departures=new Set();
  const history=[],commonMoves=new Set();
  function metadata() {
    return {profile,history,cancel:sorted(cancelled),locked:sorted(locked)};
  }
  for(;;) {
    const {prior,groups,ships:active}=step;
    const decisions=groups.map(g=>decision(g,level,policy));
    if(decisions.length) history.push(decisions);
    const cuts=decisions.filter(d=>d.cancel);
    if(cuts.length) {
      for(const d of cuts) {
        for(const id of d.cancel) {
          assert(!cancelled.has(id)&&!locked.has(id));
          cancelled.add(id);
        }
        for(const id of d.locked) locked.add(id);
        for(const id of d.guaranteed) required.add(id);
        for(const id of d.depart) departures.add(id);
        for(const id of d.sharedMoves) commonMoves.add(id);
      }
      const reduced=strip(ships,new Set([...cancelled,...locked]));
      step=prepare(reduced,causal(reduced,previous));
      continue;
    }
    const holds=decisions.filter(d=>d.hold).map(d=>d.hold);
    if(holds.length) return {...metadata(),status:'open',holds};
    if(prior.status==='resolved'&&!cancelled.size)
      return {...prior,...metadata(),lostGuarantees:[],lostDepartures:[],lostCommonMoves:[]};
    const accepted=new Map(groups.map(({p},i)=>[p,decisions[i]]));
    const parts=prior.parts.map(p=>{
      if(!p.reason) return p;
      const d=accepted.get(p);
      assert(d.answer);
      return {group:p.group,rule:d.chosen,...d.answer};
    });
    const final=finalize(active,previous,parts);
    const excluded=new Set([...cancelled,...locked,...final.excluded]);
    const moves=new Set(final.moves);
    const lostGuarantees=sorted([...required].filter(id=>excluded.has(id)));
    const lostDepartures=sorted([...departures].filter(id=>!moves.has(id)));
    const lostCommonMoves=sorted([...commonMoves].filter(id=>!moves.has(id)));
    if((policy!=='all'&&(lostGuarantees.length||lostDepartures.length))||
       (policy==='common'&&lostCommonMoves.length))
      return {...metadata(),status:'open',holds:['lost-premise'],lostGuarantees,lostDepartures,lostCommonMoves};
    const r=evaluate(ships,excluded,moves);
    assert.deepEqual(r.elected,moves);
    assert(!r.twice.length&&[...r.interrupted].every(id=>excluded.has(id)));
    assert.deepEqual(sorted(r.losses),final.dead);
    assert.deepEqual(r.survivors.map(([id,,,at])=>[id,at]).sort(),final.positions);
    const contributions=ships.filter(t=>t.kind&&!excluded.has(t.id)).map(t=>[t.id,t.kind,t.to]);
    const events=[];
    for(const s of ships) {
      const emit=(kind,cell)=>events.push({id:s.id,kind,cell});
      if(locked.has(s.id)) emit('interrupted',s.at);
      if(!cancelled.has(s.id)) continue;
      assert(s.at&&s.kind&&s.kind!=='wing');
      emit('start',s.at);emit('approach',s.to);emit('causal-abort',s.to);
      if(!r.home.has(s.id)) emit('return',s.at);
      if(ships.some(t=>t.to===s.at&&s.side!==t.side&&!excluded.has(t.id))) emit('home-combat',s.at);
    }
    return {...final,...metadata(),lostGuarantees,lostDepartures,lostCommonMoves,excluded:sorted(excluded),
      contributions,events:events.concat(final.events)};
  }
}
module.exports={prepare,resolve,profiles};
