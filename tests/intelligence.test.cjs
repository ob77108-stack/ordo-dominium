const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs');
const {Lab}=require('../experiments/intelligence/load.cjs');
const OD=require('./intelligence-load.cjs')(),I=OD.intelligence;
test('Offline factory is byte-exact P18 and ROBUST I',()=>{
  assert.equal(fs.readFileSync(require.resolve('../js/primus.generated.js'),'utf8'),
    require('../tools/build-intelligence.cjs'));
});
test('Public reveal ignores placement order, private IDs, camera and editor',()=>{
  const a=I.deployment('red',21),b=I.deployment('blue',22);
  const expected=I.reveal(a,b),other=I.reveal(a.reverse().map((h,i)=>({...h,id:i})),b.reverse());
  assert.deepEqual(expected,other);
  const req=view=>I.request(view,'blue',1,1,'Commander',7);
  const job=req({...other,editor:[1],camera:2,confirmed:[3],selected:5});
  assert.deepEqual(job,req(expected));
  assert.deepEqual(Object.keys(job.view),['phase','side','round','hulls','board','spent','dominium','history']);
  assert.ok(Object.isFrozen(job.view.board[0]));
  assert.notEqual(job.view.board,other.board);
});
for(const [level,width] of Object.entries(I.profiles)) test('ROBUST I full trace '+level,()=>{
  const core=OD.primusCore();
  for(const b of Object.values(Lab.samples())) for(const side of OD.sides) {
    const {view,options}=I.request(b,side,1,1,level,408);
    const ref=Lab.observe(b,side);
    assert.deepEqual(view,ref);
    const expected=Lab.decide(ref,{width,seed:408,trace:true});
    const actual=core.decide(view,{...options,trace:true});
    for(const k of ['plan','rows','replies','complete','simulations']) assert.deepEqual(actual[k],expected[k]);
    assert.equal(actual.simulations,actual.rows.length*actual.replies.length);
    assert.ok(actual.simulations<=width[0]*width[1]);
    I.validate(view,actual.plan);
  }
});
test('Cooperative fallback completes the same matrix and supports cancellation',async()=>{
  const job=I.request(Lab.opening(12),'blue',1,1,'Admiral',4),stats={};
  const ctrl=new AbortController();
  assert.deepEqual(await OD.computePlan(job,ctrl.signal,stats),Lab.decide(job.view,job.options).plan);
  assert.equal(stats.simulations,140);
  assert.equal(stats.mode,'cooperative');
  const pending=OD.computePlan(job,ctrl.signal);
  ctrl.abort();
  await assert.rejects(pending,{name:'AbortError'});
});

for(const fault of ['error','deserialize','serialize','malformed','stale','silent']) {
  test('Worker '+fault+' → full verified recovery',async t=>{
    const job=I.request(Lab.opening(4),'red',1,5,'Cadet',16),stats={};
    const original=global.Worker;
    let stopped=0;
    t.after(()=>global.Worker=original);
    if(fault==='silent') {
      const timer=global.setTimeout;
      t.mock.method(global,'setTimeout',(fn,ms)=>timer(fn,ms===60000?1:ms));
    }
    global.Worker=class {
      constructor(){queueMicrotask(()=>this.onmessage({data:{ready:true}}));}
      terminate(){stopped++;}
      postMessage({id}){
        if(fault==='silent') return;
        if(fault==='error') return this.onerror({preventDefault(){}});
        if(fault==='deserialize') return this.onmessageerror();
        if(fault==='serialize') throw Error('DataCloneError');
        if(fault==='stale') id={...id,round:id.round-1};
        this.onmessage({data:{id,result:{complete:true,completed:5,simulations:15,
          plan:fault==='malformed'?[{kind:'MOVE',to:'Z4'}]:[]}}});
      }
    };
    const plan=await OD.computePlan(job,new AbortController().signal,stats);
    assert.deepEqual(plan,Lab.decide(job.view,job.options).plan);
    assert.equal(stats.mode,'cooperative');
    assert.equal(stats.simulations,15);
    assert.equal(stopped,1);
    assert.ok(stats.fault);
  });
}
test('An actual fallback failure rejects instead of registering a pass',async()=>{
  const job=I.request(Lab.opening(4),'red',1,5,'Cadet',16);
  await assert.rejects(OD.computePlan({...job,view:null},new AbortController().signal));
});
test('Every real search call is charged, including the small 3 × 3 ending',()=>{
  const bundle=require('../tools/build-intelligence.cjs');
  // Instrument only the test copy, outside the search and scoring functions.
  const counted=Function('OD',bundle.replace('return Lab;',`
    const resolve=OD.battle.resolveWego;
    Lab.calls=0;
    OD.battle={resolveWego(t){Lab.calls++;return resolve(t);}};
    return Lab;` )+';return OD.primusCore();')({});
  for(const [level,budget] of [['Cadet',15],['Commander',63],['Admiral',140]]) {
    for(const [b,n] of [[Lab.opening(6),budget],[Lab.position('cD6','cG5'),9]]) {
      const job=I.request(b,'red',4,1,level,42);
      const before=counted.calls;
      const r=counted.decide(job.view,job.options);
      assert.equal(counted.calls-before,n);
      assert.equal(r.simulations,n);
    }
  }
});
