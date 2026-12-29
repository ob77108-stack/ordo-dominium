const test=require('node:test'),assert=require('node:assert/strict');
const OD=require('./intelligence-load.cjs')('intelligence-controller'),I=OD.intelligence;
const {Lab}=require('../experiments/intelligence/load.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function start(human,compute,level='Commander',reverse=false) {
  const computer=new OD.Computer(human,level,801,compute);
  const g=new OD.Game({computer});
  const fleet=I.deployment(human,78);
  for(const h of reverse?fleet.reverse():fleet) assert.ok(g.place(h.type,h));
  assert.equal(g.fleet.length,0);
  assert.equal(g.ships.length,16);
  assert.ok(g.ships.every(h=>h.side===human));
  g.confirm();
  assert.equal(g.commander,human);
  assert.equal(g.ships.length,32);
  return g;
}
test('Both zones, full fleets and varied independent deployments',()=>{
  for(const side of OD.sides) {
    const seen=new Set();
    for(let i=0;i<20;i++) seen.add(JSON.stringify(I.deployment(side,i)));
    assert.ok(seen.size>1);
  }
});
for(const level of Object.keys(I.profiles)) for(const human of OD.sides)
  test(level+' / '+human+' / computer ready first',async()=>{
    let calls=0;
    const g=start(human,job=>{
      calls++;
      assert.deepEqual(job.options.width,I.profiles[level]);
      return Lab.decide(job.view,job.options).plan;
    },level);
    await tick();
    assert.equal(g.battleInput(),null);
    assert.equal(g.initiatives,0);
    const carrier=g.ships.find(h=>h.type==='carrier'&&h.side===human);
    assert.ok(g.orderWing(carrier,{x:6,y:5}));
    g.cancelWing();
    g.confirm();g.confirm();
    assert.equal(calls,1);
    assert.equal(g.state,'WEGO_READY');
    assert.ok(g.resolveBattle(),g.diagnostic?.error);
  });
test('Sealed plans, selection and editing during search cannot alter actual payload or decision',async()=>{
  const results=[];
  for(let i=0;i<3;i++) {
    let release,payload,calls=0;
    const g=start('blue',job=>{
      calls++;
      payload=structuredClone(job);
      return new Promise(resolve=>{release=()=>{
        assert.deepEqual(job,payload);
        resolve(Lab.decide(job.view,job.options).plan);
      };});
    },'Cadet',!!i);
    g.camera={zoom:1+i};
    g.selected=g.ships[i];
    if(i) {
      const h=g.ships.find(s=>s.side==='blue'&&s.type==='carrier');
      assert.ok(g.orderWing(h,{x:i,y:4}));
      assert.ok(g.orderWing(h,{x:i,y:8}));
    }
    g.confirm();g.confirm();
    assert.equal(g.state,'WAITING');
    assert.equal(g.battleInput(),null);
    assert.equal(g.commander,null);
    release();await tick();
    assert.equal(calls,1);
    const {orders,wings}=g.battleInput();
    results.push([payload.view,payload.options,orders.red,wings.red]);
  }
  assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2]);
});
test('Fault stays visible and retry preserves human wing without duplicate registration',async()=>{
  let n=0;
  const g=start('red',()=>++n===1?[{kind:'AIR_WING',to:'J11'}]:[]);
  g.orderWing(g.ships.find(s=>s.side==='red'&&s.type==='carrier'),{x:5,y:5});
  g.confirm();
  await tick();
  assert.ok(g.computerError);
  assert.equal(g.battleInput(),null);
  g.retryComputer();g.retryComputer();await tick();
  assert.equal(n,2);
  assert.equal(g.battleInput().wings.red.status,'reserved');
  assert.equal(g.battleInput().wings.blue.status,'available');
});
test('Disposed session ignores a late completion',async()=>{
  let release,signal;
  const g=start('red',(job,s)=>{signal=s;return new Promise(r=>{release=r;});});
  g.confirm();g.dispose();release([]);await tick();
  assert.ok(signal.aborted);
  assert.equal(g.battleInput(),null);
});
test('Replacing a pending public boundary rejects its late reply even in the same session',async()=>{
  const pending=[],delivered=[];
  const opponent=new OD.Computer('red','Cadet',84,(job,signal)=>
    new Promise(resolve=>pending.push({job,signal,resolve})));
  const b=Lab.opening(84);
  const next=Lab.advance(Lab.simulate(b,{red:[],blue:[]}));
  opponent.open(b);
  const old=opponent.run(1,()=>delivered.push(1),assert.fail);
  opponent.open(next);
  const current=opponent.run(2,()=>delivered.push(2),assert.fail);
  assert.ok(pending[0].signal.aborted);
  assert.notEqual(pending[0].job.id.version,pending[1].job.id.version);
  pending[1].resolve([]);pending[0].resolve([]);
  await Promise.all([old,current]);
  assert.deepEqual(delivered,[2]);
});
test('NOMENCLATURA · menu names, default and unchanged matrices',()=>{
  const html=require('node:fs').readFileSync(require.resolve('../index.html'),'utf8');
  const buttons=[...html.matchAll(/<button data-level="([^"]+)">([^<]+)</g)];
  assert.deepEqual(buttons.map(([,id,title])=>[title,I.profiles[id]]),[
    ['Лейтенант · Lieutenant',[5,3]],['Капитан · Captain',[9,7]],['Адмирал · Admiral',[14,10]]
  ]);
  assert.doesNotMatch(html.replace(/<[^>]*>/g,''),/Кадет|Командующий|Cadet|Commander/i);
});
