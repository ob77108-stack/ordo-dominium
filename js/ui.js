'use strict';
OD.ui = (textures,demo,camera)=>{
  function stack(side,type,count) {
    const canvas=document.createElement('canvas');
    canvas.width=240; canvas.height=90;
    canvas.title=OD.classes[type].name+' × '+count;
    canvas.setAttribute('aria-label',canvas.title);
    const ctx=canvas.getContext('2d');
    const width=210*Math.sqrt(OD.classes[type].scale/1.9);
    const sprite=canvas.cloneNode();
    const ink=sprite.getContext('2d');
    OD.fleet.draw(ink,textures,{side,type},120,45,width);
    ink.globalCompositeOperation='source-in';
    ink.fillStyle=side==='red'?'#f18a7e':'#8fc5ff';
    ink.fillRect(0,0,240,90);
    const step=Math.min(32,(230-width)/Math.max(count-1,1));
    ctx.shadowColor='#030812';
    ctx.shadowBlur=4;
    ctx.shadowOffsetX=side==='red'?4:-4;
    ctx.shadowOffsetY=3;
    for(let i=0;i<count;i++) {
      const offset=(count-1)/2-i;
      ctx.globalAlpha=1-.55*(count-1-i)/Math.max(1,count-1);
      ctx.drawImage(sprite,(side==='red'?1:-1)*offset*step,offset*(count===2?14:3));
    }
    return canvas;
  }
  function panel(side) {
    const el=document.getElementById(side);
    const fleet=(demo.visual?.fleet||demo.fleet||demo.ships).filter(s=>s.side===side);
    el.innerHTML='<h2>'+OD.names[side]+'</h2>';
    for(const lost of [false,true]) {
      const ships=fleet.filter(s=>!!s.lost===lost);
      const section=document.createElement('section');
      section.innerHTML='<h3>'+(lost?'Потери':'В строю')+'<b>'+ships.length+'</b></h3>';
      for(const [type,info] of Object.entries(OD.classes)) {
        const count=ships.filter(s=>s.type===type).length;
        if(!count) continue;
        const row=document.createElement('div');
        row.className='row';
        row.innerHTML='<span>'+info.name+'</span><b>'+count+'</b>';
        row.prepend(stack(side,type,count));
        section.append(row);
      }
      el.append(section);
    }
  }
  function reserve(side) {
    const el=document.getElementById(side);
    el.innerHTML='<h2>'+OD.names[side]+'</h2><section><h3>Осталось<b>'+(16-demo.ships.length)+'</b></h3></section>';
    for(const [type,info] of Object.entries(OD.classes)) {
      const count=demo.remaining(type);
      const row=document.createElement('button');
      row.className='row';
      row.dataset.type=type;
      row.disabled=!count;
      row.setAttribute('aria-label',info.name+' × '+count);
      row.innerHTML='<span>'+info.name+'</span><b>'+count+'</b>';
      row.prepend(stack(side,type,Math.max(1,count)));
      el.lastElementChild.append(row);
    }
  }
  let overview=true;
  const advance=document.getElementById('advance');
  const proceed=document.getElementById('continue');
  const initiative=document.getElementById('initiative');
  function syncView() {
    const side=demo.commander;
    const count=demo.initiatives;
    if(side) {
      const text='Инициативы  '+'■ '.repeat(count)+'□ '.repeat(3-count)+' '+count+'/3';
      if(initiative.textContent!==text) initiative.textContent=text;
      if(initiative.dataset.side!==side) initiative.dataset.side=side;
      initiative.hidden=false;
    } else {
      initiative.hidden=true;
      initiative.textContent='';
      delete initiative.dataset.side;
    }
    const next=camera.isOverview(overview);
    if(next!==overview) {
      overview=next;
      document.body.classList.toggle('zoomed',!overview);
    }
    const disabled=!overview || (demo.state ? !demo.ready : demo.phase==='WEGO');
    if(advance.disabled!==disabled) advance.disabled=disabled;
    const inactive=!overview||proceed.hidden;
    if(proceed.disabled!==inactive) proceed.disabled=inactive;
  }
  function refresh() {
    const label=document.getElementById('phase');
    document.body.classList.toggle('executing',demo.phase==='WEGO');
    document.body.classList.toggle('planning',demo.phase==='Планирование');
    if(!demo.state) {
      label.textContent=demo.phase;
      return OD.sides.forEach(panel);
    }
    document.body.classList.toggle('deploying',!!demo.side);
    const reviewing=demo.state==='BATTLE_RESULT';
    const ended=demo.state==='GAME_ENDED';
    proceed.hidden=!reviewing&&!ended;
    proceed.textContent=ended?'Новая партия':'Следующий раунд';
    advance.hidden=!demo.side && !demo.commander;
    document.querySelector('footer').hidden=advance.hidden&&proceed.hidden;
    let phase=demo.phase;
    if(demo.commander) {
      const fleet=demo.commander==='red'?'Красные':'Синие';
      phase='Планирование · '+fleet;
    }
    const sector=document.getElementById('dominium'),d=demo.visibleDominium;
    sector.hidden=!d;
    for(const side of OD.sides) {
      const pair=sector.querySelector('.'+side);
      const count=d?.holder===side?d.count:0;
      pair.setAttribute('aria-label',OD.names[side]+' · '+count+' из 2');
      for(let i=0;i<2;i++) pair.children[i].classList.toggle('filled',i<count);
    }
    if(demo.round&&!demo.handingOver) phase='Раунд '+demo.round+' · '+phase;
    label.textContent=phase;
    for(const side of OD.sides) {
      const el=document.getElementById(side);
      el.replaceChildren();
      el.hidden=!demo.result&&side!==demo.side;
      if(demo.result) panel(side);
    }
    if(demo.side) reserve(demo.side);
  }
  return {refresh,syncView};
};
