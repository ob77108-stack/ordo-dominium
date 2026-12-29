'use strict';
// Static, seeded gradient and stars. Only regenerate on viewport change.
OD.space = (canvas,width,height,dpr)=>{
  let seed=814;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const {palette,density,brightness}=OD.background;
  canvas.width=width*dpr; canvas.height=height*dpr;
  const ctx=canvas.getContext('2d');
  ctx.scale(dpr,dpr);
  const gradient=ctx.createRadialGradient(width*.55,height*.42,0,
    width*.55,height*.42,Math.hypot(width,height)*.64);
  gradient.addColorStop(0,palette[2]);
  gradient.addColorStop(.52,palette[1]);
  gradient.addColorStop(1,palette[0]);
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#cadbed';
  for(let i=0;i<width*height*density;i++) {
    const x=random()*width,y=random()*height,r=.32+random()*.46;
    ctx.globalAlpha=brightness*(.35+.65*random());
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  }
};
