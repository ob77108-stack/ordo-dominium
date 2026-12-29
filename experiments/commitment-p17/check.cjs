'use strict';
const assert=require('node:assert/strict');
const {clash,position,sorted}=require('../battle-simulation/model.cjs');
const {transform}=require('../symmetry-p16/controls.cjs');
const {solve}=require('./law.cjs');
const identity={ids:{get:x=>x},flip:x=>x,loc:x=>x};
function normalized(p,{ids,flip,loc}=identity) {
  const name=x=>ids.get(x),names=a=>a.map(name).sort();
  const t=p.final;
  const logs=p.groups.map(g=>JSON.stringify([names(g.ids),g.log.map(e=>
    [e.stage,loc(e.at),e.phase,e.team.map(([i,r])=>[name(i),r]).sort(),names(e.dead),e.entry&&name(e.entry)]).sort()])).sort();
  return [logs,names(p.off),names(p.active),names(p.dead),names(p.moves),p.wings.map(loc).sort(),
    t.board.map(([i,c,k,x])=>[name(i),flip(c),k,loc(x)]).sort(),t.used.map(flip).sort(),
    t.stage,flip(t.control),t.score.active,flip(t.score.holder),t.score.count,flip(t.score.winner),t.score.reason,
    t.registered,t.occurrence,t.next.map(([c,n,h,w])=>[flip(c),n,names(h),w]).sort()];
}
function mirror(rows,prior,p,mode) {
  const m=transform(rows,prior,mode),q=solve(m.next,p.model,{prior:m.prior});
  assert.deepEqual(normalized(p,m),normalized(q));
}
function verify(rows,p,spent=[]) {
  // Independent replay with the cell comparator from P1, including a check
  // that each loss is paid in a real enemy encounter.
  const s=position(rows,spent),byId=new Map(s.map(t=>[t.id,t]));
  const killed=new Set(),acted=new Set(),engaged=new Set(),x=new Set();
  for(const g of p.groups){
    const stages=new Set(),fought=new Set();
    for(const e of g.log){
      const team=e.team.map(([i,role])=>{
        const u=byId.get(i),slot=JSON.stringify([i,e.stage]);
        assert(!killed.has(i)&&!stages.has(slot));stages.add(slot);
        assert.equal(e.at,role==='home'?u.at:u.to);
        if(e.phase==='target'&&role!=='home'){
          assert(!acted.has(i));acted.add(i);
        }
        return {...u,role};
      });
      const hostile=team.some(u=>u.side!==team[0].side);
      if(hostile)for(const u of team){
        if(!u.at){assert(!fought.has(u.id));fought.add(u.id);}
        else if(engaged.has(u.id))x.add(u.id);
        engaged.add(u.id);
      }
      const result=clash(team);
      assert.deepEqual(e.dead,sorted(result.dead.map(t=>t.id)));
      for(const i of e.dead){assert(hostile&&!killed.has(i));killed.add(i);}
      const ring=p.model==='D'&&team.find(u=>u.role==='attack'&&g.cycle.includes(u.id)&&!killed.has(u.id));
      assert.equal(e.entry,ring?ring.id:result.entrant?.id??null);
    }
  }
  assert.deepEqual(sorted(acted),p.active);assert.deepEqual(sorted(killed),p.dead);
  const t=p.final,sites=new Map(t.board.map(([i,,,c])=>[i,c]));
  assert.equal(sites.size,t.board.length);assert.equal(new Set(sites.values()).size,sites.size);
  assert.deepEqual(t.dead,sorted(s.filter(u=>u.at&&killed.has(u.id)).map(u=>u.id)));
  for(const u of s) {
    if(!u.at){assert(acted.has(u.id)&&t.used.includes(u.side));continue;}
    if(u.kind&&!acted.has(u.id))assert(u.kind==='support'&&killed.has(u.id));
    if(killed.has(u.id))assert(!sites.has(u.id));
    else assert.equal(sites.get(u.id),p.moves.includes(u.id)?u.to:u.at);
  }
  assert(!t.airborne.length&&['COMMAND','END','DOMINIUM'].includes(t.stage));
  return sorted(x);
}
module.exports={normalized,verify,mirror};
