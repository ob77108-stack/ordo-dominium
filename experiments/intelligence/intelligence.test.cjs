'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {OD,Lab:L}=require('./load.cjs');
const {parse,setup,tasks}=require('./tactics.cjs');
const {bySide,sides,point,prepare}=OD.command;
const red=b=>L.observe(b,'red');
const play=(b,p=[],q=[])=>L.simulate(b,{red:p,blue:q});
const algorithms=['random','greedy','robust'];
const plan=(v,algorithm)=>L.decide(v,{algorithm,width:[10,6],seed:123}).plan;

test('blind deployment, 16 legal hulls per fleet, diversity and replay',()=>{
  const forms=new Set();
  for(let seed=1;seed<=50;seed++) {
    const view=L.briefing('blue');
    const a=L.deploy(view,seed);
    const game=new OD.Deployment();
    for(const h of L.deploy(L.briefing('red'),seed+3)) assert.ok(game.place(h.type,h));
    game.confirm();game.accept();
    const b=L.deploy(L.briefing(game.side),seed);
    assert.deepEqual(a,b);
    for(const h of b) assert.ok(game.place(h.type,h));
    assert.ok(game.ready);game.confirm();
    assert.equal(game.confirmed.length,32);
    forms.add(JSON.stringify(a));
    assert.deepEqual(L.deploy(L.briefing('red'),seed).map(h=>({...h,x:9-h.x,side:'blue'})),a);
  }
  assert.ok(forms.size>=40);
});

test('different actual drafts, confirmed hidden queues and editing history yield identical views',()=>{
  function session(reverse,locked) {
    const g=new OD.Game();
    for(const s of sides) {
      const fleet=L.deploy(L.briefing(s),22);
      if(reverse) fleet.reverse();
      for(const h of fleet) assert.ok(g.place(h.type,h));
      g.confirm();if(s==='red') g.accept();
    }
    const carrier=g.confirmed.find(h=>h.side==='red'&&h.type==='carrier');
    if(reverse) {assert.ok(g.orderWing(carrier,point('C3')));g.cancelWing();}
    assert.ok(g.orderWing(carrier,point(reverse?'D4':'A1')));
    if(locked) {g.confirm();g.accept();}
    const publicBoundary=L.reveal(bySide(s=>g.confirmed.filter(h=>h.side===s)));
    return L.observe({...publicBoundary,game:g,orders:g.plans,get ui(){throw Error('leak');}},'blue');
  }
  const base=session(false,false);
  for(const locked of [false,true]) for(const reverse of [false,true]) {
    const v=session(reverse,locked);
    assert.deepEqual(v,base);
    for(const a of algorithms) assert.deepEqual(plan(base,a),plan(v,a));
  }
});

test('hidden changes during calculation cannot enter the copied observation',()=>{
  const b={...L.opening(4),orders:{red:[],blue:[]}};
  const v=red(b),it=L.search(v,{seed:7});
  it.next();it.next();
  b.orders.blue.push('hidden');b.board[0].cell='J10';b.spent.blue=true;
  assert.throws(()=>{v.board[0].cell='A1';},TypeError);
  let d=it.next();while(!d.done) d=it.next();
  assert.deepEqual(d.value.plan,L.decide(red(L.opening(4)),{seed:7}).plan);
});

test('hypothetical WEGO leaves state, expenditure, counters, history and plans intact',()=>{
  const b=L.advance(play(L.opening(19)));
  const v=red(b),p=L.actions(v,'red').filter(L.wing).slice(0,1);
  const original=structuredClone({b,v,p});
  const r=play(v,p);
  assert.ok(r.wings.red.spent);
  assert.equal(L.actions(L.advance(r),'red').filter(L.wing).length,0);
  assert.throws(()=>play(L.advance(r),p),/AIR_RESOURCE/);
  L.decide(v);
  assert.deepEqual({b,v,p},original);
  assert.deepEqual(play(v,p),r);
});

