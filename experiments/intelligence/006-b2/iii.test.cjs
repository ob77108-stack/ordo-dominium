'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {OD,Lab:L,III,II}=require('./load.cjs');
const {cases,decode}=require('./closed.cjs');
const {start}=require('./starts.cjs');
const {point,bySide,prepare,sides}=OD.command;
const red=b=>L.observe(b,'red');
const play=(b,p=[],q=[])=>L.simulate(b,{red:p,blue:q});
const match=(v,profile='commander')=>III.decide(v,{seed:96,profile,features:'t',trace:true});
test('all closed witnesses meet the predeclared criterion',()=>{
  assert.equal(cases.length,32);cases.forEach(decode);
});
test('secret deployment and editing cannot change the blue decision',()=>{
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
      const it=III.search(v,{seed:31,features:'t',trace:true});
      it.next();it.next();
      if(!i){g.cancelWing();g.orderWing(carrier,point(flip?'C6':'B1'));g.confirm();g.accept();}
      else g.confirm();
      let step=it.next();while(!step.done) step=it.next();
      answers.push([step.value.plan,step.value.rows,step.value.replies]);
      assert.deepEqual(v,before);
    }
  }
  answers.forEach(x=>assert.deepEqual(x,answers[0]));
});
test('100 independent legal openings with stable public registry',()=>{
  const seen=new Set();
  for(let i=9000;i<9100;i++) {
    const b=start(i);seen.add(JSON.stringify(b.board));
    prepare(L.snapshot(b,bySide(()=>[])));
    const g=new OD.Deployment();
    for(const s of sides) {
      for(const h of L.live(b).filter(h=>h.side===s)) assert.ok(g.place(h.type,h));
      assert.ok(g.ready);g.confirm();if(s==='red')g.accept();
    }
  }
  assert.equal(seen.size,100);
});
test('source, target and pressure symmetry under fleet exchange and reflection',()=>{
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
      assert.ok(d.simulations<=III.profiles[algo][2]);
    }
  }
});
test('A B C and mixed queue actions validate within cap',()=>{
  for(const b of Object.values(L.samples())) for(const variant of ['A','B','C']) {
    const v=red(b),d=III.decide(v,{variant,trace:true,seed:3});
    assert.ok(d.complete&&d.simulations<=63&&Object.isFrozen(d.plan));
    assert.deepEqual(d.rows[0].plan,[]);
    for(const row of d.rows) {
      assert.equal(row.scores.length,d.replies.length);
      prepare(L.snapshot(b,{red:row.plan,blue:[]}));
    }
    for(const blue of d.replies) prepare(L.snapshot(b,{blue,red:[]}));
  }
});
test('two orders of one-class concentration remain distinct',()=>{
  const {b,witness,reply}=decode(cases[22]);
  const reverse=witness.slice().reverse();
  assert.notEqual(play(b,witness,reply).board.find(x=>x.cell==='I4').id,
    play(b,reverse,reply).board.find(x=>x.cell==='I4').id);
  const plans=II.enumerate(L.actions(b,'red'),5000);
  for(const p of [witness,reverse])assert.ok(plans.some(q=>L.key(q)===L.key(p)));
});
test('history and resources isolated between same-board calls',()=>{
  const b=L.position('kA1','cJ8','r2'),c=L.position('kA1','cJ8','r');
  assert.equal(play(b).outcome.reason,'threefold');assert.equal(play(c).outcome.next,'COMMAND');
  const d=match(red(b)),wing=L.actions(c,'red').find(L.wing);
  assert.equal(d.rows[0].scores[0],0);
  const next=L.advance(play(c,[wing]));
  assert.throws(()=>play(next,[wing]),/AIR_RESOURCE/);
  assert.ok(!match(red(next)).rows.some(x=>x.plan.some(L.wing)));
  assert.deepEqual(match(red(b)).rows,d.rows);
});
test('air sortie and sacrificial support retain P18 priorities',()=>{
  const q=decode(cases[12]),r=play(q.b,q.witness,q.reply);
  assert.ok(r.wings.red.launched&&r.lossesBySide.red.some(id=>id.includes('carrier')));
  const t=decode(cases[8]);
  assert.equal(play(t.b,t.witness,t.reply).outcome.reason,'DOMINIUM');
  const b=L.position('bE5','cE9'),a=L.actions(b,'red').find(x=>x.kind==='ATTACK');
  assert.equal(play(b,[a]).outcome.reason,'elimination');
});
test('every winning row dominates and a loss can be avoided by a draw',()=>{
  for(const method of ['mean','maximin','hybrid','context','adaptive','regret','tail','mixed']) {
    assert.ok(III.select([{scores:[1000,499]},{scores:[1000,1000]}],{lead:0},{method}).allWin);
    const rows=[{scores:[-1000,-1000]},{scores:[0,0]}];
    assert.equal(III.select(rows,{lead:0},{method}),rows[1]);
  }
});
test('ordered product completed only within cap',()=>{
  const b=red(L.position('cB2','cD2'));
  const d=match(b);
  assert.ok(d.exhaustive);assert.equal(d.simulations,d.rows.length*d.replies.length);
  assert.ok(!III.decide(b,{width:[2,2,4]}).exhaustive);
});
test('interruption keeps complete rows and columns, and explicit empty fallback',async()=>{
  const v=red(start(9020));
  for(const k of [0,1,7,23,54,58]) {
    const it=III.search(v,{variant:'C',trace:true});let x=it.next();
    for(let j=0;j<k&&!x.done;j++) x=it.next();
    if(!x.done) x=it.next(true);
    const d=x.value;assert.ok(x.done);
    assert.ok(d.rows.every(r=>r.scores.length===d.replies.length));
    if(!d.completed) assert.equal(d.reason,'empty');
    play(v,d.plan);
  }
  assert.equal((await III.cooperate(v,{signal:AbortSignal.abort()})).reason,'empty');
  assert.equal(III.decide(v,{budgetMs:0}).reason,'empty');
});
test('invalid support graphs, duplicate source and fourth initiative rejected',()=>{
  const b=L.position('rA1 rA3 cB4 kB1','bI9','r');
  const {parse}=require('../tactics.cjs');
  for(const text of ['A1>A3 A3>A1','A1>A3 A3>D3','A1>A3 A1>A2','*>D3 *>D4','A1>A2 A3>D3 B4>C4 *>A3']) {
    const orders=parse(b,'red',text);assert.ok(!L.compatible(orders));assert.throws(()=>play(b,orders));
  }
});
