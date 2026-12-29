'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {L,OD,II,P,decide,profiles}=require('./arena.cjs');
const {measure}=require('./claritas/engine.cjs');
const {effect}=require('./claritas/avia.cjs');
const {parse}=require('../tactics.cjs');
const {tasks,decode,assess}=require('./closed.cjs');
const {read,n}=require('./io.cjs');
const {sides,bySide,point}=OD.command;
const sim=(b,red=[],blue=[])=>L.simulate(b,{red,blue});
const pick=(b,s='red',profile='commander')=>decide(L.observe(b,s),'D',42,profile,undefined,true);
test('40 new witnesses satisfy both criteria under canonical resolution',()=>{
  assert.equal(tasks.length,40);
  for(const t of tasks){
    const x=decode(t),r=assess(x,x.witness);
    assert.ok(r.victoria&&r.ars);
  }
});
test('all 130 starts are distinct legal deployments',()=>{
  const starts=read('starts');
  assert.equal(new Set(starts.map(x=>JSON.stringify(x.b.board))).size,130);
  for(const {b} of starts){
    const g=new OD.Deployment();
    for(const s of sides){
      for(const h of L.live(b).filter(x=>x.side===s))assert.ok(g.place(h.type,h));
      assert.ok(g.ready);g.confirm();if(s==='red')g.accept();
    }
  }
});
test('private deployment, draft, hidden launch and concurrent mutation cannot affect search',()=>{
  const results=[];
  for(const seed of [11,21]){
    const hidden=L.deploy(L.briefing('red'),seed);
    assert.notDeepEqual(hidden,L.deploy(L.briefing('red'),10));
    const blue=L.deploy(L.briefing('blue'),3);
    const session=new OD.Game();
    for(const s of sides){
      const fleet=s==='red'?L.deploy(L.briefing('red'),4):blue;
      for(const h of seed===11?fleet:fleet.slice().reverse())assert.ok(session.place(h.type,h));
      session.confirm();
      if(s==='red')session.accept();
    }
    const carrier=session.confirmed.find(h=>h.side==='red'&&h.type==='carrier');
    assert.ok(session.orderWing(carrier,point(seed===11?'A2':'H7')));
    const b=L.reveal(bySide(s=>session.confirmed.filter(h=>h.side===s)));
    const secret={hidden,orders:[seed],draft:seed===11?'E6':'J4'};
    const v=L.observe({...b,session,secret,get orders(){throw Error('leak');}},'blue');
    const before=structuredClone(v);
    const g=P.search(v,{variant:'D',seed:42,width:profiles.commander,trace:true});
    g.next();g.next();
    session.cancelWing();
    assert.ok(session.orderWing(carrier,point(seed===11?'B7':'J5')));
    session.confirm();session.accept();
    secret.orders.push({kind:'AIR_WING',to:secret.draft});secret.hidden.reverse();
    b.board.reverse();b.history.push(['hidden',2]);
    let x=g.next();while(!x.done)x=g.next();
    assert.deepEqual(v,before);assert.ok(Object.isFrozen(v.hulls[0]));
    results.push([x.value.plan,x.value.replies,x.value.rows]);
  }
  assert.deepEqual(...results);
});
test('reflection and fleet swap preserve rows, replies, score and decision',()=>{
  const flip=h=>({...h,x:9-h.x,side:L.other(h.side)});
  const rename=id=>id&&id.replace(/^(red|blue)/,L.other);
  const transform=p=>p.map(a=>({...a,shipId:rename(a.shipId),...(L.wing(a)?{}:{targetId:rename(a.targetId)}),to:OD.board.label(flip(point(a.to)))}));
  for(const b of [...Object.values(L.samples()),L.position('kJ1 cD4','rE5 fG9','r'),L.position('cD6','cG5')]){
    const m=L.reveal(bySide(s=>L.live(b).filter(h=>h.side!==s).map(flip)),bySide(s=>b.spent[L.other(s)]));
    for(const profile of Object.keys(profiles)){
      const a=pick(b,'red',profile).detail,z=pick(m,'blue',profile).detail;
      assert.deepEqual(transform(a.plan),z.plan);
      assert.deepEqual(a.replies.map(transform),z.replies);
      assert.equal(a.rows.length,z.rows.length);
      a.rows.forEach((r,i)=>{
        assert.deepEqual(transform(r.plan),z.rows[i].plan);
        r.scores.forEach((x,j)=>assert.ok(Math.abs(x-z.rows[i].scores[j])<1e-9));
      });
    }
  }
});
test('meter counts all calls including speculative work and refuses cap + 1',()=>{
  const b=L.samples().start;
  assert.throws(()=>measure(1,()=>{sim(b);sim(b);}),/budget/);
  for(const [k,[a,z,m]] of Object.entries(profiles)){
    assert.equal(a*z,m);
    for(const id of ['I','III','D','A','DA'])assert.ok(decide(L.observe(b,'red'),id,1,k).calls<=m);
  }
});
test('cutoffs never promote a partial row or a partial ordered product',()=>{
  const b=L.samples().start;
  for(const limit of [0,1,6,7,24,62]){
    const g=P.search(L.observe(b,'red'),{variant:'D',seed:8,width:profiles.commander,trace:true});
    g.next();for(let i=0;i<limit;i++)g.next();
    const d=g.next(true).value;
    assert.ok(!d.complete&&!d.exhaustive);assert.equal(d.completed,Math.floor(limit/7));
    assert.equal(d.reason,limit<7?'empty':'partial');sim(b,d.plan);
  }
});
test('canonical dependency graph, initiative count and corvette geometry',()=>{
  const b=L.position('rA1 rA3 cB4 kB1','bI9','r');
  for(const orders of ['A1>A3 A3>A1','A1>A3 A3>D3','A1>A2 A3>D3 B4>C4 *>A3']){
    const p=parse(b,'red',orders);assert.ok(!L.compatible(p));assert.throws(()=>sim(b,p));
  }
  assert.throws(()=>sim(b,[{kind:'MOVE',shipId:'red:corvette0',to:'B5',targetId:null}]));
});
test('air A/B retains the other sortie, source state and order',()=>{
  const b=L.position('kA1 cC3','kH9 bD4','rb');
  const plans={red:parse(b,'red','*>D4 C3>D4'),blue:parse(b,'blue','*>D4')};
  const copy=structuredClone({b,plans});
  const x=effect(b,plans,'red');
  assert.deepEqual({b,plans},copy);
  assert.equal(x.B.losses.red,sim(b,plans.red.slice(1),plans.blue).lossesBySide.red.length);
  assert.equal(x.net,x.killed+x.saved);assert.equal(x.positive,x.net>0);
  const v=L.advance(L.simulate(b,plans));
  assert.throws(()=>sim(v,[plans.red[0]]),/AIR_RESOURCE/);
});
test('historical signed air totals including negative exchanges',()=>{
  const a=require('./claritas/engine.cjs').read('archive').filter(x=>x.key==='first');
  for(const [id,k,s,npos] of [['robust',40,14,37],['III',15,13,21]]){
    const rows=a.filter(x=>x.id===id);
    assert.ok(rows.some(x=>x.net<0));
    assert.equal(rows.reduce((z,x)=>z+x.killed,0),k);
    assert.equal(rows.reduce((z,x)=>z+x.saved,0),s);assert.equal(n(rows,x=>x.positive),npos);
  }
});
test('ordered permutations retained, exhaustive means full product',()=>{
  const b=L.position('cB2 cD2','bC3'),list=II.enumerate(L.actions(b,'red'),1000);
  for(const p of ['B2>C3 D2>C3','D2>C3 B2>C3'])assert.ok(list.some(q=>L.key(q)===L.key(parse(b,'red',p))));
  const q=L.position('cD6','cG5'),d=pick(q);
  assert.equal(d.calls,9);assert.ok(d.exact);
  assert.ok(!pick(b).exact);
});
test('terminal priorities, rational draw and victory over waiting',()=>{
  for(const [i,w] of [[34,'draw'],[35,'draw'],[32,'red']]){
    const x=decode(tasks[i]),r=sim(x.b,pick(x.b).plan,x.reply);
    assert.equal(r.outcome.winner,w);
  }
  const b=L.position('bE5','cE9');
  assert.equal(sim(b).outcome.reason,'DOMINIUM');
  const elim=sim(b,parse(b,'red','E5>E9'));
  assert.equal(elim.outcome.reason,'elimination');
  assert.equal(P.value(elim,'red',true),P.value(sim(b),'red',true));
});
test('no general numerical cliff at equal fleet sizes outside sector transition',()=>{
  const red='cA1 cA2 cA3 cA4 cA5 cA6 cA7',blue='cJ1 cJ2 cJ3 cJ4 cJ5 cJ6 cJ7';
  const base=sim(L.position(red,blue)),gain=sim(L.position(red,blue.slice(0,-4)));
  assert.ok(Math.abs(P.value(base,'red',true))<1e-8);
  assert.ok(P.value(gain,'red',true)>1&&P.value(gain,'red',true)<2);
  assert.equal(P.value(gain,'red',true),-P.value(gain,'blue',true));
});
test('reserve cost below a corvette and no phantom wing after expenditure',()=>{
  const a=sim(L.position('kA1','cJ8','r')),z=sim(L.position('kA1','cJ8'));
  assert.ok(Math.abs(P.value(a,'red',true)-P.value(z,'red',true)-.85)<1e-8);
  assert.ok(!L.actions(L.advance(z),'red').some(L.wing));
});
test('no return of conditional distance penalty before the third repeat',()=>{
  const a=read('repeat');
  assert.equal(n(a,x=>x.series==='B-admiral'&&x.methods.D.winner==='draw'),3);
  assert.ok(a.every(x=>x.methods.D.winner===x.methods.I.winner));
});
