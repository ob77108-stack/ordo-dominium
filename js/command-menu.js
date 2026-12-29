'use strict';
// Screen-space placement. Prefer the area next to the target, keeping both
// cell centres, the overview controls and the selected fleet's status clear.
OD.commandMenuPosition=(camera,source,target,w,h,avoid)=>{
  const {w:W,h:H,unit:u}=camera;
  const centre=p=>({x:W/2+(p.x+.5-camera.x)*u,y:H/2+(p.y+.5-camera.y)*u});
  const goal=centre(target),origin=centre(source),gap=8;
  const offsets=(c,s,size,limit,edges)=>[c+u/2+gap,c-u/2-size-gap,c-size/2,
    s+u/2+gap,s-u/2-size-gap,gap,limit-size-gap,...edges]
    .map(v=>Math.max(gap,Math.min(v,limit-size-gap)));
  const xs=offsets(goal.x,origin.x,w,W,avoid.flatMap(r=>[r.left-w-gap,r.right+gap]));
  const ys=offsets(goal.y,origin.y,h,H,avoid.flatMap(r=>[r.top-h-gap,r.bottom+gap]));
  let best;
  for(const x of xs) for(const y of ys) {
    const distance=p=>Math.hypot(Math.max(0,x-p.x,p.x-x-w),Math.max(0,y-p.y,p.y-y-h));
    const collision=p=>distance(p)<Math.min(22,u/2)+3;
    const cost=Number(collision(goal))*1e6+Number(collision(origin))*1e5+
      avoid.filter(r=>x<r.right&&x+w>r.left&&y<r.bottom&&y+h>r.top).length*10000+
      Math.max(0,u/2-distance(goal))*4+Math.hypot(goal.x-x-w/2,goal.y-y-h/2);
    if(!best||cost<best.cost) best={x,y,cost};
  }
  return best;
};

OD.commandMenu=(camera,selectShip)=>{
  const menu=document.getElementById('commandMenu'),route=document.getElementById('route');
  const choices=document.getElementById('choices'),label=OD.board.label;
  const names={MOVE:'Перемещение',ATTACK:'Атака',SUPPORT:'Поддержка',AIR_WING:'Авиакрыло',
    CANCEL:'Отменить приказ',CANCEL_WING:'Отменить вылет',SELECT:'Выбрать корабль'};
  const errors={L2:'Все три инициативы использованы. Измените или отмените один из приказов',
    SUPPORT_CYCLE:'Поддержка образует цикл',SUPPORT_MOVING:'У союзника уже есть приказ на движение или атаку',
    TARGET:'Недопустимая цель для этого корабля',AIR_RESOURCE:'Авиакрыло израсходовано'};
  let current=null;
  function close() {
    if(!current) return false;
    current=null;
    menu.hidden=true;
    route.textContent='';
    choices.replaceChildren();
    return true;
  }
  document.getElementById('closeMenu').onclick=close;
  document.getElementById('tools').addEventListener('pointerdown',close);
  function place(source,target) {
    menu.hidden=false;
    menu.scrollTop=0;
    if(menu.closest("#academy")) return;
    const obstacles=[...document.querySelectorAll('#tools,footer button:not([hidden]),header,output')]
      .filter(el=>el.offsetWidth&&(!document.body.classList.contains('zoomed')||el.id==='tools'||el.tagName==='OUTPUT'))
      .map(el=>el.getBoundingClientRect());
    const pos=OD.commandMenuPosition(camera,source,target,menu.offsetWidth,menu.offsetHeight,obstacles);
    menu.style.left=pos.x+'px';
    menu.style.top=pos.y+'px';
  }
  function note(text) {
    const p=document.createElement('p');
    p.textContent=text;
    choices.append(p);
  }
  function button(kind,title,detail,apply) {
    const btn=document.createElement('button');
    btn.type='button';
    btn.dataset.action=kind;
    btn.textContent=title;
    if(OD.orderColors[kind]) btn.style.color=OD.orderColors[kind];
    if(detail) {
      const small=document.createElement('small');
      small.textContent=detail;
      btn.append(small);
    }
    const token=current;
    btn.onclick=()=>{
      if(current===token&&btn.isConnected) apply();
    };
    choices.append(btn);
  }

  function open(game,ship,to,onChoice=selectShip) {
    close();
    if(!game.commander||ship.side!==game.commander||!game.ships.includes(ship)) return;
    const ally=OD.board.shipAt(game.ships,to);
    const support=ally&&ally!==ship&&ally.side===ship.side;
    const hull=game.previewOrder(ship,to,!!support);
    const wing=ship.type==='carrier'?game.previewWing(ship,to):null;
    const self=ally===ship;
    const plans=game.plans,orders=[...plans.orders.values()],flight=plans.wing;
    const path=label(ship)+' → '+label(to);
    current={};
    route.textContent=self?label(ship)+' · '+OD.classes[ship.type].name:path;

    function commit(kind) {
      close();
      // A stale warning can never authorize a different set of cancellations.
      if(game.commander!==ship.side||!game.ships.includes(ship)||plans.wing!==flight||
        orders.length!==plans.orders.size||orders.some(o=>plans.orders.get(label(o))!==o)) return;
      if(kind==='CANCEL_WING') game.cancelWing();
      else if(kind==='AIR_WING') game.orderWing(ship,to);
      else game.order(ship,to,kind==='SUPPORT');
      OD.audio.cue('order');
      onChoice(null);
    }
    function warn(choice) {
      choices.replaceChildren();
      route.textContent='Изменение приказа';
      note(names[choice.kind]+' · '+path);
      if(choice.prior) note('Замена №'+choice.prior.sequence+' → '+label(choice.prior.to));
      note(choice.drops.length===1?'Будет снят приказ поддержки':'Будут сняты приказы поддержки');
      for(const key of choice.drops) {
        const o=plans.orders.get(key);
        note('№'+o.sequence+'  '+key+' → '+label(o.to));
      }
      note('Инициативы  '+game.initiatives+'/3 → '+choice.after+'/3');
      button('BACK','Отмена','',close);
      button('CONFIRM','Подтвердить','',()=>commit(choice.kind));
      place(ship,to);
    }
    function add(choice) {
      const {kind,prior,same,drops,after}=choice;
      const details=[];
      if(prior) {
        const action=kind.startsWith('CANCEL')?'':same?'Без изменений · ':'Замена ';
        details.push(action+'№'+prior.sequence+' → '+label(prior.to));
      }
      if(self&&kind==='AIR_WING') details.push('Цель '+label(to));
      if(drops.length) details.push('Снятие поддержек — '+drops.length);
      if(!same) details.push(game.initiatives+'/3 → '+after+'/3');
      button(kind,names[kind],details.join(' · '),()=>drops.length?warn(choice):commit(kind));
    }
    if(!hull.error&&(!self||hull.prior)) add(hull);
    if(wing&&!wing.error) add(wing);
    if(self&&flight&&wing) add({kind:'CANCEL_WING',prior:flight,drops:[],after:game.initiatives-1});
    if(support) button('SELECT',names.SELECT,OD.classes[ally.type].name,()=>{close();onChoice(ally);});
    if(hull.error&&hull.error!=='TARGET') note(errors[hull.error]);
    if(wing?.error==='L2'&&hull.error!=='L2') note('Авиакрыло · '+errors.L2);
    if(!choices.childElementCount) {
      if(self) {close();onChoice(null);return;}
      note(errors.TARGET+(wing?.error==='AIR_RESOURCE'?'. '+errors.AIR_RESOURCE:''));
    }
    place(ship,to);
  }
  return {open,close};
};