test('same as real editor and complete result, including support and launch',()=>{
  const g=new OD.Game(),fleets=bySide(s=>L.deploy(L.briefing(s),42));
  for(const s of sides) {
    for(const h of fleets[s]) g.place(h.type,h);
    g.confirm();if(s==='red') g.accept();
  }
  const b=L.reveal(fleets),ships=L.live(b);
  const ids=new Map(ships.map(h=>[h.id,OD.board.shipAt(g.confirmed,h).id]));
  const plans=bySide(s=>{
    const a=L.actions(b,s);
    return [a.find(x=>x.kind==='SUPPORT'),a.find(L.wing)];
  });
  const result=play(b,plans.red,plans.blue);
  for(const s of sides) {
    for(const a of plans[s]) {
      const h=g.confirmed.find(h=>h.id===ids.get(a.shipId));
      assert.ok(L.wing(a)?g.orderWing(h,point(a.to)):g.order(h,point(a.to),true));
    }
    g.confirm();if(s==='red') g.accept();
  }
  const actual=g.resolveBattle();
  assert.deepEqual(result.board.map(h=>({...h,id:ids.get(h.id)})),actual.board);
  assert.deepEqual(result.outcome,actual.outcome);
  assert.deepEqual(result.liveCounts,actual.liveCounts);
  assert.deepEqual(result.dominium,actual.dominium);
  assert.deepEqual(sides.map(s=>result.wings[s].spent),sides.map(s=>actual.wings[s].spent));
});

test('reject moving support targets, cycles, duplicate sources, double wing and L2 overflow',()=>{
  const b=L.position('rA1 rA3 cB4 kB1','bI9','r');
  for(const invalid of ['A1>A3 A3>A1','A1>A3 A3>D3','A1>A3 A1>A2','*>D3 *>D4','A1>A2 A3>D3 B4>C4 *>A3']) {
    const p=parse(b,'red',invalid);
    assert.equal(L.compatible(p),false);
    assert.throws(()=>play(b,p));
  }
  assert.ok(play(b,parse(b,'red','B1>C1 *>C1 A1>A3')));
});

test('same-class entry follows the declared order',()=>{
  const b=L.position('cB2 cD2','cC3'),p=parse(b,'red','B2>C3 D2>C3');
  const q=parse(b,'blue','C3>B3');
  for(const order of [p,p.slice().reverse()]) {
    assert.equal(play(b,order,q).board.find(x=>x.cell==='C3').id,order[0].shipId);
  }
});

test('every tactical witness is legal and satisfies its criterion',()=>{
  assert.ok(tasks.length>=30);
  tasks.forEach(setup);
});

test('all generated samples validate in P18, hold, deny and Threefold',()=>{
  for(const b of Object.values(L.samples())) for(const s of sides) {
    const v=L.observe(b,s);
    const d=L.decide(v,{trace:true});
    for(const p of [...d.rows.map(r=>r.plan),...d.replies]) assert.ok(L.compatible(p));
    assert.equal(d.simulations,d.rows.length*d.replies.length);
    assert.ok(d.rows.every(r=>r.results.length===d.replies.length));
    for(const a of algorithms) prepare(L.snapshot(v,{[s]:plan(v,a),[L.other(s)]:[]}));
  }
  const hold=L.position('cE5','cJ8');
  assert.equal(play(hold).outcome.reason,'DOMINIUM');
  const draw=L.position('cA2','bH8 rI7','2');
  assert.equal(play(draw).outcome.reason,'threefold');
  assert.equal(play(draw,L.decide(red(draw)).plan).outcome.winner,'draw');
  const b=L.position('rA5','cE5');
  assert.notEqual(play(b,L.decide(red(b)).plan).outcome.winner,'blue');
});

test('wins across replies dominate averages and ties resolve consistently',()=>{
  for(const method of ['mean','maximin','regret','hybrid']) {
    assert.ok(L.select([{scores:[1000,30]},{scores:[1000,1000]}],method).allWin);
  }
});

