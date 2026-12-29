'use strict';
const Lab=(()=>{
  const C=OD.command, {bySide,sides,point}=C, {label}=OD.board;
  const other=s=>s==='red'?'blue':'red';
  const relative=(side,p)=>10*(side==='red'?p.x:9-p.x)+p.y;
  function rng(seed) {
    let n=seed>>>0;
    return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};
  }
  function shuffle(list,random) {
    for(let i=list.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [list[i],list[j]]=[list[j],list[i]];
    }
    return list;
  }
  function freeze(o) {
    if(o&&typeof o==='object') {
      Object.values(o).forEach(freeze);
      Object.freeze(o);
    }
    return o;
  }
  // Trusted boundary. No raw session, placement indices, plans or reservation flags.
  function briefing(side) {
    if(!sides.includes(side)) throw Error('side');
    return freeze({phase:'DEPLOYMENT',side});
  }
  function observe(boundary,side) {
    briefing(side);
    const {round,hulls,board,spent,dominium,history}=boundary;
    const {active,holder,count}=dominium;
    const view={phase:'COMMAND',side,round,
      hulls:hulls.map(({id,type,side,alive})=>({id,type,side,alive})).sort(C.byId),
      board:board.map(({id,cell})=>({id,cell})).sort(C.byId),
      spent:bySide(s=>spent[s]),dominium:{active,holder,count},
      history:history.map(([key,n])=>[key,n])};
    return freeze(JSON.parse(JSON.stringify(view)));
  }
  function live(b) {
    const cells=new Map(b.board.map(h=>[h.id,h.cell]));
    return b.hulls.filter(h=>h.alive).map(h=>({...h,at:cells.get(h.id),...point(cells.get(h.id))}));
  }
  // Issue public IDs by type and initial square at reveal. Never renumber after a WEGO.
  function reveal(fleets,spent=bySide(()=>false)) {
    const hulls=[],board=[];
    for(const side of sides) {
      for(const [type,n] of Object.entries(C.roster)) {
        const list=fleets[side].filter(h=>h.type===type).sort((a,b)=>relative(side,a)-relative(side,b));
        if(list.length>n) throw Error(type);
        for(let i=0;i<n;i++) {
          const id=side+':'+type+i;
          hulls.push({id,type,side,alive:!!list[i]});
          if(list[i]) board.push({id,cell:label(list[i])});
        }
      }
      if(hulls.filter(h=>h.side===side&&h.alive).length!==fleets[side].length) throw Error('roster');
    }
    const active=sides.every(s=>fleets[s].length<=3);
    const holder=active?C.sector(live({board,hulls})).control:null;
    return {round:1,hulls,board,spent,history:[],dominium:{active,holder,count:Number(!!holder)}};
  }
  function advance(r) {
    if(r.outcome.next!=='COMMAND') throw Error('END');
    const {hulls,board,history,dominium}=r;
    return {round:Number(r.wegoId)+1,hulls,board,history,dominium,spent:bySide(s=>r.wings[s].spent)};
  }
  function deploy({side,phase},seed,tries=16) {
    if(phase!=='DEPLOYMENT') throw Error('phase');
    const random=rng(seed),d=new OD.Deployment();
    if(side==='blue') d.state='DEPLOYMENT_BLUE';
    const types=Object.entries(C.roster).flatMap(([k,n])=>Array(n).fill(k));
    const slots=Array.from({length:20},(_,i)=>({x:side==='red'?i%2:9-i%2,y:Math.floor(i/2)}));
    const pool=[];
    for(let i=0;i<tries;i++) {
      d.draft=[];
      shuffle(slots,random);
      types.forEach((type,j)=>d.place(type,slots[j]));
      if(!d.ready) throw Error('deployment');
      const ships=d.draft.map((h,j)=>({...h,id:String(j)}));
      let score=0;
      for(const h of ships) {
        const mobility=OD.movement.targets(ships,h).length;
        const cover=OD.movement.targets(ships,h,true).length;
        const weight=['battleship','battlecruiser','cruiser'].includes(h.type)?2:1;
        score+=weight*Math.sqrt(mobility)+.45*cover-(mobility?0:1);
      }
      pool.push({score,ships:d.draft});
    }
    pool.sort((a,b)=>b.score-a.score);
    return pool[Math.floor(random()*Math.ceil(pool.length/5))].ships;
  }
  function opening(seed) {
    return reveal(bySide(s=>deploy(briefing(s),seed*2+Number(s==='blue'))));
  }
  function actions(b,side,ships=live(b)) {
    const list=[];
    for(const h of ships.filter(h=>h.side===side).sort((a,b)=>relative(side,a)-relative(side,b))) {
      for(const support of [false,true]) {
        const cells=OD.movement.targets(ships,h,support).sort((a,b)=>relative(side,a)-relative(side,b));
        for(const t of cells) list.push({shipId:h.id,kind:support?'SUPPORT':t.attack?'ATTACK':'MOVE',
          targetId:t.targetId??null,to:label(t)});
      }
      if(h.type==='carrier'&&!b.spent[side]) {
        for(let i=0;i<100;i++) {
          const x=Math.floor(i/10);
          list.push({shipId:h.id,kind:'AIR_WING',to:label({x:side==='red'?x:9-x,y:i%10})});
        }
      }
    }
    return list;
  }
  const wing=a=>a.kind==='AIR_WING';
  function compatible(plan) {
    const hulls=plan.filter(a=>!wing(a)),n=plan.length-hulls.length;
    return n<=1&&new Set(hulls.map(a=>a.shipId)).size===hulls.length&&!C.planError(hulls,n);
  }
  function snapshot(b,plans) {
    const {hulls,board,dominium,history}=b;
    const orders=bySide(()=>[]),queue=bySide(()=>[]);
    const wings=bySide(s=>({carrierId:hulls.find(h=>h.side===s&&h.type==='carrier').id,spent:b.spent[s],order:null}));
    for(const side of sides) plans[side].forEach(({kind,to,shipId,targetId},i)=>{
      const sequence=i+1;
      queue[side].push({kind,sequence,sourceId:shipId});
      if(kind==='AIR_WING') {
        if(wings[side].order||shipId!==wings[side].carrierId) throw Error('wing');
        wings[side].order={kind,to,sequence};
      } else orders[side].push({kind,to,sequence,shipId,targetId});
    });
    return {canonVersion:C.canonVersion,rules:C.rules,size:OD.size,wegoId:String(b.round),
      hulls,board,dominium,history,orders,wings,queue};
  }
  function simulate(b,plans) {
    const response=OD.battle.resolveWego(snapshot(b,plans));
    if(!response.ok) throw Error(JSON.stringify(response.errors));
    return response.result;
  }
  return {other,rng,shuffle,freeze,briefing,observe,reveal,advance,live,deploy,opening,actions,
    wing,compatible,snapshot,simulate};
})();
