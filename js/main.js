'use strict';
(async ()=>{
  if(!getComputedStyle(document.body).getPropertyValue('--px'))
    throw Error('Не применены стили css/main.css');
  const canvas=document.getElementById('board'), ctx=canvas.getContext('2d');
  const camera=new OD.Camera();
  let game=['#demo','#inertia'].includes(location.hash)
    ? new OD.Demo(location.hash==='#inertia') : new OD.Game();
  const textures=await OD.fleet.load();
  OD.plasma.prepare(['BALANCED']);
  let ui=OD.ui(textures,game,camera);
  OD.audio.bind();
  const output=document.getElementById('selection');
  let plans=game.plans || new OD.Plans();
  const menu=OD.commandMenu(camera,showSelection);
  let cell=null, chosen=null, targets=[];
  const handover=document.getElementById('handover');
  const advance=document.getElementById('advance');
  const proceed=document.getElementById('continue');
  let player=null,animation=null;
  let reveal=null,sectorAlpha=1;
  function paint() {
    ui.syncView();
    try {
      OD.render(ctx,camera,textures,game,cell,plans,targets,sectorAlpha);
    } catch(error) {
      if(!player) throw error;
      // Reset any unbalanced Canvas state before drawing the final receipt.
      canvas.width=canvas.width;
      const dpr=window.devicePixelRatio || 1;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      finish(error);
      return;
    }
    document.getElementById('zoom').textContent=Math.round(100*camera.zoom)+'%';
  }
  function finish(error=null) {
    if(!player) return;
    cancelAnimationFrame(animation);
    animation=null;
    completeVisual(error);
    ui.refresh();
    paint();
  }
  function completeVisual(error=null) {
    const activated=game.finishVisual(error,player);
    player=null;
    if(game.state==='GAME_ENDED') OD.audio.cue(game.result.outcome.winner==='draw'?'dominium':
      !game.humanSide||game.result.outcome.winner===game.humanSide?'win':'lose');
    if(activated) {
      OD.audio.cue('dominium');
      sectorAlpha=0;
      reveal={start:performance.now()};
      schedule(reveal);
    }
  }
  function schedule(active) {
    animation=requestAnimationFrame(now=>tick(now,active));
  }
  function tick(now,active) {
    if(active===reveal) {
      const t=Math.max(0,Math.min(1,(now-reveal.start)/750));
      sectorAlpha=t*t*(3-2*t);
      paint();
      if(t<1) schedule(active);
      else reveal=null;
      return;
    }
    if(player!==active) return;
    try {
      if(document.hidden) player.suspend();
      else {
        const before=player.elapsed;
        if(player.advance(now)) ui.refresh();
        OD.audio.battleStep(player,before);
        if(player.finished) return finish();
        paint();
      }
      if(player===active) schedule(active);
    } catch(error) {finish(error);}
  }
  document.addEventListener('visibilitychange',()=>player?.suspend());

  function choose(type,ship=null) {
    if(type||ship) OD.audio.cue('select');
    chosen=type;
    cell=ship;
    for(const row of document.querySelectorAll('[data-type]'))
      row.classList.toggle('chosen',row.dataset.type===type);
    output.textContent=type ? OD.classes[type].name+' · Выберите клетку' :
      ship ? OD.classes[ship.type].name+' · Переместить или нажать ещё раз для возврата' : '';
    paint();
  }
  function refreshReserve(type) {
    ui.refresh();
    choose(type && game.remaining(type)>0 ? type : null);
  }
  function deploy(next) {
    if(!next) return choose(null);
    const target=OD.board.shipAt(game.ships,next);
    if(!chosen && !cell) return choose(null,target || null);
    const changed=cell && target===cell ? game.remove(cell) :
      game.place(chosen || cell.type,next,cell);
    if(!changed) {
      output.textContent=target?'Клетка занята':'Выберите клетку в своей зоне';
      return;
    }
    OD.audio.cue('order');
    refreshReserve(chosen);
  }
  function showSelection(next) {
    const ship=next&&OD.board.shipAt(game.ships,next);
    cell=next;
    targets=[];
    output.textContent=cell?OD.board.label(cell)+(ship?' · '+OD.classes[ship.type].name:''):'';
    if(game.commander&&ship) {
      targets=[...game.targetsFor(ship),...game.targetsFor(ship,true)];
      const order=plans.orders.get(OD.board.label(ship));
      if(order) output.textContent+=' · №'+order.sequence+' → '+OD.board.label(order.to);
      if(ship.type==='carrier') {
        output.textContent+=plans.wing?' · Авиакрыло → '+OD.board.label(plans.wing.to):
          game.canPlanWing(ship)?' · Авиакрыло доступно на всём поле':' · Авиакрыло израсходовано';
      }
      const editable=order||(plans.wing&&ship.type==='carrier');
      output.textContent+=editable?' · Повтор — меню приказов':' · Укажите цель';
    }
    paint();
  }
  function select(next) {
    if(game.state==='WAITING'||game.result || game.handingOver || game.state==='WEGO_READY') return;
    if(game.side) return deploy(next);
    if(game.commander) {
      if(cell&&next) return menu.open(game,cell,next);
      const ship=next&&OD.board.shipAt(game.ships,next);
      return showSelection(ship?.side===game.commander?ship:null);
    }
    const source=game.phase==='Планирование' && cell && OD.board.shipAt(game.ships,cell);
    if(source&&next) {
      plans.target(source,next);
      next=null;
    }
    showSelection(next);
  }
  window.addEventListener('keydown',e=>{
    if(document.getElementById('academy').open) return;
    if(e.key==='Escape'&&!menu.close()) select(null);
  });
  function resize() {
    menu.close();
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=window.devicePixelRatio || 1;
    canvas.width=w*dpr; canvas.height=h*dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const css=getComputedStyle(document.body);
    camera.resize(w,h,parseFloat(css.getPropertyValue('--px')),parseFloat(css.getPropertyValue('--py')));
    document.body.style.setProperty('--half',camera.base*5+'px');
    OD.space(document.getElementById('space'),w,h,dpr);
    paint();
  }
  const resetInput=OD.input(canvas,camera,paint,select,menu.close,document.getElementById('commandMenu'));
  if(game.state) {
    const cancelDrag=OD.reserveInput(camera,textures,type=>choose(chosen===type?null:type),
      (type,next)=>{
        if(game.side && game.place(type,next)) {
          refreshReserve(type);
        }
      });
    function transition() {
      bindActions();
      menu.close();
      cancelDrag();
      resetInput();
      targets=[];
      ui.refresh();
      choose(null);
    }
    handover.oncancel=e=>e.preventDefault();
    // A second tap can land on the newly revealed action in the same place.
    let lastAction=-Infinity;
    function repeated(event) {
      if(!event) return false;
      if(event.timeStamp-lastAction<350) return true;
      lastAction=event.timeStamp;
      return false;
    }
    function confirm(event) {
      if(advance.disabled || !game.ready || !camera.isOverview(true)) return;
      if(repeated(event)) return;
      game.confirm();
      OD.audio.cue('confirm');
      settle();
    }
    function settle() {
      if(game.computerError) {
        menu.close();
        fault.showModal();
        return;
      }
      if(game.state==='WEGO_READY'&&game.resolveBattle()) {
        OD.audio.cue('wego');
        try {
          player=game.startVisual();
          if(player.finished) completeVisual();
          else schedule(player);
        } catch(error) {
          completeVisual(error);
        }
      }
      transition();
      if(game.handingOver) handover.showModal();
    }
    function accept() {
      lastAction=-Infinity;
      game.accept();
      transition();
      handover.close();
    }
    function bindActions() {
      const session=game,round=game.round,state=game.state,result=game.result;
      const current=()=>session===game&&game.round===round;
      advance.onclick=event=>{
        if(current()&&game.state===state) confirm(event);
      };
      document.getElementById('accept').onclick=()=>{
        if(current()&&game.state===state&&game.handingOver) accept();
      };
      proceed.onclick=!result?null:event=>{
        if(!current()||proceed.disabled||!camera.isOverview(true)||game.result!==result||repeated(event)) return;
        if(reveal) {
          cancelAnimationFrame(animation);
          reveal=null;
          sectorAlpha=1;
        }
        if(game.nextRound(result)) return transition();
        if(!training.hidden) return leaveTraining();
        const fresh=game.newGame(result);
        if(!fresh) return;
        game.dispose();
        showModes();
      };
    }
    const fault=document.getElementById('computerError');
    fault.oncancel=e=>e.preventDefault();
    document.getElementById('retry').onclick=()=>{
      fault.close();
      game.retryComputer();
    };
    document.getElementById('leave').onclick=()=>{
      fault.close();
      if(!training.hidden) return leaveTraining();
      game.dispose();
      showModes();
    };
    const training=document.getElementById('training');
    function start(next,practice=false) {
      cancelAnimationFrame(animation);
      animation=player=reveal=null;
      sectorAlpha=1;
      training.hidden=!practice;
      game.dispose();
      document.body.classList.remove('zoomed');
      game=next;
      game.onComputerChange=settle;
      plans=game.plans;
      ui=OD.ui(textures,game,camera);
      camera.home();
      lastAction=-Infinity;
      transition();
    }
    function train() {
      start(new OD.Game({computer:new OD.Computer('red','Cadet')}),true);
    }
    function leaveTraining() {
      start(new OD.Game());
      academy.open(11);
    }
    const academy=OD.academy(textures,menu,()=>showModes(),train);
    const showModes=OD.modes(start,()=>academy.open());
    document.getElementById('quitTraining').onclick=leaveTraining;
    document.getElementById('restartTraining').onclick=train;
    showModes();
  } else {
    advance.onclick=()=>game.advance(()=>{
      if(game.phase==='WEGO') plans.clear();
      ui.refresh();
      select(null);
    },paint);
  }
  window.addEventListener('resize',resize);
  resize();
  ui.refresh();
})().catch(error=>{
  window.reportStartupError(error.message);
  console.error(error);
});
