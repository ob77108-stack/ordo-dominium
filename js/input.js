'use strict';
OD.input = (canvas,camera,paint,select,dismiss=()=>false,overlay=null) => {
  let target=1, anchor, animation, tap;
  const pointers=new Map();
  function stop() {
    cancelAnimationFrame(animation);
    target=camera.zoom;
  }
  function step() {
    const delta=target-camera.zoom;
    const done=Math.abs(delta)<0.001;
    camera.transform(anchor,anchor,done?target:camera.zoom+delta*0.25);
    paint();
    if (!done) animation=requestAnimationFrame(step);
  }
  function home() {
    dismiss();
    camera.home(); stop(); tap=null; paint();
  }
  document.querySelector('#home').onclick=home;
  window.addEventListener('keydown',e=>{
    if(e.key==='Home') { e.preventDefault(); home(); }
  });
  const point=e=>({x:e.clientX,y:e.clientY});
  canvas.oncontextmenu=e=>e.preventDefault();
  function wheel(e) {
    e.preventDefault();
    dismiss();
    if(pointers.size) return;
    anchor=point(e);
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?camera.h:1);
    target=Math.min(OD.maxZoom,Math.max(1,target*Math.exp(-pixels*(e.ctrlKey?0.01:0.002))));
    cancelAnimationFrame(animation);
    animation=requestAnimationFrame(step);
  }
  canvas.addEventListener('wheel',wheel,{passive:false});
  for(const name of ['gesturestart','gesturechange','gestureend'])
    canvas.addEventListener(name,e=>e.preventDefault(),{passive:false});
  function gesture() {
    const [a,b]=pointers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0 && e.button!==2) return;
    stop();
    pointers.set(e.pointerId,point(e));
    for(const id of pointers.keys()) canvas.setPointerCapture(id);
    const closed=dismiss();
    tap=!closed && pointers.size===1 && e.button===0 ? point(e) : null;
  };
  if(overlay) {
    // A single touch belongs to the button. A second finger transfers both
    // pointers to the camera before the popup disappears.
    overlay.onpointerdown=e=>{
      if(e.button===2||pointers.size) return canvas.onpointerdown(e);
      if(e.pointerType==='touch') pointers.set(e.pointerId,point(e));
    };
    overlay.onpointerup=overlay.onpointercancel=e=>pointers.delete(e.pointerId);
    overlay.oncontextmenu=e=>e.preventDefault();
    overlay.addEventListener('wheel',e=>{
      if(overlay.scrollHeight<=overlay.clientHeight) wheel(e);
    },{passive:false});
  }
  canvas.onpointermove=e=>{
    const old=pointers.get(e.pointerId);
    if(!old) return;
    const before=pointers.size===2 && gesture();
    const next=point(e);
    pointers.set(e.pointerId,next);
    if(tap && Math.hypot(tap.x-next.x,tap.y-next.y)>6) tap=null;
    if(before) {
      const after=gesture();
      camera.transform(before,after,camera.zoom*after.d/before.d);
    } else if(e.pointerType==='mouse' && (e.buttons&2)) {
      tap=null;
      camera.transform(old,next,camera.zoom);
    } else return;
    paint();
  };
  canvas.onpointerup=e=>{
    if(!pointers.delete(e.pointerId)) return;
    if(tap && Math.hypot(tap.x-e.clientX,tap.y-e.clientY)<=6) {
      const {x,y}=camera.world(point(e));
      select(OD.board.cell(x,y));
    }
    tap=null;
  };
  canvas.onpointercancel=canvas.onlostpointercapture=e=>{
    if(pointers.delete(e.pointerId)) tap=null;
  };
  return ()=>{
    stop();
    tap=null;
    for(const id of pointers.keys()) {
      if(canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
    pointers.clear();
  };
};

// Reserve buttons use native clicks for taps and keyboard activation.
// A mouse drag creates only a transient sprite until the release is validated.
OD.reserveInput=(camera,textures,pick,drop)=>{
  let drag=null;
  function cancel() {
    drag?.sprite?.remove();
    drag=null;
  }
  for(const panel of document.querySelectorAll('aside')) {
    panel.onclick=e=>{
      const row=e.target.closest('[data-type]');
      if(row && !row.disabled && !document.body.classList.contains('zoomed')) pick(row.dataset.type);
    };
    panel.onpointerdown=e=>{
      const row=e.target.closest('[data-type]');
      if(!row || row.disabled || e.pointerType!=='mouse' || e.button!==0) return;
      row.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,type:row.dataset.type,side:panel.id};
    };
    panel.onpointermove=e=>{
      if(!drag || drag.id!==e.pointerId) return;
      if(!drag.sprite) {
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6) return;
        const sprite=drag.sprite=document.createElement('canvas');
        sprite.id='dragShip';
        sprite.width=256; sprite.height=160;
        sprite.style.width=OD.fleet.width(drag.type,camera.unit)+'px';
        OD.fleet.draw(sprite.getContext('2d'),textures,drag,128,80,256);
        document.body.append(sprite);
      }
      drag.sprite.style.left=e.clientX+'px';
      drag.sprite.style.top=e.clientY+'px';
    };
    panel.onpointerup=e=>{
      if(!drag || drag.id!==e.pointerId) return;
      const {sprite,type}=drag;
      cancel();
      if(!sprite) return;
      // Suppress the synthetic click following pointer capture, including invalid drops.
      const block=event=>event.stopPropagation();
      panel.addEventListener('click',block,{capture:true,once:true});
      setTimeout(()=>panel.removeEventListener('click',block,true),0);
      const {x,y}=camera.world({x:e.clientX,y:e.clientY});
      if(camera.isOverview(true)) drop(type,OD.board.cell(x,y));
    };
    panel.onpointercancel=panel.onlostpointercapture=cancel;
  }
  window.addEventListener('blur',cancel);
  window.addEventListener('wheel',cancel,{capture:true});
  return cancel;
};