test('side swap and horizontal reflection across five stages',()=>{
  const reflect=p=>({...p,side:L.other(p.side),x:9-p.x});
  for(const b of Object.values(L.samples())) {
    const mirror=L.reveal(bySide(s=>L.live(b).filter(h=>h.side!==s).map(reflect)),bySide(s=>b.spent[L.other(s)]));
    for(const s of sides) for(const algo of algorithms) {
      const original=plan(L.observe(b,s),algo);
      const swap=id=>id&&id.replace(/^(red|blue)/,L.other);
      const expected=original.map(a=>({...a,shipId:swap(a.shipId),
        ...(L.wing(a)?{}:{targetId:swap(a.targetId)}),to:OD.board.label(reflect(point(a.to)))}));
      assert.deepEqual(plan(L.observe(mirror,L.other(s)),algo),expected);
    }
  }
});

test('budget and abort return a legal completed row or empty plan',async()=>{
  const v=red(L.opening(1));
  assert.deepEqual(L.decide(v,{budgetMs:0}).plan,[]);
  const it=L.search(v,{width:[8,3]});
  it.next();for(let i=0;i<6;i++) it.next();
  const partial=it.next(true).value;
  assert.equal(partial.completed,2);
  assert.equal(partial.complete,false);play(v,partial.plan);
  const cancelled=await L.cooperate(v,{signal:AbortSignal.abort()});
  assert.equal(cancelled.complete,false);play(v,cancelled.plan);
  assert.deepEqual((await L.cooperate(v)).plan,L.decide(v).plan);
});

test('spent status comes from completed WEGO, then two hulls can strike the carrier',()=>{
  const b=L.position('rB2 rH4','kH2','b');
  const r=play(b,[],parse(b,'blue','*>A1'));
  const next=L.advance(r),v=red(next);
  assert.ok(v.spent.blue);
  assert.ok(!L.actions(v,'blue').some(L.wing));
  const attack=parse(v,'red','B2>H2 H4>H2');
  assert.equal(play(v,attack).outcome.winner,'red');
  assert.ok(!L.decide(v,{trace:true}).replies.some(q=>q.some(L.wing)));
});

test('three full rounds without orders use real P8 registration',()=>{
  let b=L.opening(8);
  for(let i=1;i<=3;i++) {
    const r=play(red(b));
    assert.equal(r.repetition.occurrence,i);
    if(i===3) assert.equal(r.outcome.reason,'threefold');
    else b=L.advance(r);
  }
});

test('preview simulation leaves real draft and reserved sortie unchanged',()=>{
  const g=new OD.Game();
  for(const s of sides) {
    for(const h of L.deploy(L.briefing(s),7)) g.place(h.type,h);
    g.confirm();if(s==='red') g.accept();
  }
  const b=L.reveal(bySide(s=>g.confirmed.filter(h=>h.side===s)));
  const carrier=g.confirmed.find(h=>h.type==='carrier'&&h.side==='red');
  assert.ok(g.orderWing(carrier,point('J10')));
  const state=()=>[g.state,g.round,g.confirmed,g.activeWing,g.plans.wing,[...g.plans.orders],g.visual,g.dominium,g.result];
  const before=structuredClone(state());
  const it=L.search(L.observe({...b,session:g},'blue'));
  it.next();it.next();
  assert.deepEqual(state(),before);
  g.cancelWing();g.orderWing(carrier,point('C7'));g.confirm();
  const after=structuredClone(state());
  let x=it.next();while(!x.done) x=it.next();
  assert.deepEqual(x.value.plan,L.decide(L.observe(b,'blue')).plan);
  assert.deepEqual(state(),after);
});

test('witness for the three possible plan lengths and hold in generated lists',()=>{
  const lengths=new Set();
  for(const b of Object.values(L.samples())) {
    const p=L.candidates(b,'red',L.actions(b,'red'),L.actions(b,'blue'),48,4);
    for(const row of p) {
      lengths.add(row.length);
      prepare(L.snapshot(b,{red:row,blue:[]}));
    }
  }
  assert.deepEqual([...lengths].sort(),[0,1,2,3]);
});
