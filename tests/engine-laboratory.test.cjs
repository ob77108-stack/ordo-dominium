'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {OD,fixture,run}=require('./battle-fixtures.cjs');
const ordinary=require('../experiments/commitment-p17/ordinary.json');
const {twins}=require('../experiments/commitment-p17/polygon.json');
const source=['js/demo','js/timeline','js/engine-profiles','js/plasma','js/renderer','js/fleet','js/effects']
  .map(file=>fs.readFileSync(path.resolve(__dirname,'..',file+'.js'),'utf8')).join('\n');
let canvases=0;
const document={createElement(){
  canvases++;
  return {getContext:()=>({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    putImageData(){},translate(){},scale(){},drawImage(){}
  })};
}};
Function('OD','document','Path2D',source)(OD,document,class {});
const {profiles,power}=OD.engines;
const all=OD.sides.flatMap(s=>Object.values(profiles[s]));

test('Engine survey covers both fleets, including all six fighters',()=>{
  assert.equal(new Set(all).size,14);
  for(const side of OD.sides) {
    const types=[...Object.keys(OD.classes),'airwing'];
    assert.deepEqual(types.map(t=>profiles[side][t].jets.length),
      side==='red'?[2,2,2,2,3,3,6]:[2,2,2,3,3,4,3]);
    for(const type of types) {
      const p=profiles[side][type];
      assert.equal(p.side,side);assert.equal(p.type,type);
      for(const j of p.jets) {
        assert(j.x>0&&j.x<=1&&j.y>0&&j.y<1);
        assert(j.width>0&&j.width<.1&&j.power>0&&j.power<=1);
        assert.equal(j.angle,0);
        if(type!=='airwing') assert(j.x>.98);
      }
    }
  }
});

