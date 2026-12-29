'use strict';
// Draw transient effects in the same board transform as the fleet. Each spark
// is an analytic function of age. Nothing is spawned or retained between frames.
OD.drawCombat=(()=>{
  const accents={red:'#ff9767',blue:'#7bd5ff'};
  const mix=(a,b,t)=>a+(b-a)*t;
  function light(ctx,x,y,r,color,strength) {
    if(r<=0||strength<=0) return;
    ctx.save();
    ctx.globalAlpha=Math.min(1,strength);
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'#fffde5');g.addColorStop(.19,color);
    g.addColorStop(.54,color+'58');g.addColorStop(1,color+'00');
    ctx.fillStyle=g;
    ctx.fillRect(x-r,y-r,2*r,2*r);
    ctx.restore();
  }
  function line(ctx,x1,y1,x2,y2,width,color,alpha) {
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.globalAlpha=alpha;ctx.stroke();
  }
  function pulse(ctx,f,t,u) {
    const {from,to,actor}=f;
    const color=accents[actor.side];
    const d=Math.hypot(to.x-from.x,to.y-from.y);
    if(!d) return;
    const dx=(to.x-from.x)/d,dy=(to.y-from.y)/d;
    const muzzle=Math.min(d*.21,(actor.type==='airwing'?OD.battleVisual.wingWidth:OD.fleet.width(actor.type,1))*.29);
    const lateral=(f.burst%2?.048:.018)*u;
    const x=from.x*u+dx*muzzle*u-dy*lateral,y=from.y*u+dy*muzzle*u+dx*lateral;
    const tx=to.x*u-dy*lateral,ty=to.y*u+dx*lateral;
    const head=Math.min(1,t/.72),tail=Math.max(0,head-Math.min(.62,.85/d));
    const w=Math.min(7,Math.max(1.25,u*.016));
    if(t<.74) {
      const x1=mix(x,tx,tail),y1=mix(y,ty,tail),x2=mix(x,tx,head),y2=mix(y,ty,head);
      line(ctx,x1,y1,x2,y2,w*4,color,.18);
      line(ctx,x1,y1,x2,y2,w*1.65,color,.91);
      line(ctx,mix(x1,x2,.35),mix(y1,y2,.35),x2,y2,w*.68,'#fffae2',1);
      light(ctx,x2,y2,u*.095,color,.84);
    }
    ctx.globalAlpha=1;
    light(ctx,x,y,.16*u,color,1-t*3.1);
    if(t>.68) light(ctx,tx,ty,.21*u,color,Math.sin((t-.68)*Math.PI/.32));
  }
  function support(ctx,f,t,u) {
    const x=f.from.x*u,y=f.from.y*u,tx=f.to.x*u,ty=f.to.y*u;
    const color='#78edbd',fade=Math.min(1,t*6,(1-t)*5);
    const a=Math.atan2(y-ty,x-tx);
    const r=.41*u;
    const dx=tx+r*Math.cos(a),dy=ty+r*Math.sin(a);
    const strength=(.6+.4*Math.sin(6*Math.PI*t))*fade;
    const cx=(x+dx)/2+.14*u*Math.sin(a),cy=(y+dy)/2-.14*u*Math.cos(a);
    ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(cx,cy,dx,dy);
    ctx.strokeStyle=color;ctx.lineWidth=Math.max(1,u*.014);ctx.globalAlpha=.48*fade;ctx.stroke();
    ctx.beginPath();ctx.arc(tx,ty,r,a-1.08,a+1.08);
    ctx.lineWidth=Math.max(2,u*.036);ctx.globalAlpha=.74*strength;ctx.stroke();
    ctx.lineWidth=u*.12;ctx.globalAlpha=.14*strength;ctx.stroke();
    ctx.globalAlpha=1;
    light(ctx,x,y,.19*u,color,strength);
    light(ctx,dx,dy,.16*u,color,strength);
  }
  function blast(ctx,f,t,u) {
    const {scale,from}=f;
    const x=from.x*u,y=from.y*u,span=(.19+.23*scale)*u;
    const heat=Math.max(0,1-t);
    // Initial impact, expanding shock front, then cooling fragments.
    const front=span*(.1+.94*Math.sqrt(t));
    ctx.beginPath();ctx.arc(x,y,front,0,Math.PI*2);
    ctx.lineWidth=Math.max(1,u*.012);ctx.strokeStyle='#ffcc93';
    ctx.globalAlpha=.57*heat**3;ctx.stroke();
    ctx.globalAlpha=1;
    light(ctx,x,y,front*1.2,'#ff6735',heat**1.35);
    light(ctx,x,y,span*(.42+.4*t),'#ffdf86',1-t*1.9);
    light(ctx,x,y,span*.72,'#fffbed',1-t*6);
    const count=Math.ceil(OD.battleVisual.debris*(.46+.28*scale));
    for(let i=0;i<count;i++) {
      const a=i*2.39996+f.eventId*.73;
      const dx=Math.cos(a)*span,dy=Math.sin(a)*span;
      const v=.48+.83*((i*13)%17)/17;
      const head=v*(1-heat**3),tail=head-.16*heat;
      line(ctx,x+dx*tail,y+dy*tail,x+dx*head,y+dy*head,
        Math.max(1,span*.038)*(.5+heat),i%3?'#ffc376':'#fff8dd',heat**1.5);
      if(i%3===0) light(ctx,x+dx*head,y+dy*head,span*.18,'#ff7839',heat**2);
    }
    ctx.globalAlpha=1;
    // A remote supporter is destroyed at its hull. Mark the combat cell
    // independently, without moving the hull or striking the supported ally.
    if(f.role==='SUPPORT') {
      const c=OD.command.point(f.cell);
      ctx.beginPath();ctx.arc(c.x*u,c.y*u,(.28+.18*t)*u,0,2*Math.PI);
      ctx.strokeStyle='#8cdcbc';ctx.lineWidth=Math.max(1,u*.02);
      ctx.globalAlpha=heat*.65;ctx.stroke();
    }
  }
  return (ctx,frame,u)=>{
    if(!frame.effects.length) return;
    ctx.save();ctx.translate(u/2,u/2);
    ctx.globalCompositeOperation='lighter';ctx.lineCap='round';
    for(const f of frame.effects) {
      const t=(frame.ms-f.start)/(f.end-f.start);
      ctx.save();
      if(f.kind==='fire') pulse(ctx,f,t,u);
      else if(f.kind==='support') support(ctx,f,t,u);
      else if(f.kind==='blast') blast(ctx,f,t,u);
      else light(ctx,f.from.x*u,f.from.y*u,(.15+.23*t)*u,accents[f.actor.side],Math.sin(Math.PI*t)*.72);
      ctx.restore();
    }
    ctx.restore();
  };
})();
