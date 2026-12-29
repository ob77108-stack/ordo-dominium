'use strict';
const assert=require('node:assert/strict');
const {hand}=require('./inputs.cjs');
const {analyze,models,signature,fight}=require('./solver.cjs');
const {transform}=require('./audit.cjs');
const {command,OD,cell}=require('../command-p12/common.cjs');
const {fixtures}=require('../battle-simulation/fixtures-p5.cjs');
const {position,sorted}=require('../battle-simulation/model.cjs');
const {view}=require('../battle-simulation/dominium-p7.cjs');
const {hold,swap}=require('../command-p12/tactics.cjs');
const R='red',U='blue',V='corvette',K='cruiser',L='battlecruiser',H='carrier',T='battleship',F='frigate';
const flipWinner=[['A',R,L,'D4','+B',2],['B',R,L,'E4','+C',1],['C',R,T,'E5'],
  ['X',U,T,'E3','E4',1],['Y',U,H,'E6','E5',2]];
const diagonal=[['A',R,L,'D5','D4',1],['X',U,L,'E4','D4',1],['B',U,L,'D6','D5',2],['Y',R,L,'F4','E4',2]];
const central=[['A',R,L,'E5','F5',2],['B',R,L,'G5','F5',1],['X',U,L,'F5','E5',2],['Y',U,L,'D5','E5',1]];
const entry=[['A',R,L,'D4','E4',1],['B',R,L,'F4','E4',2],['X',U,V,'J10']];
const cases={flipWinner,diagonal,central,entry,middle:hand.middle,sector:hand.sector,tree:hand.emptyTree,
  two:hand.two,distance:hand.distance,second:fixtures.second,first:fixtures.first,twins:fixtures.twins,
  nested:fixtures.nested,wingPivot:fixtures.wingPivot,mismatch:fixtures.mismatch};