// Check the affine transform actually used by draw(), including the overview path.
function context() {
  const stack=[],calls=[];
  let m=[1,0,0,1,0,0];
  return {globalAlpha:1,globalCompositeOperation:'source-over',calls,images:[],
    state(){return [m,this.globalAlpha,this.globalCompositeOperation,stack.length];},
    save(){stack.push([m,this.globalAlpha,this.globalCompositeOperation]);},
    restore(){[m,this.globalAlpha,this.globalCompositeOperation]=stack.pop();},
    translate(x,y){const [a,b,c,d,e,f]=m;m=[a,b,c,d,e+a*x+c*y,f+b*x+d*y];},
    scale(x,y){const [a,b,c,d,e,f]=m;m=[a*x,b*x,c*y,d*y,e,f];},
    rotate(r){const [a,b,c,d,e,f]=m,u=Math.cos(r),v=Math.sin(r);m=[a*u+c*v,b*u+d*v,c*u-a*v,d*u-b*v,e,f];},
    drawImage(image){calls.push(m);this.images.push(image);},
    createRadialGradient(){return {addColorStop(){}};},
    measureText(){return {width:6};},fill(){},clearRect(){},beginPath(){},stroke(){},strokeRect(){},fillRect(){},fillText(){},
    moveTo(){},lineTo(){},setLineDash(){},arc(){},clip(){},quadraticCurveTo(){}
  };
}
test('Nozzles match the fleet crop, reflection and heading at every camera stop',()=>{
  OD.plasma.prepare();
  const count=canvases;
  for(const p of all) for(const zoom of [1,2,4,8,OD.maxZoom]) for(const angle of [0,.83,-2.27,Math.PI]) {
    const ctx=context(),width=55*zoom,pose=Object.freeze({side:p.side,type:p.type,thrust:.7});
    ctx.translate(97,231);ctx.rotate(angle);
    OD.plasma.draw(ctx,pose,width,802);
    const [x,y,r,b]=OD.bounds[p.side][p.type],flip=p.side==='red'?-1:1;
    let n=0;
    for(const j of p.jets) {
      const [a,d,,,cx,cy]=ctx.calls[n];
      const dx=flip*(j.x-.5)*width,dy=(j.y-.5)*(b-y)*width/(r-x);
      assert(Math.abs(cx-97-dx*Math.cos(angle)+dy*Math.sin(angle))<1e-8);
      assert(Math.abs(cy-231-dx*Math.sin(angle)-dy*Math.cos(angle))<1e-8);
      assert(Math.abs(a-flip*width*Math.cos(angle))<1e-8);
      assert(Math.abs(d-flip*width*Math.sin(angle))<1e-8);
      n+=width*j.width<5?1:4;
    }
    assert.equal(n,ctx.calls.length);
    assert.equal(ctx.globalAlpha,1);
  }
  OD.plasma.prepare();
  assert.equal(canvases,count);
});
test('No emission for idle, stationary rotation, hidden or destroyed ships',()=>{
  const ctx=context();
  for(const data of [{},{angle:.52},{alpha:0,thrust:1},{lost:true,thrust:1}])
    OD.plasma.draw(ctx,{type:'carrier',side:'red',...data},440,500);
  assert.equal(ctx.calls.length,0);
});
test('Existing visual time gives smooth ignition, cruise and shutdown for each hull',()=>{
  for(const [type,c] of Object.entries(OD.classes)) {
    const at=q=>power(OD.Demo.pose(type,{x:0,y:0},{x:3,y:0},q*c.travel*OD.demoDuration[type]));
    assert.equal(at(0),0);assert.equal(at(.5),1);assert.equal(at(1),0);
    assert(at(.01)>0&&at(.01)<at(.2)&&at(.2)<1);
    assert(at(.99)>0&&at(.99)<at(.8)&&at(.8)<1);
  }
});
test('Timeline playback gates fire, support, wing removal and renewed entry without changing receipts',()=>{
  let restarted=false,support=false,flight=false,removed=false;
  for(const v of [twins,ordinary.support,ordinary.temporary]) {
    const input=fixture(v.rows,v.prior),result=run(input),before=JSON.stringify([input,result]);
    const timeline=OD.visualTimeline.compile(input,result);
    for(const t of timeline.tracks) {
      const at=ms=>OD.visualTimeline.frame(timeline,ms).ships.find(s=>s.id===t.unit[1]&&s.type===t.type);
      const moves=t.clips.filter(c=>c.kind==='move'||c.kind==='flight');
      for(const c of moves) {
        assert(power(at((c.start+c.end)/2))>0);
        if(c.kind==='flight') flight=true;
      }
      if(moves.length>1) {
        assert.equal(power(at((moves[0].end+moves[1].start)/2)),0);
        restarted=true;
      }
      for(const f of timeline.effects.filter(f=>f.actor===t&&['fire','support','blast'].includes(f.kind))) {
        if(f.kind==='support') support=true;
        const pose=at(f.start);
        if(pose) assert.equal(power(pose),0);
      }
      if(t.type==='airwing') {
        assert.equal(at(t.removed),undefined);removed=true;
      }
    }
    assert.equal(JSON.stringify([input,result]),before);
  }
  assert(restarted&&support&&flight&&removed);
});

