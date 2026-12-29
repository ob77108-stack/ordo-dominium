'use strict';
// Each exercise owns a fresh editor. The only battle evaluator is Game.resolveBattle.
OD.academyLessons=(()=>{
  const lessons=[
    ['Знакомство с флотом','В каждой строке показан один класс в цветах обоих флотов. Корабли расположены от лёгких к тяжёлым. Авиакрыло участвует в одном раунде. Изображения кораблей в справочнике приведены не в едином масштабе.','Найдите корабль, который может поднять авиакрыло.'],
    ['Развёртывание','У каждого флота 16 кораблей. Это восемь корветов, по два фрегата, крейсера и линейных крейсера, один линкор и один авианосец. Красные занимают столбцы A и B, Синие — I и J. До подтверждения обоих построений противник не видит ваш флот.','Поставьте два корвета в разные свободные клетки Красных. Чтобы вернуть корвет в резерв, нажмите на него.'],
    ['Маневрирование','Корвет перемещается на одну свободную клетку влево или вправо. На соседней диагонали он атакует противника или поддерживает союзника. Движение по вертикали запрещено. Правила остальных классов приведены в справочнике.','Выберите корвет D5 и отдайте ему любой допустимый приказ. При повторе попробуйте другой вариант.'],
    ['Командование','На раунд даются три инициативы. Каждый новый приказ получает следующий номер. При смене цели прежний приказ заменяется. Для отмены дважды выберите корабль и нажмите «Отменить приказ». Инициатива снова доступна, а номер остаётся использованным.','Используйте все три инициативы. Например, выдвиньте фрегаты B1 и B2 и линейный крейсер B5.'],
    ['Огневой контакт','Сначала сравнивается число участников, при равенстве — число кораблей каждого класса от тяжёлых к лёгким. При полном равенстве гибнут обе группы. Победитель теряет по одному участнику за каждого врага, пока не останется один. Сначала гибнут лёгкие, при равном классе — пришедшие на помощь или в атаку, затем защитник.','Займите I5 с численным перевесом. Выживший защитник сохраняет клетку. Иначе право входа получает самый лёгкий выживший претендент. Среди равных внешних участников и для потери, и для входа первым выбирается тот, чей приказ отдан раньше.'],
    ['Взаимная поддержка','Поддержка защищает неподвижного союзника. Корабль остаётся на месте и сначала обороняет свою клетку. Он помогает союзнику, только если сам выжил. Цепочки разрешены, замыкать их в круг нельзя. Полученная поддержка дальше не передаётся.','Синие атакуют B5 с I5. Поддержите защитника B5 и сохраните его. Проверьте диагонали корветов.'],
    ['Палубная авиация','Авианосец может один раз за партию отправить крыло на любую клетку. Вылет стоит одну инициативу. Авиакрыло после вылета действует даже при гибели носителя. Оно легче любого корабля и исчезает в конце раунда.','Атакуйте I5 кораблём и направьте туда же крыло с B8. Добейтесь занятия клетки кораблём.'],
    ['WEGO','Флоты планируют действия скрытно. После подтверждения оба плана исполняются одновременно. Перемещение и атака направлены на клетки. Пересечение маршрутов само по себе не вызывает боя.','Синие атакуют с I5 клетку B5. Выведите из неё линейный крейсер и сохраните его.'],
    ['DOMINIUM','Когда после раунда у каждого флота остаётся от одного до трёх кораблей, активируется центральный сектор DOMINIUM (E5, E6, F5 и F6). Контроль определяется числом кораблей, затем их классами. Авиакрылья не учитываются. Равенство сбрасывает серию. Два удержания подряд дают победу. Первое возможно уже при активации.','Красные удержали центр один раз. Синие идут с F3 на F5. Сохраните перевес в золотой рамке и победите.'],
    ['Победа и ничья','Уничтожение одного флота даёт победу другому. Гибель обоих означает ничью. Затем проверяется второе подряд удержание DOMINIUM. Последнее условие ничьей — троекратное повторение позиции, даже не подряд. Учитываются корабли, их клетки, расход крыльев и состояние DOMINIUM.','Позиция уже возникала дважды. Синие выжидают. Добейтесь ничьей повторением. Можно подтвердить пустой план.'],
    ['Учебное сражение','Вы командуете Красными в самостоятельной партии против Лейтенанта. Соперник планирует независимо, без доступа к вашим скрытым приказам. На поле показан пример расстановки.','Разверните свой флот и доведите партию до результата. Можно вернуться к занятиям или начать заново.']
  ];
  const at=(g,key)=>OD.board.shipAt(g.ships,OD.command.point(key));
  function issue(g,orders) {
    for(const [a,b] of orders)
      if(!g.order(at(g,a),OD.command.point(b))) throw Error('Invalid exercise '+a+' → '+b);
  }
  function resolve(g,blue=[]) {
    g.confirm();g.accept();
    issue(g,blue);
    g.confirm();
    if(!g.resolveBattle()) throw Error('Invalid exercise receipt');
    return g.startVisual();
  }
  function prior(g,red=[],blue=[]) {
    issue(g,red);
    const player=resolve(g,blue);
    for(let ms=0;!player.finished;ms+=OD.battleVisual.maxFrameMs) player.advance(ms);
    g.finishVisual();
    if(!g.nextRound()) throw Error('Unexpected final exercise position');
  }
  // The full deployment and DOMINIUM replay are the positions in skirmish.test.cjs.
  function create(id) {
    const g=new OD.Game();
    if(id<=2) return g;
    for(const x of [0,9]) {
      let i=0;
      for(const [type,n] of Object.entries(g.roster)) for(let j=0;j<n;j++,i++)
        g.place(type,{x:i<8?x:x===0?1:8,y:i%8});
      g.confirm();if(!x)g.accept();
    }
    function arrange(cell) {
      g.confirmed=Object.freeze(g.ships.map((h,i)=>Object.freeze({...h,...OD.command.point(cell(h,i))})));
    }
    if(id===3||id===5) {
      const shifts=id===3?{A4:'D5',A6:'C4',J1:'E4'}:{B7:'G7'};
      arrange(h=>shifts[OD.board.label(h)]||OD.board.label(h));
    }
    if(id===9) {
      const pairs=[...Array.from({length:8},(_,i)=>['A'+(i+1),'B'+(i+2)]),
        ['C1','E2'],['C3','E4'],['G1','H2'],['G3','H4'],['G9','H9'],
        ['E5','F3'],['D6','G6'],['D8','E8']];
      arrange((h,i)=>pairs[i%16][Number(h.side==='blue')]);
      for(const i of [0,6]) prior(g,pairs.slice(i,i+3),pairs.slice(i+3,i+6).map(([a,b])=>[b,a]));
      prior(g,[pairs[12]]);
    }
    if(id===10) {prior(g);prior(g);}
    return g;
  }
  function check(id,g) {
    const orders=[...g.plans.orders.values()],wing=g.plans.wing;
    const goal=o=>o&&OD.board.label(o.to);
    const strikes=orders.filter(o=>goal(o)==='I5'&&o.kind==='ATTACK').length;
    const defended=at(g,'B5')?.id;
    const condition={
      2:g.ships.length===2,3:g.plans.has(OD.command.point('D5')),
      4:g.initiatives===3,5:strikes+Number(goal(wing)==='I5')>=2,
      6:orders.some(o=>o.kind==='SUPPORT'&&o.targetId===defended),
      7:strikes>0&&goal(wing)==='I5',8:['MOVE','ATTACK'].includes(g.plans.orders.get('B5')?.kind),
      9:true,10:true
    }[id];
    if(!condition) return {retry:true,ok:false};
    if(id<5)return {ok:true};
    const player=resolve(g,id===9?[['F3','F5']]:[6,8].includes(id)?[['I5','B5']]:[]);
    const ok=id===9?g.result.outcome.reason==='DOMINIUM'&&g.result.outcome.winner==='red':
      id===10?g.result.outcome.reason==='threefold':
      id===6?at(g,'B5')?.id===defended:
      id===8?g.ships.some(h=>h.id===defended&&OD.board.label(h)!=='B5'):at(g,'I5')?.side==='red';
    return {player,ok};
  }
  return {lessons,create,check};
})();

