'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {OD,Lab:L,II}=require('./load.cjs');
const {groups,setup}=require('./cases.cjs');
const {point,bySide,prepare,sides}=OD.command;
const red=b=>L.observe(b,'red');
const play=(b,p=[],q=[])=>L.simulate(b,{red:p,blue:q});
const match=(v,profile)=>II.decide(v,{seed:96,profile,trace:true,model:profile==='cadet'?'material':'full'});
test('40 new legal witnesses and original 35',()=>{
  assert.equal(Object.values(groups).flat().length,75);
  for(const t of Object.values(groups).flat()) setup(t);
});
test('hidden deployments, public IDs, draft edits and confirmed orders',()=>{
  const answers=[];
  for(const flip of [false,true]) {
    const g=new OD.Game();
    const hidden=L.deploy(L.briefing('red'),flip?99:3);
    const blue=L.deploy(L.briefing('blue'),3);
    assert.deepEqual(blue,L.deploy(L.briefing('blue'),3));
    assert.notDeepEqual(hidden,L.deploy(L.briefing('red'),4));
    for(const s of sides) {
      const fleet=L.deploy(L.briefing(s),7);
      if(flip) fleet.reverse();
      fleet.forEach(h=>assert.ok(g.place(h.type,h)));g.confirm();if(s==='red') g.accept();
    }
    const carrier=g.confirmed.find(h=>h.side==='red'&&h.type==='carrier');
    if(flip){g.orderWing(carrier,point('J2'));g.cancelWing();}
    assert.ok(g.orderWing(carrier,point(flip?'J4':'B1')));
    const b=L.reveal(bySide(s=>g.confirmed.filter(h=>h.side===s)));
    for(let i=0;i<2;i++) {
      const v=L.observe({...b,game:g,get secret(){throw Error('hidden');}},'blue');
      const before=structuredClone(v);
      assert.notEqual(v.hulls[0],b.hulls[0]);
      const it=II.search(v,{seed:31});
      it.next();it.next();
      if(!i){g.confirm();g.accept();}
      else g.confirm();
      let step=it.next();while(!step.done) step=it.next();
      answers.push(step.value.plan);
      assert.deepEqual(v,before);
    }
  }
  answers.forEach(x=>assert.deepEqual(x,answers[0]));
});
test('ordered branches preserve wings, independent hulls and support chains',()=>{
  const b=L.position('cB2 cC3 cD4','cJ8'),v=L.actions(b,'red');
  const plans=II.enumerate(v,10000);
  assert.ok(plans.some(p=>p.length===2&&p.every(a=>a.kind==='SUPPORT')&&p[0].targetId===p[1].shipId));
  for(const p of plans) prepare(L.snapshot(b,{red:p,blue:[]}));
  const k=L.position('kA1','cJ8','r'),all=II.enumerate(L.actions(k,'red'),2000);
  assert.equal(all.length,1+3+100+2*3*100);
  assert.equal(II.enumerate(L.actions(k,'red'),703),null);
  for(const p of all) prepare(L.snapshot(k,{red:p,blue:[]}));
  assert.deepEqual(II.enumerate([],1),[[]]);
});
test('strict cap, exact matrix, mandatory win and exhaustive replies',()=>{
  const b=L.position('rA2','cI2');
  const a=L.actions(b,'red'),e=L.actions(b,'blue');
  const n=(1+a.length)*(1+e.length);
  assert.equal(II.exact(a,e,n-1),null);
  const d=II.decide(red(b),{width:[3,3,n],trace:true});
  assert.equal(d.exhaustive,true);assert.equal(d.simulations,n);
  const rows=[{scores:[1000,999]},{scores:[1000,1000]}];
  for(const m of ['mean','adaptive','hybrid','maximin','regret','tail','mixed']) assert.ok(II.choose(rows,0,m).allWin);
});
test('all profiles valid and invariant under side swap and horizontal reflection',()=>{
  const reflect=p=>({...p,side:L.other(p.side),x:9-p.x});
  for(const b of Object.values(L.samples())) {
    const mirror=L.reveal(bySide(s=>L.live(b).filter(h=>h.side!==s).map(reflect)),bySide(s=>b.spent[L.other(s)]));
    for(const side of sides) for(const algo of ['cadet','commander','admiral']) {
      const d=match(L.observe(b,side),algo),m=match(L.observe(mirror,L.other(side)),algo);
      const swap=id=>id&&id.replace(/^(red|blue)/,L.other);
      const flip=p=>p.map(a=>({...a,shipId:swap(a.shipId),
        ...(L.wing(a)?{}:{targetId:swap(a.targetId)}),to:OD.board.label(reflect(point(a.to)))}));
      assert.deepEqual(flip(d.plan),m.plan);assert.deepEqual(d.replies.map(flip),m.replies);
      assert.deepEqual(d.rows.map(x=>flip(x.plan)),m.rows.map(x=>x.plan));
      d.rows.forEach((r,i)=>r.scores.forEach((v,j)=>assert.ok(Math.abs(v-m.rows[i].scores[j])<1e-10)));
      assert.ok(d.simulations<=II.configs[algo][2]);
      prepare(L.snapshot(b,{[side]:d.plan,[L.other(side)]:[]}));
    }
  }
});
test('equal inputs and budgets give identical rows with no mutations',()=>{
  const b=L.advance(play(L.opening(8))),v=red(b),before=structuredClone(b);
  const a=match(v,'commander'),d=match(v,'commander');
  assert.deepEqual(a.rows,d.rows);assert.deepEqual(a.plan,d.plan);
  assert.deepEqual(b,before);assert.ok(Object.isFrozen(a.plan));
});
test('cut calculation never counts unfinished row or column',async()=>{
  const v=red(L.opening(5));
  for(const k of [0,1,7,23,54,58]) {
    const it=II.search(v,{trace:true});let x=it.next();
    for(let j=0;j<k&&!x.done;j++) x=it.next();
    if(!x.done) x=it.next(true);
    assert.ok(x.done);const d=x.value;
    assert.ok(d.rows.every(r=>r.scores.length===d.replies.length));
    if(!d.completed) assert.deepEqual(d.plan,[]);
    play(v,d.plan);
  }
  const ctrl=new AbortController();ctrl.abort();
  assert.equal((await II.cooperate(v,{signal:ctrl.signal})).complete,false);
});
test('draw is terminal when targeted depth is enabled and no P8 on changed position',()=>{
  const b=L.position('cA2','bH8 rI7','2');
  const r=play(b);
  assert.equal(r.outcome.reason,'threefold');assert.equal(II.evaluate(r,'red'),0);
  assert.equal(play(b,[L.actions(b,'red')[0]]).repetition.occurrence,1);
  const d=II.decide(red(b),{profile:'admiral',exact:false,trace:true});
  assert.equal(d.rows[0].scores[0],0);
  const f=L.position('kA1','cI8','r2');
  assert.equal(play(f,[L.actions(f,'red').find(L.wing)]).repetition.occurrence,1);
});
test('air sortie survives carrier death and elimination precedes DOMINIUM',()=>{
  const x=setup(groups.holdout[10]),r=play(x.b,x.witness,x.reply);
  assert.ok(r.wings.red.launched&&r.lossesBySide.red.some(id=>id.includes('carrier')));
  const b=L.position('bE5','cE9'),a=L.actions(b,'red').find(x=>x.kind==='ATTACK');
  assert.equal(play(b,[a]).outcome.reason,'elimination');
  assert.equal(play(b).outcome.reason,'DOMINIUM');
});
test('priorities survive preservation of all permutations',()=>{
  const x=setup(groups.holdout[20]);
  const all=II.enumerate(L.actions(x.b,'red'),1000);
  const ids=[x.witness,x.witness.slice().reverse()].map(p=>{
    assert.ok(all.some(q=>L.key(q)===L.key(p)));
    return play(x.b,p,x.reply).board.find(h=>h.cell==='D8').id;
  });
  assert.notEqual(ids[0],ids[1]);
});
