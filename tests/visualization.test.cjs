'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {OD,fixture,run}=require('./battle-fixtures.cjs');
const {find}=require('../experiments/resolution-p14/read.cjs');
const polygon=require('../experiments/commitment-p17/polygon.json');
const ordinary=require('../experiments/commitment-p17/ordinary.json');
const cases=require('../experiments/commitment-p17/challenges.json').tests;
Function('OD',['demo','timeline','player'].map(name=>
  fs.readFileSync(path.join(__dirname,'../js',name+'.js'),'utf8')).join('\n'))(OD);
const {compile,frame}=OD.visualTimeline;
const same=(a,b)=>a.join(':')===b.join(':');
const actor=(l,u)=>l.tracks.find(a=>same(a.unit,u));
const positions=f=>f.ships.map(u=>[u.id,OD.board.label(u)]).sort();
function audit(t,r=run(t)) {
  const before=JSON.stringify([t,r]);
  const l=compile(t,r);
  assert(Number.isFinite(l.duration)&&l.duration>=0);
  assert.equal(l.slots.length,r.events.length);
  for(const e of r.events) {
    const s=l.slots[e.eventId-1];
    assert.equal(s.eventId,e.eventId);
    for(const id of e.dependsOn) assert(s.start>=l.slots[id-1].end);
    if(e.type==='CONTACT_STARTED') {
      const earlier=r.events.filter(p=>p.type==='LAYER_CLOSED'&&p.layer===1&&same(p.componentId,e.componentId));
      assert.equal(earlier.length,1);assert(s.start>=l.slots[earlier[0].eventId-1].end);
    }
    if(e.type==='UNIT_DESTROYED') {
      const a=actor(l,e.payload.unit);
      assert.equal(a.death.cell,e.cell);
      assert.equal(a.death.start,s.start);
      assert.equal(a.death.role,e.payload.role);
      if(a.type!=='airwing') {
        const lost=ms=>frame(l,ms).fleet.find(u=>u.id===a.unit[1]).lost;
        assert(!lost(s.start-.001));assert(lost(s.start));
      }
      assert.equal(OD.board.label({x:Math.round(a.last.x),y:Math.round(a.last.y)}),
        e.payload.role==='SUPPORT'?a.origin:e.cell);
    }
  }
  for(const a of l.tracks) {
    let end=0;
    for(const c of a.clips) {
      assert(c.start>=end&&c.end<=l.duration);
      if(c.kind==='turn') assert(Math.abs(c.amount)<=Math.PI);
      if(a.death) assert(c.end<=a.death.start);
      end=c.end;
    }
    if(a.type==='airwing') {
      assert(a.removed<=l.duration);
      assert.equal(a.clips.filter(c=>c.launch).length,1);
      assert.equal(l.effects.filter(f=>f.actor===a&&f.kind==='launch').length,1);
    }
  }
  for(const f of l.effects) {
    const e=r.events[f.eventId-1],s=l.slots[f.eventId-1];
    assert(f.start>=s.start&&f.end<=s.end+.00001);
    if(f.actor.death&&f.kind!=='blast')assert(f.end<=f.actor.death.start);
    if(f.kind==='fire'||f.kind==='support') {
      const cast=r.contributions.filter(c=>same(c.engagementId,e.engagementId));
      assert(cast.some(c=>same(c.unit,f.actor.unit)));
      if(f.kind==='support')assert(cast.some(c=>same(c.unit,f.actor.unit)&&c.role==='SUPPORT'));
      if(f.kind==='fire') {
        assert.notEqual(f.actor.side,f.enemy.side);
        assert(cast.some(c=>same(c.unit,f.enemy.unit)));
        if(f.enemy.death) assert(f.end<=f.enemy.death.start);
      }
    }
  }
  for(const x of r.skippedSupports)
    assert(!l.effects.some(f=>f.kind==='support'&&same(f.actor.unit,x.unit)));
  for(const c of r.contributions) if(c.role==='SUPPORT')
    assert(l.effects.some(f=>f.kind==='support'&&same(f.actor.unit,c.unit)));
  for(const e of r.engagements) if(['VICTORY','MUTUAL'].includes(e.result))
    for(const [unit] of e.participants) assert(l.effects.some(f=>f.kind==='fire'&&same(f.actor.unit,unit)&&
      same(r.events[f.eventId-1].engagementId,e.engagementId)));
  for(const p of r.positions.filter(p=>p.basis==='HOME')) {
    const a=actor(l,['HULL',p.id]);
    assert(a.clips.every(c=>c.kind==='turn'));
  }
  const last=frame(l,l.duration);
  assert.deepEqual(positions(last),r.board.map(b=>[b.id,b.cell]).sort());
  assert(last.ships.every(u=>u.type!=='airwing'&&!u.thrust&&!u.angle));
  assert.equal(last.effects.length,0);
  assert.equal(JSON.stringify([t,r]),before);
  return l;
}
for(const name of ['second','first','carrierDuel','central','twins','wingPivot','volley','screen','crowd',
  'afterLaunch','temporary','relay','62426','chain','support','unsupported','exchange','allies','joint','lone',
  'equal','bystander','nested','tree','freeze','sector','sectorSwap','flipWinner']) {
  test('Visual C · '+name,()=>{
    const v=polygon[name]||ordinary[name]||cases[name];
    const l=audit(fixture(v.rows,v.prior));
    if(name==='temporary') assert(l.tracks.find(a=>a.type==='airwing').fade>0);
    if(name==='screen') {
      const a=actor(l,['HULL','P']);
      assert.equal(a.death.role,'HOME');
      assert(l.effects.find(f=>f.actor===a&&f.kind==='commit').end<a.death.start);
    }
    if(name==='support') assert(l.effects.some(f=>f.kind==='blast'&&f.role==='SUPPORT'));
    if(name==='relay') assert(!l.effects.some(f=>f.kind==='support'&&f.actor.unit[1]==='T'));
  });
}
test('11548 · no homecoming, no inherited entry, both carriers lost',async()=>{
  const v=await find(11548),l=audit(fixture(v.rows,v.prior));
  assert.equal(l.effects.filter(e=>e.kind==='blast'&&e.contact&&e.cell==='E3').length,2);
  assert.equal(frame(l,l.duration).ships.length,0);
});
const enemy=['X','blue','carrier','J10'];
test('Empty plans have no delay',()=>{
  const input=fixture([['A','red','carrier','A1'],enemy]);
  assert.equal(audit(input).duration,0);
  assert(new OD.BattlePlayer(input,run(input)).finished);
});
for(const [type,to] of Object.entries({corvette:'C2',frigate:'D3',cruiser:'E5',battlecruiser:'E2',battleship:'E2',carrier:'C2'}))
  test('Visual inertia · '+type,()=>{
    const t=fixture([['A','red',type,'B2',to,1],enemy]);
    const l=audit(t),a=actor(l,['HULL','A']),move=a.clips.find(c=>c.kind==='move');
    const expected=(OD.classes[type].travel+600)*[1,1.3,1.6,2,2.5,3][Object.keys(OD.classes).indexOf(type)];
    assert.equal(OD.Demo.duration(type),expected);
    const mid=frame(l,(move.start+move.end)/2).ships.find(u=>u.id==='A');
    assert(mid.thrust>0&&mid.thrust<=OD.engineIntensity);
    assert.deepEqual(frame(l,move.start).ships.map(u=>u.x),[1,9]);
  });
