'use strict';
(async()=>{
  const el=id=>document.getElementById(id);
  const stage=el('stage'),canvas=el('view'),ctx=canvas.getContext('2d');
  const {profiles,styles,local}=OD.engines;
  const types=Object.keys(OD.classes),name=t=>OD.classes[t]?.name??'Авиакрыло';
  for(const t of [...types,'airwing']) el('type').add(new Option(name(t),t));
  el('type').value='battlecruiser';
  const textures=await OD.fleet.load();
  OD.plasma.prepare();
  const color={red:'#ffae85',blue:'#8cd5ff'};
  const size=t=>t==='airwing'?OD.battleVisual.wingWidth:OD.fleet.width(t,1);
  let page='pair',mode,panX=0,panY=0,fit=true,drag=null;
  let cells,columns,rows,w,h,dpr,period,time=0,playing=true,previous=null,request=null;

  // Frozen copy of the isolated v0.4.3 gradient for side-by-side review.
  function legacy(pose,width) {
    if(!pose.thrust||pose.lost) return;
    ctx.save();
    ctx.globalAlpha*=pose.thrust;
    ctx.scale(pose.side==='red'?-width:width,width);
    const gradient=ctx.createLinearGradient(.4,0,1.35,0);
    gradient.addColorStop(0,'white');
    gradient.addColorStop(.24,pose.side==='red'?'#ff8531':'#62cdff');
    gradient.addColorStop(1,'transparent');
    ctx.fillStyle=gradient;
    ctx.beginPath();ctx.moveTo(.4,-.14);ctx.lineTo(1.35,0);ctx.lineTo(.4,.14);ctx.fill();
    ctx.restore();
  }

  // Feed presentation-only clips to the existing sampler. No battle or orders.
  function route(side,type) {
    const wing=type==='airwing',sign=side==='red'?1:-1;
    const angle=mode==='spin'?Math.PI:mode==='turn'?-.64:0;
    const distance=mode==='turn'?1:3;
    const initial={x:0,y:0,angle:0},from={...initial,angle};
    if(wing&&mode!=='spin') initial.alpha=from.alpha=0;
    const to={x:sign*distance*Math.cos(angle),y:sign*distance*Math.sin(angle),angle};
    const turn=(wing?200:OD.battleVisual.turnMs*OD.demoDuration[type])*(.45+.8*Math.abs(angle)/Math.PI);
    const preTurn=angle&&(!wing||mode==='spin');
    const start=450+(preTurn?turn:0);
    const duration=wing?OD.battleVisual.flightMs+OD.battleVisual.wingMsPerCell*distance:
      OD.Demo.duration(type)*OD.battleVisual.travelScale*Math.max(.67,Math.sqrt(distance/3));
    const end=mode==='spin'?start+450:start+duration;
    const clips=[];
    if(preTurn) clips.push({kind:'turn',from:initial,to:from,amount:angle,start:450,end:start});
    if(mode!=='spin') clips.push({kind:wing?'flight':'move',launch:wing,from,to,start,end,distance});
    const back=mode==='spin'?from:to;
    const settle=angle?(wing?200:OD.battleVisual.settleTurnMs*OD.demoDuration[type])*(.45+.8*Math.abs(angle)/Math.PI):0;
    if(angle) clips.push({kind:'turn',from:back,to:{...back,angle:0},amount:-angle,start:end,end:end+settle});
    const track={unit:['LAB',side],side,type,initial,clips,removed:Infinity};
    return {start,end,duration:end+settle+550,timeline:{tracks:[track],priorLosses:[],effects:[]}};
  }
  function sample(cell) {
    const {side,type,track}=cell;
    if(mode==='idle'||mode==='cruise') return cell.staticPose;
    return OD.visualTimeline.frame(track.timeline,time).ships[0];
  }
  function resetView() {
    panX=panY=0;fit=true;
    rebuild();
  }
  function rebuild() {
    const side=el('side').value,type=el('type').value,style=el('style').value;
    mode=el('mode').value;
    cells=[];columns=1;
    const add=(side,type,styleId=style)=>{
      const p=profiles[side][type],track=route(side,type);
      const thrust=mode==='cruise'?OD.engineIntensity*(type==='airwing'?.6:1):0;
      cells.push({side,type,style:styleId,p,track,staticPose:{side,type,x:0,y:0,angle:0,thrust}});
    };
    const pair=(t,s)=>OD.sides.forEach(f=>add(f,t,s));
    const narrow=stage.clientWidth<600;
    switch(page) {
      case 'one':add(side,type);break;
      case 'pair':pair(type);break;
      case 'wings':pair('airwing');break;
      case 'fleet':columns=narrow?1:2;types.forEach(t=>add(side,t));break;
      case 'atlas':columns=2;[...types,'airwing'].forEach(t=>pair(t));break;
      case 'styles':columns=narrow?1:2;Object.keys(styles).forEach(s=>pair(type,s));break;
      case 'compare':columns=narrow?1:2;pair(type,'v0.4.3');pair(type);break;
    }
    rows=cells.length/columns;
    stage.classList.toggle('tall',rows>3);
    el('type').disabled=['wings','atlas','fleet'].includes(page);
    el('side').disabled=!['one','fleet'].includes(page);
    el('style').disabled=page==='styles';
    for(const b of document.querySelectorAll('nav button')) b.setAttribute('aria-pressed',b.value===page);
    for(const b of el('stops').children) b.setAttribute('aria-pressed',Number(b.value)===(fit?0:Number(el('zoom').value)));
    el('scale').textContent=fit?'По размеру':Math.round(100*el('zoom').value)+'%';
    // Frequencies are multiples of .01 Hz, so the cruise loop closes exactly.
    period=['idle','cruise'].includes(mode)?100000:Math.max(...cells.map(c=>c.track.duration));
    time%=period;
    el('details').hidden=!el('diagnose').checked;
    el('details').textContent='Крест — ось вращения\nПунктир — исходный растр\nРамка — видимая область\nX, Y, Ø в пикселях · P — мощность\n'+
      [...new Set(cells.map(c=>c.p))].map(describe).join('\n');
    resize();
  }
  function describe(p) {
    const [x,y,r,b]=OD.bounds[p.side][p.type];
    const pad=n=>String(Math.round(n)).padStart(4);
    return '\n'+name(p.type)+' · '+p.side+'\n'+
      'L '+p.length+'  ядро '+p.core+'  ореол '+p.halo+'\n'+
      'σ '+p.spread+'  A '+p.amplitude+'  '+p.hz+' Гц\n'+
      '№   X    Y    Ø    P    °\n'+p.jets.map((j,i)=>
        (i+1)+' '+pad(x+(r-x)*j.x)+' '+pad(y+(b-y)*j.y)+' '+pad((r-x)*j.width)+'  '+j.power.toFixed(2)+' '+j.angle*180/Math.PI).join('\n');
  }
  function resize() {
    const ratio=Math.min(2,window.devicePixelRatio||1);
    if(w!==stage.clientWidth||h!==stage.clientHeight||ratio!==dpr) {
      w=stage.clientWidth;h=stage.clientHeight;dpr=ratio;
      canvas.width=w*dpr;canvas.height=h*dpr;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.imageSmoothingQuality='high';
      OD.space(el('sky'),w,h,dpr);
    }
    paint();
  }
  function markers(cell,width) {
    const {side,type,p}=cell,{img,x,y,w:sw}=textures[side+type];
    ctx.save();
    local(ctx,p,width);
    ctx.scale(1/width,1/width);
    const k=width/sw,b=width*p.aspect;
    ctx.lineWidth=1;ctx.strokeStyle='#93b2d8ab';
    ctx.setLineDash([4,4]);
    ctx.strokeRect(-x*k,-y*k,img.width*k,img.height*k);
    ctx.setLineDash([]);ctx.strokeStyle='#e2c99a99';
    ctx.strokeRect(0,0,width,b);
    ctx.beginPath();ctx.moveTo(width/2-7,b/2);ctx.lineTo(width/2+7,b/2);
    ctx.strokeStyle='#071420';ctx.lineWidth=3;
    ctx.moveTo(width/2,b/2-7);ctx.lineTo(width/2,b/2+7);ctx.stroke();
    ctx.lineWidth=1;ctx.strokeStyle='#ffe195';ctx.stroke();
    ctx.strokeStyle='#68ffdc';ctx.fillStyle='#68ffdc';
    for(const j of p.jets) {
      ctx.save();ctx.translate(j.x*width,j.y*b);ctx.rotate(j.angle);
      const l=Math.max(9,Math.min(54,p.length*width*j.power*.55));
      ctx.beginPath();ctx.arc(0,0,Math.max(1.6,j.width*width*.5),0,2*Math.PI);ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(l,0);ctx.stroke();
      ctx.beginPath();ctx.moveTo(l,0);ctx.lineTo(l-4,-2);ctx.lineTo(l-4,2);ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  function paint() {
    ctx.clearRect(0,0,w,h);
    const cw=w/columns,ch=h/rows,diagnose=el('diagnose').checked;
    const portrait=innerWidth<=innerHeight;
    const px=portrait?27:innerHeight<=450?130:140;
    const py=portrait?(innerHeight<=590?170:205):innerHeight<=450?27:innerHeight<=650?76:113;
    const boardUnit=Math.max(1,Math.min(innerWidth-2*px,innerHeight-2*py)/OD.size);
    const compact=cw<380;
    let state='';
    for(let i=0;i<cells.length;i++) {
      const cell=cells[i],{type,side,p,style,track}=cell,pose=sample(cell);
      const sign=side==='red'?1:-1;
      const thrust=OD.engines.power(pose);
      if(!i) {
        const rise=time<(track.start+track.end)/2;
        state=!thrust?'IDLE':thrust>.92?'CRUISE':rise?(thrust<.16?'IGNITION':'ACCELERATION'):(thrust<.16?'SHUTDOWN':'DECELERATION');
      }
      ctx.save();ctx.translate(i%columns*cw,Math.floor(i/columns)*ch);
      ctx.beginPath();ctx.rect(0,0,cw,ch);ctx.clip();
      ctx.strokeStyle='#91b3da3d';ctx.lineWidth=1;ctx.strokeRect(.5,.5,cw,ch);
      const top=compact?23:33,available=ch-top;
      const wing=type==='airwing',turn=['turn','spin'].includes(mode);
      const travel=mode==='pass'||mode==='turn';
      const span=page==='compare'?.85:p.length*(page==='styles'?1.26:styles[style].length);
      const tex=textures[side+type];
      const extent=diagnose?Math.max(p.aspect,tex.img.height/tex.w):p.aspect;
      const margin=diagnose?2*Math.max(tex.x,tex.img.width-tex.w-tex.x)/tex.w:0;
      const frameWidth=cw*(travel?.68:.91);
      const maxWidth=Math.min(frameWidth/(1+Math.max(span,margin)),available*.85/(turn?1.42:extent));
      const width=fit?(page==='fleet'?Math.min(frameWidth/1.72,available*(turn?.59:2.05))*size(type):maxWidth):boardUnit*el('zoom').value*size(type);
      const progress=travel?pose.x*sign/(mode==='turn'?Math.cos(-.64):3):.5;
      // Track the ship with a following camera, leaving part of its travel visible.
      const offset=sign*(mode==='spin'||diagnose?0:span*.45*width);
      const dx=travel?sign*(progress-.5)*Math.max(0,cw-width*(1+span)-30)*.85:0;
      const dy=travel?(pose.y+(mode==='turn'?sign*.3:0))*available*.23:0;
      ctx.save();
      ctx.translate(cw/2+offset+dx+panX,top+available/2+dy+panY);
      ctx.rotate(pose.angle);
      ctx.globalAlpha=pose.alpha??1;
      if(style==='v0.4.3') legacy(pose,width);
      else OD.plasma.draw(ctx,pose,width,time,style);
      OD.fleet.draw(ctx,textures,cell,0,0,width);
      ctx.globalAlpha=1;
      if(diagnose) markers(cell,width);
      ctx.restore();
      ctx.font=(compact?'11':'13')+'px system-ui';
      ctx.fillStyle=color[side];
      const label=name(type);
      ctx.fillText(label,compact?9:17,top-8);
      ctx.textAlign='right';ctx.fillStyle='#bccde2';
      ctx.font=(compact?'10':'12')+'px Menlo,monospace';
      const info=diagnose?p.jets.length+' сопл.':style;
      if(cw>ctx.measureText(info).width+label.length*8+32) ctx.fillText(info,cw-16,top-8);
      ctx.restore();
    }
    el('status').textContent=(cells.length>2&&mode!=='cruise'&&mode!=='idle'?'ЦИКЛ':state)+'  ·  '+(playing?'▶':'Ⅱ');
    el('seek').value=1000*time/period;
    el('clock').value=(time/1000).toFixed(2)+' с';
    schedule();
  }
  function schedule() {
    if(playing&&!document.hidden&&mode!=='idle'&&request===null) request=requestAnimationFrame(tick);
  }
  function tick(now) {
    request=null;
    if(!playing||document.hidden||mode==='idle') return;
    if(previous!==null) time=(time+Math.min(OD.battleVisual.maxFrameMs,now-previous)*el('rate').value)%period;
    previous=now;paint();
  }
  function toggle() {
    playing=!playing;previous=null;
    el('play').textContent=playing?'Ⅱ':'▶';
    el('play').setAttribute('aria-label',playing?'Пауза':'Продолжить');
    paint();
  }
  el('play').onclick=toggle;
  el('seek').oninput=()=>{if(playing) toggle();time=el('seek').value/1000*period;paint();};
  for(const id of ['side','type','mode','style','diagnose']) el(id).onchange=()=>{
    if(id==='mode'||id==='type') {time=0;previous=null;}
    rebuild();
  };
  document.querySelector('nav').onclick=e=>{
    if(e.target.value) {page=e.target.value;resetView();}
  };
  el('zoom').oninput=()=>{fit=false;rebuild();};
  el('stops').onclick=e=>{
    if(!e.target.value) return;
    if(e.target.value==='0') return resetView();
    el('zoom').value=e.target.value;el('zoom').oninput();
  };
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX-panX,y:e.clientY-panY};
  };
  canvas.onpointermove=e=>{
    if(drag?.id===e.pointerId) {panX=e.clientX-drag.x;panY=e.clientY-drag.y;paint();}
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.ondblclick=resetView;
  document.addEventListener('keydown',e=>{
    if(e.code==='Space'&&e.target===document.body) {e.preventDefault();toggle();}
  });
  document.addEventListener('visibilitychange',()=>{
    previous=null;
    if(document.hidden) {cancelAnimationFrame(request);request=null;}
    else schedule();
  });
  window.addEventListener('resize',rebuild);
  new ResizeObserver(resize).observe(stage);
  rebuild();
})().catch(error=>{document.getElementById('status').textContent='Ошибка загрузки';console.error(error);});