OD.academy=(textures,menu,home,train)=>{
  const {lessons,create,check}=OD.academyLessons;
  const el=id=>document.getElementById(id);
  const dialog=el('academy'),catalog=el('curriculum'),board=el('studyBoard'),hangar=el('hangar');
  const controls=el('commandMenu'),toggle=el('audioToggle'),audio=el('audioPanel');
  const feedback=el('studyFeedback'),checkButton=el('studyCheck'),cam=new OD.Camera();
  const number=i=>String(i).padStart(2,'0');
  let id,g,selected,animation,locked;
  function message(text,kind='') {
    feedback.textContent=text;
    feedback.dataset.result=kind;
  }
  function draw() {
    if(!g||board.hidden||!dialog.open) return;
    const w=board.clientWidth,dpr=window.devicePixelRatio||1;
    if(!w) return;
    if(cam.w!==w||board.width!==Math.round(w*dpr)) {
      cam.resize(w,w,23,23);
      board.width=board.height=Math.round(w*dpr);
    }
    const ctx=board.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const targets=selected?[...g.targetsFor(selected),...g.targetsFor(selected,true)]:[];
    OD.render(ctx,cam,textures,g,selected,g.plans,targets);
  }
  function select(ship) {
    selected=ship;
    if(ship) OD.audio.cue('select');
    message((ship?OD.classes[ship.type].name+' '+OD.board.label(ship)+' · ':'')+'Инициативы '+g.initiatives+' / 3');
    draw();
  }
  board.onclick=e=>{
    if(locked||id===11||menu.close()) return;
    const r=board.getBoundingClientRect();
    const p=cam.world({x:e.clientX-r.left,y:e.clientY-r.top});
    const cell=OD.board.cell(p.x,p.y);
    if(!cell) return;
    const ship=OD.board.shipAt(g.ships,cell);
    if(id===2) {
      if(ship) g.remove(ship);
      else if(g.ships.length>=2||!g.place('corvette',cell))
        return message('Выберите свободную клетку A или B. Можно вернуть один из двух кораблей.','no');
      OD.audio.cue('order');
      message('На поле '+g.ships.length+' / 2');
      return draw();
    }
    if(selected) return menu.open(g,selected,cell,select);
    if(ship?.side==='red') select(ship);
    else message('Сначала выберите красный корабль.','no');
  };
  const roles=[
    'Ход по горизонтали на одну. Бой и поддержка по диагонали.',
    'Прыжок на две клетки по одной оси и одну по другой, через препятствия.',
    'По диагонали до первой преграды.',
    'По горизонтали и вертикали до первой преграды.',
    'Все восемь направлений на любую дальность до преграды.',
    'Одна соседняя клетка в любом направлении. Один вылет за партию.',
    'Усиление на один раунд в любой клетке.'
  ];
  [...Object.keys(OD.classes),'airwing'].forEach((type,i)=>{
    const row=document.createElement('button');
    row.dataset.hull=type;
    const name=OD.classes[type]?.name||'Авиакрыло';
    for(const side of OD.sides) {
      const c=document.createElement('canvas');
      c.width=240;c.height=100;
      OD.fleet.draw(c.getContext('2d'),textures,{type,side},120,50,type==='airwing'?120:204);
      c.setAttribute('aria-label',OD.names[side]);
      row.append(c);
    }
    const text=document.createElement('span');
    text.textContent=name;
    const detail=document.createElement('small');
    detail.textContent=roles[i];
    text.append(detail);
    row.append(text);
    row.onclick=()=>{
      if(locked) return;
      if(type==='carrier') result(true);
      else message(name+' · '+roles[i]+' Попробуйте ещё раз.','no');
    };
    hangar.append(row);
  });
  const won=['','Верно. Авианосец сохраняет ход даже после вылета.','Оба корвета в зоне развёртывания.',
    'Приказ корвета допустим.','Все три инициативы распределены.','Перевес получен. Клетка I5 занята.',
    'Защитник B5 выжил благодаря поддержке.','Крыло выполнило задачу. На I5 остался корабль.',
    'Корабль отошёл. Противник атаковал назначенную клетку.','Центр удержан дважды. Победа Красных.',
    'Третье появление позиции. Ничья.'];
  function result(ok) {
    locked=true;
    message(ok?won[id]:id===9?'Удержание прервано. Введите второй корпус в центр.':
      id===10?'Позиция изменилась. Попробуйте сохранить её без приказов.':'Цель не достигнута. Изучите итог и повторите задание.',ok?'yes':'no');
    OD.audio.cue(ok?'confirm':'ui');
    checkButton.disabled=false;
    checkButton.textContent=ok?'Следующая дисциплина':'Попробовать снова';
    checkButton.onclick=()=>open(ok?id+1:id);
    checkButton.hidden=false;
    feedback.scrollIntoView({block:'nearest'});
  }
  function submit() {
    if(locked) return;
    if(id===11) {close();train();return;}
    menu.close();selected=null;
    const {ok,player,retry}=check(id,g);
    if(retry) {
      draw();
      return message('Задача ещё не выполнена. Проверьте цель и измените план.','no');
    }
    locked=true;
    checkButton.disabled=true;
    if(!player) {draw();return result(ok);}
    OD.audio.cue('wego');
    message('WEGO · Исполнение приказов');
    board.scrollIntoView({block:'nearest'});
    function tick(now) {
      const before=player.elapsed;
      player.advance(now);
      OD.audio.battleStep(player,before);
      if(!player.finished) {
        draw();
        animation=requestAnimationFrame(tick);
      } else {
        g.finishVisual();
        draw();result(ok);
      }
    }
    tick(performance.now());
  }
  function clear() {
    cancelAnimationFrame(animation);
    menu.close();selected=null;locked=false;
    g?.dispose();g=null;
    audio.hidden=true;toggle.setAttribute('aria-expanded','false');
    message('');
  }
  function close() {
    clear();
    document.body.append(controls,toggle,audio);
    dialog.close();
  }
  function open(n=0) {
    clear();id=n;
    dialog.append(controls,toggle,audio);
    catalog.hidden=!!id;
    el('lesson').hidden=!id;
    el('studyTitle').textContent=id?lessons[id-1][0]:'Академия флота';
    el('studyNumber').textContent=id?'Занятие '+number(id)+' / 11':'ORDO DOMINIUM';
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    el('studyContent').scrollTop=0;
    el('studyView').scrollTop=0;
    dialog.querySelector('.brief').scrollTop=0;
    if(!id) {catalog.firstChild.focus({preventScroll:true});return;}
    g=create(id);
    hangar.hidden=id!==1;board.hidden=id===1;
    el('theory').textContent=lessons[id-1][1];
    el('objective').textContent=lessons[id-1][2];
    el('studyHint').textContent=id===1?'Выберите строку в справочнике.':
      id===2?'Столбцы A и B выделены цветом.':id===11?'Красные · Лейтенант':
      'Выберите красный корабль, затем цель и действие. Нажмите на поле для закрытия меню.';
    checkButton.hidden=id===1;checkButton.disabled=false;
    checkButton.textContent=id===11?'Начать сражение':id>=5?'В бой!':'Проверить';
    checkButton.onclick=submit;
    if(id>2&&id<11) message('Инициативы 0 / 3');
    draw();
  }
  new ResizeObserver(draw).observe(board);
  lessons.forEach(([title],i)=>{
    const btn=document.createElement('button');
    btn.dataset.lesson=i+1;
    const index=document.createElement('span');
    index.textContent=number(i+1);
    btn.append(index,title);
    btn.onclick=()=>open(i+1);
    catalog.append(btn);
  });
  el('studyAgain').onclick=()=>open(id);
  el('studyList').onclick=()=>open();
  el('studyHome').onclick=()=>{close();home();};
  dialog.oncancel=e=>{
    e.preventDefault();
    if(!audio.hidden) {toggle.click();return;}
    if(menu.close())return;
    if(id)open();else el('studyHome').click();
  };
  return {open};
};
