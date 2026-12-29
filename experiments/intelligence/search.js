'use strict';
(()=>{
  const {other,live,wing,actions,compatible,simulate,shuffle,rng,freeze}=Lab;
  const {point}=OD.command;
  const value={corvette:1,frigate:1.55,cruiser:2.1,battlecruiser:2.45,battleship:3.3,carrier:2};
  const dist=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
  const centre=p=>dist(p,{x:4.5,y:4.5})-.5;
  const attack=a=>a.kind==='ATTACK',support=a=>a.kind==='SUPPORT',move=a=>a.kind==='MOVE';
  const key=p=>p.map(a=>a.kind+':'+a.shipId+'>'+a.to).join(',');
  function randomPlan(list,random) {
    const n=Math.floor(random()*4),p=[];
    for(const a of shuffle(list.slice(),random)) {
      if(p.length===n) break;
      if(compatible([...p,a])) p.push(a);
    }
    return p;
  }
  // Interleave distinct intents before widening. Ranking here only allocates samples.
  function candidates(b,side,list,enemy,limit,seed) {
    const ships=live(b),byId=new Map(ships.map(h=>[h.id,h])),at=new Map(ships.map(h=>[h.at,h]));
    const targets=ships.filter(h=>h.side!==side);
    const danger=new Set(enemy.filter(attack).map(a=>a.to));
    const contested=new Set(enemy.filter(move).map(a=>a.to));
    const random=rng(seed);
    const score=new Map();
    for(const a of list) {
      const h=byId.get(a.shipId),p=point(a.to),victim=at.get(a.to);
      const risk=danger.has(h.at)?value[h.type]:0;
      let s;
      if(attack(a)) s=5+value[victim.type]+risk;
      if(support(a)) s=(danger.has(a.to)?8:1)+value[victim.type];
      if(move(a)) s=2+2*risk+1.6*(centre(h)-centre(p))+
        (b.dominium.active&&!centre(p)?12:0)-.36*Math.min(...targets.map(t=>dist(t,p)));
      if(wing(a)) s=(victim?.side!==side&&victim?value[victim.type]:0)+(danger.has(a.to)?4:0);
      score.set(a,s+.25*random());
    }
    const sorted=list.slice().sort((a,b)=>score.get(b)-score.get(a));
    const hull=sorted.filter(a=>!wing(a)),fire=hull.filter(attack),def=hull.filter(support);
    const moves=hull.filter(move),air=sorted.filter(wing);
    const evasions=moves.filter(a=>danger.has(byId.get(a.shipId).at));
    const pairs=[],chains=[],strikes=[];
    for(const a of fire) {
      for(const x of fire) if(x!==a&&a.to===x.to) pairs.push([a,x]);
      const w=air.find(w=>w.to===a.to);
      if(w) strikes.push([a,w]);
    }
    for(const a of def) for(const x of def)
      if(a.targetId===x.shipId&&compatible([a,x])) chains.push([a,x]);
    const plans=[],seen=new Set();
    function add(p) {
      if(plans.length>=limit||!p||p.includes(undefined)||!compatible(p)||seen.has(key(p))) return;
      seen.add(key(p));plans.push(p);
    }
    function fill(base,choices) {
      let p=base.slice();
      for(const a of choices) {
        if(p.length===3) break;
        if(compatible([...p,a])) p.push(a);
      }
      return p;
    }
    add([]);
    add([fire[0]]);
    add(fill(pairs[0]||[],hull));
    if(b.dominium.active) add([moves[0]]);
    if(def.length&&danger.has(def[0].to)) add(fill([def[0]],hull));
    add(pairs[0]||strikes[0]);
    add([moves[0]]);
    if(air.length) add(fill(strikes[0]||[air[0]],hull));
    add([evasions[0]]);
    add([def[0]]);
    add(chains[0]);
    add([moves.find(a=>contested.has(a.to))]);
    add([fire.find(a=>danger.has(byId.get(a.shipId).at))]);
    add([air[0]]);
    add(fill([],moves));
    add(randomPlan(list,random));
    const groups=[fire,moves,def,air,evasions];
    for(let i=0;i<list.length&&plans.length<limit;i++) {
      add(pairs[i]);add(chains[i]);add(strikes[i]);
      for(const group of groups) if(group[i]) {
        add([group[i]]);
        add(fill([group[i]],i%2?hull:moves));
      }
    }
    return plans;
  }

  function evaluate(r,side,materialOnly=false) {
    const {winner}=r.outcome;
    if(winner) return winner==='draw'?0:winner===side?1000:-1000;
    const ships=live(r),d=r.dominium;
    const features=s=>{
      const fleet=ships.filter(h=>h.side===s);
      let total=fleet.length*.55+(r.wings[s].availableNext?.85:0);
      if(d.holder===s) total+=16;
      const pressure=new Map();
      for(const h of fleet) {
        total+=value[h.type];
        if(materialOnly) continue;
        total-=centre(h)*(d.active?.36:.045);
        const t=OD.movement.targets(ships,h);
        total+=.018*t.length+.036*OD.movement.targets(ships,h,true).length;
        for(const x of t) if(x.attack) {
          const victim=OD.board.shipAt(ships,x);
          pressure.set(victim,(pressure.get(victim)||0)+1);
        }
      }
      for(const [victim,n] of pressure) total+=.15*value[victim.type]+.26*(n-1);
      return total;
    };
    return features(side)-features(other(side));
  }
  function select(rows,method) {
    const best=rows[0].scores.map((_,j)=>Math.max(...rows.map(r=>r.scores[j])));
    for(const r of rows) {
      const worst=Math.min(...r.scores),mean=r.scores.reduce((a,x)=>a+x,0)/best.length;
      const regret=Math.max(...r.scores.map((x,j)=>best[j]-x));
      const rating={mean,maximin:worst,regret:-regret,hybrid:.68*mean+.32*worst}[method];
      if(rating===undefined) throw Error(method);
      Object.assign(r,{worst,mean,regret,rating,allWin:worst===1000});
    }
    return rows.reduce((a,b)=>b.allWin!==a.allWin?(b.allWin?b:a):
      b.rating>a.rating||b.rating===a.rating&&b.mean>a.mean?b:a);
  }
  const levels={Cadet:[8,3],Commander:[20,8],Admiral:[48,16]};
  function* search(b,options={}) {
    const start=performance.now(),{side}=b,opp=other(side);
    const {algorithm='robust',seed=1,trace=false,level='Commander',materialOnly=false}=options;
    const [n,m]=options.width||levels[level];
    const method=options.method||'hybrid';
    const own=actions(b,side),enemy=actions(b,opp);
    const afterActions=performance.now();
    const rows=[];
    let replies=[],choice=[],simulations=0;
    function finish(complete) {
      const best=rows.length?select(rows,method):null;
      const reason=best?(best.allWin?'wins over sample':method):algorithm==='random'?'seeded legal':'empty fallback';
      return {plan:freeze(best?.plan||choice),reason,complete,simulations,completed:rows.length,
        ms:performance.now()-start,actionMs:afterActions-start,planMs:afterPlans-afterActions,
        ...(trace?{rows,replies}:{})};
    }
    let afterPlans=afterActions;
    if(algorithm==='random') {
      choice=randomPlan(own,rng(seed));
      afterPlans=performance.now();
      return finish(true);
    }
    if(!['greedy','robust'].includes(algorithm)) throw Error(algorithm);
    const plans=candidates(b,side,own,enemy,n,seed);
    replies=algorithm==='greedy'?[[]]:candidates(b,opp,enemy,own,m,seed+101);
    afterPlans=performance.now();
    if(yield) return finish(false);
    for(const plan of plans) {
      const row={plan,scores:[],results:[]};
      for(const reply of replies) {
        const r=simulate(b,{[side]:plan,[opp]:reply});
        simulations++;
        row.scores.push(evaluate(r,side,materialOnly));
        if(trace) row.results.push(r);
        if(row.scores.length===replies.length) rows.push(row);
        if(yield) return finish(false);
      }
    }
    return finish(true);
  }
  function decide(b,options={}) {
    const it=search(b,options),until=performance.now()+(options.budgetMs??Infinity);
    let step=it.next();
    while(!step.done) step=it.next(performance.now()>=until);
    return step.value;
  }
  async function cooperate(b,options={}) {
    const it=search(b,options),until=performance.now()+(options.budgetMs??Infinity);
    let step=it.next();
    while(!step.done) {
      const end=performance.now()+(options.sliceMs||6);
      do {
        step=it.next(options.signal?.aborted||performance.now()>=until);
      } while(!step.done&&performance.now()<end);
      if(!step.done) await new Promise(resolve=>setTimeout(resolve,0));
    }
    return step.value;
  }
  Object.assign(Lab,{value,key,candidates,select,evaluate,levels,search,decide,cooperate});
})();