function control() {
  const g=new OD.Game();
  for(const x of [0,9]) {
    let i=0;
    for(const [type,n] of Object.entries(g.roster)) for(let j=0;j<n;j++,i++)
      assert(g.place(type,{x:i<8?x:x===0?1:8,y:i%8}));
    g.confirm();if(!x)g.accept();
  }
  const at=(x,y)=>OD.board.shipAt(g.ships,{x,y});
  assert(g.order(at(1,4),at(1,5),true));assert(g.order(at(1,6),at(8,6)));assert(g.orderWing(at(1,7),at(8,6)));
  g.confirm();g.accept();
  assert(g.order(at(8,4),at(1,4)));assert(g.order(at(8,5),at(1,5)));
  g.confirm();return g;
}
test('First battle 14/13 · parallel components, private losses, pause, slow frames and single receipt',()=>{
  const g=control(),token=g.battleInput(),t=OD.command.snapshot(token,'1');
  const r=g.resolveBattle();
  assert.equal(g.state,'WEGO_CALCULATED');assert.deepEqual(r.liveCounts,{red:14,blue:13});
  const l=audit(t,r);
  const a=actor(l,['HULL','blue:13']),b=actor(l,['HULL','red:15']);
  const travel=u=>u.clips.find(c=>c.kind==='move');
  assert(travel(a).end>travel(b).start&&travel(b).end>travel(a).start);
  const p=g.startVisual();
  assert.equal(g.state,'WEGO_PLAYING');assert.equal(g.startVisual(),null);
  assert.equal(g.visual.fleet.filter(u=>!u.lost).length,32);
  assert.equal(g.resolveBattle(token),r);
  p.advance(0);p.advance(40);p.suspend();p.advance(40000);
  assert.equal(p.elapsed,40);
  let now=40000;
  for(let i=0;i<10000&&!p.finished;i++) {
    now+=[17,46,850,33][i%4];
    p.advance(now);
    assert.deepEqual(p.frame,frame(p.timeline,p.elapsed));
  }
  assert(p.finished);assert.equal(p.frame.fleet.filter(u=>u.lost).length,5);
  assert.equal(p.advance(now+1),false);
  g.finishVisual();g.finishVisual();
  assert.equal(g.state,'BATTLE_RESULT');assert.equal(g.visual,null);
  assert.equal(g.resolveBattle(token),r);assert.equal(g.startVisual(),null);assert.equal(r.history.length,1);
});
test('A presentation fault uses the original receipt',()=>{
  const g=control(),r=g.resolveBattle();
  g.startVisual();g.finishVisual(Error('render failed'));
  assert.equal(g.state,'BATTLE_RESULT');assert.equal(g.result,r);assert.equal(g.ships.length,27);
  assert.equal(g.diagnostic.stage,'presentation');
});