function current(rows) {
  const b=view(rows);assert(b.eligible);
  return b.control?hold(b.control):{active:true,count:0,holder:null};
}
function editor(mode) {
  const g=command(OD,flipWinner),log=[];
  function set(id,at,kind='SUPPORT') {
    assert(g.apply(id,cell(at),kind));
    log.push(g.orders().map(o=>[o.id,o.kind,o.to,o.sequence]));
  }
  if(mode==='change'||mode==='replace') set('A','C4','MOVE');
  if(mode==='direct') set('A','E4');
  set('B','E5');
  if(mode==='change') set('A','D4','CANCEL');
  if(mode!=='direct') set('A','E4');
  if(mode==='requeue') {set('B','E4','CANCEL');set('B','E5');}
  assert(g.confirm()&&g.accept());
  set('X','E4','ATTACK');set('Y','E5','ATTACK');
  assert(g.confirm());
  const rows=g.snapshot();
  return {log,rows,winners:Object.fromEntries(models.map(m=>[m,analyze(rows,m,{prior:current(rows)}).state.score]))};
}
// Independent Cartesian check for small examples: no local table join.
// Uses the same single-cell loss policy. Enumerate every D/S/M assignment.
function exhaustive(rows,m) {
  const ships=position(rows),orders=ships.filter(t=>t.kind&&t.at);
  const found=[],X=new Set(),M=new Set();
  let attempts=0;
  function walk(i) {
    if(i<orders.length) {
      const t=orders[i];
      walk(i+1);X.add(t.id);walk(i+1);X.delete(t.id);
      if(t.kind==='attack') {M.add(t.id);walk(i+1);M.delete(t.id);}
      return;
    }
    attempts++;
    const cells=new Map(),add=(c,t,role)=>{
      if(!cells.has(c)) cells.set(c,[]);
      cells.get(c).push({...t,role});
    };
    for(const t of ships) {
      if(t.at&&!M.has(t.id)) add(t.at,t,'home');
      if(t.kind&&!X.has(t.id)) add(t.to,t,t.kind);
    }
    const dead=[],gone=[],depart=[],wings=[];
    for(const [at,units] of cells) {
      const r=fight(units,m);
      for(const d of r.dead) {
        dead.push(d.id);
        if(d.role==='home'&&d.kind) gone.push(d.id);
      }
      if(r.entrant?.role==='attack') depart.push(r.entrant.id);
      if(r.entrant?.role==='wing') wings.push(at);
    }
    const equal=(a,b)=>a.length===b.size&&a.every(id=>b.has(id));
    if(!equal(gone,X)||!equal(depart,M)) return;
    const veto=[];
    for(const t of orders) if(t.kind==='attack'&&X.has(t.id)) {
      const u={...t,role:'attack'};
      if(fight([...(cells.get(t.to)||[]),u],m).entrant===u) veto.push(t.id);
    }
    const positions=ships.filter(t=>t.at&&!dead.includes(t.id)).map(t=>[t.id,M.has(t.id)?t.to:t.at]).sort();
    assert.equal(new Set(positions.map(t=>t[1])).size,positions.length);
    assert.equal(new Set(dead).size,dead.length);
    found.push({moves:sorted(M),excluded:sorted(X),dead:dead.sort(),wings:wings.sort(),positions,veto:veto.sort()});
  }
  walk(0);
  return {attempts,found};
}
function* families() {
  const lines=[L,H,T],all=[V,F,K,L,T,H],legal=a=>a.every(t=>a.filter(y=>y===t).length<=([H,T].includes(t)?1:t===V?8:2));
  for(const a of lines) for(const b of lines) for(const c of all) for(const x of lines) for(const y of lines) {
    if(!legal([a,b,c])||!legal([x,y])) continue;
    yield ['middle',flipWinner.map((t,i)=>[t[0],t[1],[a,b,c,x,y][i],...t.slice(3)])];
  }
  for(const v of [V,K]) for(const c of all) for(const x of [L,T]) for(const y of all) {
    if(!legal([v,c,v])||!legal([x,y])) continue;
    yield ['sector',hand.sector.map((t,i)=>[t[0],t[1],[v,c,v,x,y][i],...t.slice(3)])];
  }
}
function run() {
  const selected={},edit={},matrix={},examples={};
  for(const mode of ['direct','change','replace','requeue']) edit[mode]=editor(mode);
  for(const [id,rows] of Object.entries(cases)) {
    const prior=current(rows),data=selected[id]={rows,prior};
    for(const m of models) {
      const p=analyze(rows,m,{prior});
      for(const mode of ['flip','rename','reverse']) transform(rows,prior,p,m,mode);
      const q=exhaustive(rows,m);
      const ordered=a=>a.map(t=>signature(t)+JSON.stringify(t.veto)).sort();
      const groups=p.groups.filter(g=>g.ids.some(i=>rows.some(t=>t[0]===i&&t[4])));
      assert.equal(groups.length,1);
      const core=groups[0];
      const result=q.found.map(a=>({...a,positions:a.positions.filter(([id])=>core.ids.includes(id))}));
      assert.deepEqual(ordered(result),ordered(core.weak),id+' '+m);
      assert.deepEqual(ordered(result.filter(a=>!a.veto.length)),ordered(core.strict));
      data[m]={kind:p.kind,score:p.state?.score,attempts:q.attempts,core};
    }
  }
  for(const [name,rows] of families()) {
    const prior=current(rows);
    for(const m of models) {
      const stats=(matrix[name]??={})[m]??={n:0,board:0,control:0,winner:0,opposite:0,drawChange:0,activity:0};
      stats.n++;
      const [a,b]=[rows,swap(rows)].map(ts=>{
        const p=analyze(ts,m,{prior});
        for(const mode of ['flip','rename','reverse']) transform(ts,prior,p,m,mode);
        assert.equal(p.kind,'UNIQUE');return p;
      });
      const first=a.state.score.winner,last=b.state.score.winner;
      const flags={board:JSON.stringify(a.state.board)!==JSON.stringify(b.state.board),
        control:a.state.control!==b.state.control,winner:first!==last,
        opposite:first&&last&&first!==last&&first!=='draw'&&last!=='draw',
        drawChange:first!==last&&[first,last].includes('draw'),
        activity:JSON.stringify(a.groups.map(g=>g.facts.active))!==JSON.stringify(b.groups.map(g=>g.facts.active))};
      for(const [k,v] of Object.entries(flags)) if(v) {
        stats[k]++;examples[name+'-'+m+'-'+k]??={rows,prior,first:a.state.score,last:b.state.score};
      }
    }
  }
  return {selected,edit,matrix,examples};
}
module.exports={exhaustive,cases,run,editor,current,families};
if(require.main===module) console.log(JSON.stringify(run(),null,2));
