'use strict';
function hullWidth(type,unit) {
  return type==='airwing'?OD.battleVisual.wingWidth*unit:OD.fleet.width(type,unit);
}
function placePose(ctx,pose,u) {
  ctx.translate((pose.x+.5)*u,(pose.y+.5)*u);
  ctx.rotate(pose.angle||0);
  ctx.globalAlpha=pose.alpha??1;
}
OD.render = (ctx,cam,textures,demo,selection,plans,targets=[],sectorAlpha=1)=>{
  const u=cam.unit, n=OD.size, size=n*u;
  ctx.clearRect(0,0,cam.w,cam.h);
  ctx.save();
  ctx.translate(cam.w/2-cam.x*u,cam.h/2-cam.y*u);
  if(demo.side) {
    ctx.fillStyle=demo.side==='red'?'#f5897c18':'#89c2ff18';
    ctx.fillRect(demo.side==='red'?0:8*u,0,2*u,size);
  }
  ctx.strokeStyle='rgba(162,186,213,.23)';
  ctx.lineWidth=.85;
  ctx.beginPath();
  for(let i=1;i<n;i++) {
    ctx.moveTo(i*u,0); ctx.lineTo(i*u,size);
    ctx.moveTo(0,i*u); ctx.lineTo(size,i*u);
  }
  ctx.stroke();
  ctx.strokeStyle='#ccaf746e';
  ctx.strokeRect(0,0,size,size);
  ctx.strokeStyle='#dec184';
  ctx.lineWidth=1.5;
  for(let i=0;i<4;i++) {
    ctx.beginPath(); ctx.moveTo(0,12); ctx.lineTo(0,0); ctx.lineTo(12,0); ctx.stroke();
    ctx.translate(size,0); ctx.rotate(Math.PI/2);
  }
  ctx.font='11px Georgia, serif';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillStyle='#c1b394';
  for(let i=0;i<n;i++) {
    ctx.fillText(String.fromCharCode(65+i),(i+.5)*u,-13);
    ctx.fillText(i+1,-14,(i+.5)*u);
  }
  if(demo.visibleDominium) {
    ctx.save();
    ctx.strokeStyle='#D6B66E';
    ctx.shadowColor='#C6A05D88';
    ctx.shadowBlur=5;
    ctx.lineWidth=Math.min(2.5,1.45*cam.zoom);
    ctx.globalAlpha=sectorAlpha;
    ctx.strokeRect(4*u,4*u,2*u,2*u);
    ctx.restore();
  }
  if(selection) {
    const x=selection.x*u,y=selection.y*u;
    ctx.fillStyle='#e7b95826'; ctx.fillRect(x,y,u,u);
    ctx.strokeRect(x+1,y+1,u-2,u-2);
  }
  if(targets.length) {
    const colors=OD.orderColors;
    ctx.save();
    ctx.fillStyle='#e4c48a8c';
    ctx.strokeStyle='#e4c48ac9';
    ctx.lineWidth=1.2;
    for(const {x,y,attack,support} of targets) {
      if(support || attack) {
        ctx.strokeStyle=support?colors.SUPPORT:colors.ATTACK;
        ctx.strokeRect(x*u+2,y*u+2,u-4,u-4);
      } else {
        ctx.beginPath();
        ctx.arc((x+.5)*u,(y+.5)*u,Math.min(10,u*.075),0,Math.PI*2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.imageSmoothingQuality='high';
  if(demo.phase==='Планирование') plans.draw(ctx,textures,u);
  const visual=demo.visual;
  // Only live playback poses can emit. Draw the entire exhaust layer underneath
  // the fleet so a passing plume cannot paint over a neighbouring hull.
  const active=visual?.ships??demo.moving?.values();
  if(active) for(const pose of active) {
    if(!pose.thrust||pose.lost||pose.alpha===0) continue;
    const width=hullWidth(pose.type,u);
    // Conservative radius includes the longest BALANCED jet at peak pulse.
    const radius=1.3*width;
    if(Math.abs(pose.x+.5-cam.x)*u>cam.w/2+radius ||
       Math.abs(pose.y+.5-cam.y)*u>cam.h/2+radius) continue;
    ctx.save();
    placePose(ctx,pose,u);
    OD.plasma.draw(ctx,pose,width,visual?.ms??demo.ms,'BALANCED');
    ctx.restore();
  }
  for(const ship of visual?.ships||demo.ships) {
    if(!visual&&ship.lost) continue;
    const pose=demo.moving?.get(ship) || ship;
    ctx.save();
    placePose(ctx,pose,u);
    OD.fleet.draw(ctx,textures,ship,0,0,hullWidth(ship.type,u));
    ctx.restore();
  }
  if(visual) OD.drawCombat(ctx,visual,u);
  // The target may be occupied, including by the carrier itself.
  if(demo.phase==='Планирование') {
    plans.drawWing(ctx,textures,u);
    plans.drawNumbers(ctx,u);
  }
  if(demo.blast) {
    const {ship,age}=demo.blast;
    const x=(ship.x+.5)*u,y=(ship.y+.5)*u,r=u*(.1+.52*Math.sqrt(age));
    const flash=ctx.createRadialGradient(x,y,0,x,y,r);
    flash.addColorStop(0,'#fffada'); flash.addColorStop(.24,'#ffb24c'); flash.addColorStop(1,'#ff460000');
    ctx.globalAlpha=1-age;
    ctx.fillStyle=flash; ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  ctx.restore();
};