// Exercise the production layer order, using the real sprite transform.
const textures={};
for(const {side,type} of all) {
  const [x,y,r,b]=OD.bounds[side][type];
  textures[side+type]={img:{side,type},x,y,w:r-x,h:b-y};
}
function render(scene,zoom=1,dpr=1) {
  OD.plasma.prepare(['BALANCED']);
  const ctx=context(),cam={unit:50*zoom,w:1200,h:850,x:5,y:5,zoom};
  ctx.scale(dpr,dpr);
  const initial=ctx.state();
  OD.render(ctx,cam,textures,scene,null,scene.plans);
  assert.deepEqual(ctx.state(),initial);
  return ctx.images.map(img=>img.side?'hull':'jet');
}
const picture=(ships,ms=1200)=>({visual:{ships,ms,effects:[]}});
test('WEGO draws exactly 39 overview jets below the 14 hulls and restores Canvas state',()=>{
  const ships=all.map(({side,type})=>({side,type,x:4,y:4,angle:.72,thrust:.7,alpha:.6}));
  for(const dpr of [1,2,3]) {
    const images=render(picture(ships),1,dpr);
    assert.deepEqual(images,[...Array(39).fill('jet'),...Array(14).fill('hull')]);
    assert.deepEqual(render(picture(ships),12,dpr),[...Array(39*4).fill('jet'),...Array(14).fill('hull')]);
  }
});
test('Rendering culls distant plumes, preserves edge exhaust and gates dead, hidden and static poses',()=>{
  const ship={side:'red',type:'battleship',x:4,y:4,thrust:.7};
  for(const data of [{x:9},{lost:true},{alpha:0},{thrust:0,angle:1.6}])
    assert.deepEqual(render(picture([{...ship,...data}]),12),['hull']);
  assert(render(picture([{...ship,x:6}]),12).includes('jet'));
  const moving=new Map([[ship,ship]]);
  assert.deepEqual(render({ships:[ship],moving,ms:330}),['jet','jet','jet','hull']);
});
test('Deployment, hidden orders, previews and a new session cannot emit plasma',()=>{
  const game=new OD.Game();
  for(const x of [0,9]) {
    let i=0;
    for(const [type,n] of Object.entries(game.roster)) for(let j=0;j<n;j++,i++)
      assert(game.place(type,{x:i<8?x:x===0?1:8,y:i%8}));
    assert(!render(game).includes('jet'));
    game.confirm();
    if(!x) {assert.deepEqual(render(game),[]);game.accept();}
  }
  assert(game.order(game.ships.find(s=>s.type==='frigate'),{x:3,y:1}));
  assert(game.orderWing(game.ships.find(s=>s.type==='carrier'),{x:5,y:6}));
  assert.deepEqual(render(game),Array(34).fill('hull'));
  game.confirm();
  assert.deepEqual(render(game),[]);
  game.accept();
  assert.deepEqual(render(game),Array(32).fill('hull'));
  const count=canvases;
  for(let i=0;i<3;i++) assert.deepEqual(render(new OD.Game()),[]);
  assert.equal(canvases,count);
});
test('Playback renders only powered poses, including entry after carrier loss, without editing clips or results',()=>{
  const {duelBefore}=require('../experiments/commitment-p17/challenges.json').tests;
  let continued=false,restarted=false,removed=false;
  for(const v of [duelBefore,twins,ordinary.support,ordinary.temporary]) {
    const input=fixture(v.rows,v.prior),result=run(input),line=OD.visualTimeline.compile(input,result);
    const before=JSON.stringify([input,result,line]);
    const moments=new Set([0,line.duration]);
    for(const t of line.tracks) {
      const moves=t.clips.filter(c=>c.kind==='flight'||c.kind==='move');
      for(const c of t.clips) {
        moments.add(c.start);moments.add(c.end);moments.add((c.start+c.end)/2);
      }
      if(moves.length>1) restarted=true;
      if(t.type==='airwing') {
        const carrier=line.tracks.find(h=>h.side===t.side&&h.type==='carrier');
        for(const c of moves) if(carrier.death?.start<c.start) {
          const visual=OD.visualTimeline.frame(line,(c.start+c.end)/2);
          assert(visual.ships.some(s=>s.type==='airwing'&&s.side===t.side&&s.thrust>0));
          assert(render({visual}).includes('jet'));
          continued=true;
        }
        moments.add(t.removed);
        assert(!OD.visualTimeline.frame(line,t.removed).ships.some(s=>s.type==='airwing'&&s.side===t.side));
        removed=true;
      }
    }
    for(const f of line.effects) moments.add((f.start+f.end)/2);
    for(const ms of moments) {
      const visual=OD.visualTimeline.frame(line,ms);
      const expected=visual.ships.reduce((n,s)=>n+(!s.lost&&s.thrust>0&&s.alpha!==0?profiles[s.side][s.type].jets.length:0),0);
      assert.equal(render({visual}).filter(i=>i==='jet').length,expected);
    }
    assert.equal(JSON.stringify([input,result,line]),before);
  }
  assert(continued&&restarted&&removed);
});
