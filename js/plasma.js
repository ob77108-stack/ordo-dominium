'use strict';
OD.plasma=(()=>{
  const {profiles,styles,power,local}=OD.engines;
  const textures={};
  const sat=x=>Math.max(0,Math.min(1,x));
  const bell=x=>Math.exp(-x*x);
  // One-time CPU rasterization. x runs down the flow, y spans the jet in
  // nozzle diameters. Keep the diffuse field independent of the bright spine.
  function texture(w,h,paint) {
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(w,h);
    for(let j=0;j<h;j++) for(let i=0;i<w;i++)
      paint(image.data,4*(j*w+i),(i+.5)/w,(j+.5)/h-.5);
    ctx.putImageData(image,0,0);
    return canvas;
  }
  function bake(side) {
    const warm=side==='red';
    const halo=texture(256,128,(data,k,u,v)=>{
      const x=u*1.12-.12,y=v*5;
      const a=bell(y/(.64+.81*u))*bell(x/(x<0?.055:.49));
      data[k]=warm?255:24;data[k+1]=warm?75:111;data[k+2]=warm?21:255;data[k+3]=122*a;
    });
    const body=texture(512,160,(data,k,x,v)=>{
      const y=v*2.8;
      const wave=26*x-9*x*x;
      const radius=.32+.12*Math.sin(wave)*Math.exp(-3.9*x)+.12*x;
      const r=y/radius,edge=bell(r);
      // A converging sheath, faint filaments and successive compression cells.
      const sheath=bell((Math.abs(r)-.88)/.23);
      const fibers=Math.cos(35*y+2*Math.sin(wave+7*y))+Math.sin(61*y-13*x);
      const shock=bell((x-.215)/.075)+.65*bell((x-.43)/.091)+.35*bell((x-.67)/.12);
      const hot=sat((.38+.48*shock+.23*bell(x/.17))*bell(r*1.5)*(1-x)+.04*fibers);
      const a=(1-x)**1.65*(edge*(1.55+.33*shock+.09*fibers)+.21*sheath+.28*bell(.63*r));
      data[k]=warm?250+5*hot:17+204*hot;
      data[k+1]=warm?98+149*hot:145+106*hot;
      data[k+2]=warm?25+153*hot:255;
      data[k+3]=255*sat(a);
    });
    const core=texture(192,96,(data,k,u,v)=>{
      const x=u*1.15-.15,y=v*1.8;
      const a=bell(x/(x<0?.08:.5))*bell(y/(.35-.18*u));
      data[k]=warm?255:201;data[k+1]=warm?221:247;data[k+2]=warm?170:255;data[k+3]=255*sat(1.7*a);
    });
    return {halo,body,core};
  }
  function layers(ctx,tex,p,s,l,d,a,pulse) {
    const spread=d*p.spread;
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=sat(a*p.halo*s.halo*pulse);
    ctx.drawImage(tex.halo,-l*.12,-2.5*spread,l*1.12,5*spread);
    ctx.globalCompositeOperation='source-over';
    ctx.globalAlpha=sat(a*s.light);
    ctx.drawImage(tex.body,0,-1.4*d,l,2.8*d);
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=sat(a*p.core*s.light);
    const hot=Math.min(d*2,l*.31);
    ctx.drawImage(tex.core,-hot*.15,-.9*d,hot*1.15,1.8*d);
  }
  // At overview the rims are only a few pixels across. Composite the same
  // layers once, keeping the anchor, throttle and oscillation live.
  const small=new Map();
  function prepare(names=Object.keys(styles)) {
    for(const side of OD.sides) {
      const tex=textures[side]??=bake(side);
      for(const p of Object.values(profiles[side])) {
        const variants=small.get(p)??{};
        for(const name of names) {
          if(variants[name]) continue;
          const s=styles[name];
          const c=variants[name]=document.createElement('canvas');
          c.width=112;c.height=60;
          const g=c.getContext('2d'),d=p.jets[0].width*s.width,l=p.length*s.length;
          g.translate(12,30);g.scale(100/l,10/d);
          layers(g,tex,p,s,l,d,1,1);
        }
        small.set(p,variants);
      }
    }
  }
  function draw(ctx,pose,width,ms,style='BALANCED') {
    const throttle=power(pose);
    if(!throttle) return;
    const p=profiles[pose.side][pose.type],s=styles[style],tex=textures[pose.side];
    const drive=Math.sqrt(throttle),time=ms*.001*p.hz;
    const opacity=ctx.globalAlpha*drive;
    ctx.save();
    local(ctx,p,width);
    for(let i=0;i<p.jets.length;i++) {
      const jet=p.jets[i],phase=time+.319*i;
      const pulse=1+p.amplitude*Math.sin(2*Math.PI*phase);
      const d=jet.width*s.width*(.63+.37*drive);
      const l=p.length*jet.power*s.length*(.12+.88*drive)*pulse;
      const a=opacity*(.76+.24*jet.power);
      ctx.save();
      ctx.translate(jet.x,jet.y*p.aspect);
      ctx.rotate(jet.angle);
      if(width*jet.width<5) {
        ctx.globalAlpha=a;
        ctx.drawImage(small.get(p)[style],-l*.12,-3*d,1.12*l,6*d);
      } else {
        layers(ctx,tex,p,s,l,d,a,pulse);
        const q=phase-Math.floor(phase);
        ctx.globalAlpha=a*.21*Math.sin(Math.PI*q)**2;
        ctx.drawImage(tex.core,l*(.05+.6*q),-.42*d,l*.25,.84*d);
      }
      ctx.restore();
    }
    ctx.restore();
  }
  return {prepare,draw};
})();
