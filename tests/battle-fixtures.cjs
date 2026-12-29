'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const scripts=['config','board','movement','command','protocol','battle','plans','deployment','game'];
// Expose the private mathematical step to the test process only. Single-fleet
// projections in the historical corpus are not playable COMMAND sessions.
const source=scripts.map(n=>fs.readFileSync(path.join(__dirname,'../js',n+'.js'),'utf8')).join('\n');
const OD=Function(source.replace('return Object.freeze({resolveWego});',
  'OD.projectComponent=calculate;return Object.freeze({resolveWego});')+'\nreturn OD;')();
const {sides,bySide,rules,canonVersion}=OD.command;
const {solve}=require('../experiments/commitment-p17/law.cjs');
const {normalized}=require('../experiments/commitment-p17/check.cjs');
const {transform}=require('../experiments/symmetry-p16/controls.cjs');

function fixture(rows,prior={active:false,holder:null,count:0},spent=[]) {
  const hulls=[],board=[],orders=bySide(()=>[]),wings={},queue=bySide(()=>[]);
  for(const [id,side,type,cell] of rows) if(cell) {
    hulls.push({id,side,type,alive:true});board.push({cell,id});
  }
  for(const s of sides) {
    for(const [type,n] of Object.entries(OD.command.roster)){
      const present=hulls.filter(h=>h.side===s&&h.type===type).length;
      for(let j=present;j<n;j++) hulls.push({id:'absent:'+s+type+j,side:s,type,alive:false});
    }
    const carrierId=hulls.find(h=>h.side===s&&h.type==='carrier').id;
    wings[s]={carrierId,spent:spent.includes(s),order:null};
  }
  for(const [id,s,,cell,target,sequence] of rows) if(target) {
    const targetId=target.startsWith('+')?target.slice(1):null;
    const to=targetId?board.find(h=>h.id===targetId).cell:target;
    const kind=!cell?'AIR_WING':targetId?'SUPPORT':board.some(h=>h.cell===to)?'ATTACK':'MOVE';
    if(cell) orders[s].push({shipId:id,kind,to,targetId,sequence});
    else wings[s].order={kind,to,sequence};
    queue[s].push({sequence,kind,sourceId:cell?id:wings[s].carrierId});
  }
  for(const s of sides) queue[s].sort((a,b)=>a.sequence-b.sequence);
  return {size:10,canonVersion,rules,wegoId:'first',hulls,board,orders,wings,queue,dominium:prior,history:[]};
}
function run(t) {
  const response=OD.battle.resolveWego(t);
  if(!response.ok) {
    if(response.errors[0].path==='fleet') return OD.projectComponent(OD.command.prepare(t));
    assert.fail(JSON.stringify(response.errors));
  }
  return response.result;
}

// Project the actual event stream back onto P17's causal vocabulary.
function trace(rows,r) {
  const roles={MOVE:'attack',ATTACK:'attack',SUPPORT:'support',HOME:'home',AIR_WING:'wing'};
  const id=([kind,key])=>kind==='HULL'?key:rows.find(t=>!t[3]&&t[1]===key)[0];
  const groups=new Map(),byCell=new Map(),off=[],active=[],dead=[],moves=[],wings=[],placed=[],used=[];
  const lost=new Set(),sites=new Set();
  for(const e of r.events) {
    const {type,payload:p,componentId:g,layer:stage,cell:at}=e;
    assert(e.dependsOn.every(i=>i>0&&i<e.eventId));
    if(type==='WING_LAUNCHED') used.push(p.unit[1]);
    if(type==='SUPPORT_SKIPPED') off.push(id(p.unit));
    if(type==='ENGAGEMENT_STARTED') {
      if(!groups.has(g)) groups.set(g,{ids:new Set(),log:[]});
      const group=groups.get(g);
      const event={stage,at,phase:e.engagementId[1]==='PRIMARY'?'target':'contact',team:[],dead:[],entry:null};
      byCell.set(at,event);group.log.push(event);
      for(const [unit] of p.participants) group.ids.add(id(unit));
    }
    if(type==='UNIT_PARTICIPATED') {
      const i=id(p.unit),role=roles[p.role],battle=byCell.get(at);
      assert(!lost.has(i));battle.team.push([i,role]);
      if(role!=='home'&&battle.phase==='target') active.push(i);
    }
    if(type==='UNIT_DESTROYED') {
      const i=id(p.unit);assert(!lost.has(i));lost.add(i);dead.push(i);byCell.get(at).dead.push(i);
    }
    if(type==='ENTRY_GRANTED') byCell.get(at).entry=id(p.unit);
    if(type==='ENTRY_RESOLVED'&&p.contactId&&p.realized) byCell.get(at).entry=id(p.unit);
    if(type==='UNIT_PLACED') {
      assert(!sites.has(at)&&!lost.has(id(p.unit)));sites.add(at);
      if(p.basis==='TEMPORARY') wings.push(at);
      else {
        placed.push([id(p.unit),at]);
        if(p.basis==='ENTRY') moves.push(id(p.unit));
      }
    }
  }
  const board=r.board.map(b=>{
    const h=r.hulls.find(u=>u.id===b.id);assert(h.alive);
    return [b.id,h.side,h.type,b.cell];
  });
  assert.deepEqual(placed.sort(),board.map(([i,,,c])=>[i,c]).sort());
  assert.deepEqual(dead.sort(),r.losses.map(p=>id(p.unit)).sort());
  assert.deepEqual(used.sort(),sides.filter(s=>r.wings[s].spent).sort());
  assert.equal(placed.length+Object.values(r.lossesBySide).flat().length,rows.filter(t=>t[3]).length);
  assert.equal(r.contributions.length,r.events.filter(e=>e.type==='CONTRIBUTION_APPLIED').length);
  assert.equal(r.contacts.length,r.events.filter(e=>e.type==='CONTACT_STARTED').length);
  const score=r.outcome.reason==='elimination'?{}:{...r.dominium};
  const end=r.outcome.next==='END';
  if(end) Object.assign(score,{winner:r.outcome.winner,reason:r.outcome.reason});
  return {groups:[...groups.values()].map(g=>({ids:[...g.ids],log:g.log})),off,active,dead,moves,wings,
    final:{board,used,score,control:r.control,stage:end?'END':score.active?'DOMINIUM':'COMMAND',
      registered:r.repetition.registered,occurrence:r.repetition.occurrence??undefined,
      next:end?[]:sides.map(s=>[s,3,board.filter(t=>t[1]===s).map(t=>t[0]),r.wings[s].availableNext])}};
}
function check(rows,prior,variants=false,timing=null) {
  const p=solve(rows,'C',{prior});
  const t=fixture(rows,prior);
  const start=performance.now(),r=run(t);
  if(timing) timing.push(performance.now()-start);
  assert.deepEqual(normalized(trace(rows,r)),normalized(p));
  assert.deepEqual(r.history,p.final.history);
  assert.deepEqual(Object.values(r.lossesBySide).flat().sort(),p.final.dead);
  if(variants) for(const mode of ['mirror','rename','reverse']) {
    const m=transform(rows,prior,mode),v=fixture(m.next,m.prior);
    const q=run(v);
    assert.deepEqual(normalized(trace(m.next,q)),normalized(p,m));
    if(mode==='reverse') assert.deepEqual(q,r);
  }
  return r;
}
module.exports={OD,fixture,run,check};
