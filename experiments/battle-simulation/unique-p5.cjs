'use strict';
// Independent of the P3 range/branch search: enumerate complete local
// relations and take their natural join on the physical order variables.
const assert=require('node:assert/strict');
const {clash,evaluate,sorted}=require('./model.cjs');
const {tools:{D,S,M,summary}}=require('./global.cjs');

function relations(ships,locked) {
  const cells=new Map();
  function cell(at) {
    if(!cells.has(at)) cells.set(at,{at,owner:null,incoming:[]});
    return cells.get(at);
  }
  for(const s of ships) {
    if(s.at) cell(s.at).owner=s;
    if(s.kind) cell(s.to).incoming.push({...s,role:s.kind});
  }
  const tables=[];
  for(const {at,owner,incoming} of cells.values()) {
    const moving=owner?.kind==='attack' && !locked.has(owner.id);
    const vars=incoming.filter(s=>s.at);
    const columns=vars.map(s=>s.id);
    if(owner?.kind) columns.push(owner.id);
    if(!columns.length) continue;
    const rows=[];
    const units=incoming.filter(s=>!s.at);
    const enabled=new Set();
    function visit(i,depart) {
      if(i<vars.length) {
        const s=vars[i];
        visit(i+1,depart);
        if(!locked.has(s.id)) {
          units.push(s);
          enabled.add(s.id);
          visit(i+1,depart);
          enabled.delete(s.id);
          units.pop();
        }
        return;
      }
      const {dead,entrant}=clash(units);
      const values=[];
      for(const s of vars) {
        if(enabled.has(s.id)) values.push(entrant?.id===s.id?M:S);
        else {
          // A D hypothesis is tested before it becomes an exclusion.
          // An already established cancellation is never reactivated.
          if(s.kind==='attack' && !locked.has(s.id) &&
             clash([...units,s]).entrant?.id===s.id) return;
          values.push(D);
        }
      }
      if(owner?.kind) {
        const died=dead.some(t=>t.role==='home');
        values.push(depart?M:locked.has(owner.id)||died?D:S);
      }
      rows.push(values);
    }
    if(moving) visit(0,true);
    if(owner) units.push({...owner,role:'home'});
    visit(0,false);
    tables.push({at,columns,rows});
  }
  return tables;
}

function extensions(ships,locked=new Set()) {
  const tables=relations(ships,locked), answers=[];
  let nodes=0;
  function join(rest,values) {
    nodes++;
    if(!rest.length) {
      const X=new Set(),moves=new Set();
      for(const [id,value] of values) {
        if(value===D) X.add(id);
        if(value===M) moves.add(id);
      }
      const r=evaluate(ships,X,moves);
      assert.deepEqual(r.elected,moves);
      assert(!r.twice.length && [...r.interrupted].every(id=>X.has(id)));
      assert([...X].every(id=>locked.has(id)||r.home.has(id)));
      assert.equal(new Set(r.survivors.map(s=>s[3])).size,r.survivors.length);
      answers.push(summary({X,moves,r}));
      return;
    }
    // A small relation first is a search optimization only. Every row
    // compatible with the partial assignment is explored.
    let chosen,options;
    for(const table of rest) {
      const rows=table.rows.filter(row=>table.columns.every((id,i)=>
        !values.has(id)||values.get(id)===row[i]));
      if(!rows.length) return;
      if(!options||rows.length<options.length) {chosen=table;options=rows;}
    }
    const next=rest.filter(t=>t!==chosen);
    for(const row of options) {
      const binding=new Map(values);
      chosen.columns.forEach((id,i)=>binding.set(id,row[i]));
      join(next,binding);
    }
  }
  join(tables,new Map());
  return {answers,nodes,rows:tables.reduce((n,t)=>n+t.rows.length,0)};
}

const codes=answers=>sorted(answers.map(a=>JSON.stringify([a.moves,a.excluded,a.dead,a.positions,a.wings])));

// With an all-off witness a closed support circuit has no independently
// guaranteed first participant. Never infer an anchor from a casualty that
// happens only if the support circuit has already been accepted.
function unique(ships,p) {
  const locked=new Set(p.certificates.filter(c=>c.why==='forced-vacancy-conflict').map(c=>c.id));
  const result=extensions(ships,locked);
  const proof={raw:result.answers.length,locked:sorted(locked),nodes:result.nodes,rows:result.rows};
  const comparable=['conditional','multiple','equal-maxima','no-solution'].includes(p.reason);
  if(!comparable || JSON.stringify(codes(result.answers))!==JSON.stringify(codes(p.alternatives)))
    return {proof,hold:'different-equations'};
  const masks=new Map(p.trace.map(t=>[t.id,t.mask]));
  const supports=ships.filter(s=>s.kind==='support');
  const ring=supports.filter(s=>p.circuit.includes(s.id));
  let lawful=result.answers;
  if(ring.length) {
    const allOff=lawful.filter(a=>ring.every(s=>a.excluded.includes(s.id)));
    if(allOff.length && ring.every(s=>masks.get(s.id)!==S)) {
      proof.noAnchor=ring.map(s=>s.id).sort();
      lawful=allOff;
    }
  }
  proof.lawful=lawful.length;
  if(lawful.some(a=>supports.some(s=>!a.excluded.includes(s.id)&&masks.get(s.id)!==S)))
    return {proof,hold:'support-not-grounded'};
  if(lawful.length===1) {
    const [answer]=lawful;
    return {proof,answer};
  }
  return {proof,alternatives:lawful};
}
module.exports={extensions,unique};
