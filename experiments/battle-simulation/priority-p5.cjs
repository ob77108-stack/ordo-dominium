'use strict';
const {evaluate}=require('./model.cjs');

// The first filter asks whether the simultaneous maneuver is a complete
// lawful branch, not merely whether all destinations could be empty.
function maneuver(ships,p,alternatives,graph) {
  if(!p.circuit.length || alternatives.length<2) return null;
  const ring=new Set(p.circuit);
  if(ships.some(s=>ring.has(s.id)&&s.kind!=='attack')) return null;
  const all=alternatives.filter(a=>p.circuit.every(id=>a.moves.includes(id)));
  if(all.length!==1) return null;
  const [branch]=all;
  const r=evaluate(ships,new Set(branch.excluded),new Set(branch.moves));
  if(r.twice.length || p.circuit.some(id=>!r.elected.has(id)||r.losses.has(id))) return null;
  const outside=ships.filter(s=>s.at&&!ring.has(s.id));
  const wings=ships.filter(s=>s.kind==='wing');
  const targets=new Set(ships.filter(s=>ring.has(s.id)).map(s=>s.at));
  const detached=outside.every(s=>!targets.has(s.to)||graph.locked.includes(s.id));
  // "reduced" requires that no external hull can still act on a ring cell.
  const scope=!outside.length && wings.length?'wings':
    detached && wings.length?'reduced':
    outside.every(s=>graph.locked.includes(s.id)||alternatives.every(a=>!a.excluded.includes(s.id)))?'stable':'wide';
  return {scope,branch,outside:outside.map(s=>s.id).sort(),wings:wings.map(s=>s.id).sort()};
}
const levels=['none','wings','reduced','stable','wide'];
function allows(level,proposal) {
  if(!levels.includes(level)) throw Error('Unknown maneuver profile');
  return !!proposal && levels.indexOf(level)>=levels.indexOf(proposal.scope);
}
module.exports={maneuver,allows};
