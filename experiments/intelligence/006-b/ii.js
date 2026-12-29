'use strict';
const II=(()=>{
  const L=Lab,{key,other,wing,compatible,actions,live}=L;
  const {point,bySide}=OD.command;
  const configs={
    cadet:[6,2,12], commander:[8,6,63], admiral:[11,8,134],
    wide:[20,12,320], deep:[32,18,768]
  };
  const attack=a=>a.kind==='ATTACK',support=a=>a.kind==='SUPPORT',move=a=>a.kind==='MOVE';
  const distance=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
  const centre=p=>distance(p,{x:4.5,y:4.5})-.5;
  const sum=a=>a.reduce((x,y)=>x+y,0);
  const mean=a=>sum(a)/a.length;
  const worth=h=>L.value[h.type]+.55;
  // Enumerate ordered prefixes. A prefix of any valid final plan must itself be valid.
  function enumerate(list,limit) {
    if(list.length+1>limit) return null;
    const plans=[[]];
    for(const prefix of plans) if(prefix.length<3) for(const a of list) {
      const p=[...prefix,a];
      if(!compatible(p)) continue;
      if(plans.length===limit) return null;
      plans.push(p);
    }
    return plans;
  }
  function exact(a,b,budget) {
    const rows=enumerate(a,Math.floor(budget/(1+b.length)));
    const columns=rows&&enumerate(b,Math.floor(budget/rows.length));
    return columns?{rows,columns}:null;
  }
  function generate(b,s,list,enemy,seed,limit) {
    const ships=live(b),opp=ships.filter(h=>h.side!==s),random=L.rng(seed);
    const byId=new Map(ships.map(h=>[h.id,h])),byCell=new Map(ships.map(h=>[h.at,h]));
    const threats=new Set(enemy.filter(attack).map(a=>a.to));
    const disputed=new Set(enemy.filter(move).map(a=>a.to));
    const links=new Set(enemy.filter(support).map(a=>a.shipId));
    const dom=b.dominium.active,behind=b.dominium.holder===other(s);
    const rank=new Map();
    for(const a of list) {
      const h=byId.get(a.shipId),t=byCell.get(a.to),p=point(a.to);
      const sector=dom&&centre(p)===0?(behind?28:12):0;
      let v=0;
      if(attack(a)) v=12+worth(t)+sector+(links.has(t.id)?1:0)+(t.type==='carrier'&&!b.spent[t.side]?3:0);
      if(move(a)) {
        const projected=ships.map(u=>u===h?{...u,...p}:u);
        const fire=OD.movement.targets(projected,{...h,...p}).filter(x=>x.attack).length;
        v=sector+fire*2.7+.35*(centre(h)-centre(p))-.43*Math.min(...opp.map(t=>distance(p,t)))+
          (threats.has(h.at)?worth(h):0);
      }
      if(support(a)) v=worth(t)+(threats.has(a.to)?8:0)+sector;
      rank.set(a,v+.15*random());
    }
    const sorted=list.slice().sort((x,y)=>rank.get(y)-rank.get(x));
    const hull=sorted.filter(a=>!wing(a)),fire=hull.filter(attack),def=hull.filter(support);
    const moves=hull.filter(move),air=new Map(sorted.filter(wing).map(a=>[a.to,a]));
    const plans=[],seen=new Set(),tags=[];
    function add(tag,p) {
      if(plans.length>=limit||!p||p.includes(undefined)||!compatible(p)||seen.has(key(p))) return;
      seen.add(key(p));plans.push(p);tags.push(tag);
    }
    function fill(p,choices) {
      p=p.slice();
      for(const a of choices) {
        if(p.length===3) break;
        if(compatible([...p,a])) p.push(a);
      }
      return p;
    }
    const joint=[],combined=[],chains=[],protect=def.filter(a=>threats.has(a.to));
    for(const a of fire) {
      for(const x of fire) if(x!==a&&a.to===x.to) joint.push([a,x]);
      if(air.has(a.to)) combined.push([a,air.get(a.to)]);
    }
    for(const a of def) for(const x of protect)
      if(a.targetId===x.shipId&&compatible([a,x])) chains.push([a,x]);
    const escape=moves.filter(a=>threats.has(byId.get(a.shipId).at));
    const control=hull.filter(a=>!centre(point(a.to))&&!support(a));
    const cut=fire.filter(a=>links.has(byCell.get(a.to).id));
    const carrier=fire.filter(a=>byCell.get(a.to).type==='carrier'&&!b.spent[other(s)]);
    const counter=fire.filter(a=>threats.has(byId.get(a.shipId).at));
    const contest=moves.filter(a=>disputed.has(a.to));
    const defend=[...threats].sort((a,b)=>worth(byCell.get(b))-worth(byCell.get(a))).map(t=>air.get(t)).filter(Boolean);
    add('wait',[]);
    if(dom) add('sector',[control[0]]);
    add('attack',[fire[0]]);
    add('focus',joint[0]);
    add('assault',fill(joint[0]||[],[...fire,...moves]));
    add('wing',combined[0]);
    add('chain',chains[0]);
    add('support',[protect[0]]);
    add('pursuit',[moves[0]]);
    add('evade',[escape[0]]);
    add('cover',[defend[0]]);
    add('intercept',[contest[0]]);
    add('carrier',[carrier[0]]);
    add('cut',[cut[0]]);
    add('counter',[counter[0]]);
    add('screen',fill([],protect));
    add('group',fill([],moves));
    add('defense',fill([],hull));
    for(let i=0;i<list.length&&plans.length<limit;i++) {
      add('focus',joint[i]);add('wing',combined[i]);add('chain',chains[i]);
      for(const [tag,g] of Object.entries({attack:fire,sector:control,pursuit:moves,cover:defend,
        support:def,evade:escape,intercept:contest})) if(g[i]) {
        add(tag,[g[i]]);add(tag,fill([g[i]],hull));
      }
    }
    return {plans,tags};
  }
  function evaluate(r,side,model='full') {
    const winner=r.outcome.winner;
    if(winner) return winner==='draw'?0:winner===side?1000:-1000;
    const ships=live(r),d=r.dominium;
    function score(s) {
      const own=ships.filter(h=>h.side===s),enemy=ships.filter(h=>h.side!==s);
      let base=sum(own.map(worth))+(d.holder===s?19:0);
      const modes={material:'',air:'a',space:'s',threat:'t',progress:'p',full:'astp',
        noAir:'stp',noSpace:'atp',noThreat:'asp',noProgress:'ast',airSpace:'as'};
      const use=modes[model];
      const hits=new Map();
      for(const h of own) {
        const targets=OD.movement.targets(ships,h),attacks=targets.filter(t=>t.attack);
        if(use.includes('s')) base+=.014*targets.length-centre(h)*(d.active?.42:.018);
        if(use.includes('a')&&h.type==='carrier'&&r.wings[s].availableNext) base+=.72+.1*attacks.length;
        if(use.includes('t')) base+=.04*OD.movement.targets(ships,h,true).length;
        if(use.includes('p')&&own.length>=enemy.length&&targets.length&&!attacks.length)
          base-=.09*Math.min(...enemy.map(t=>distance(h,t)));
        for(const t of attacks) {
          const u=OD.board.shipAt(ships,t);
          hits.set(u,(hits.get(u)||0)+1);
        }
      }
      for(const [u,n] of hits) {
        if(use.includes('t')) base+=.13*worth(u)+.14*(n-1);
        if(use.includes('p')) {
          const exits=OD.movement.targets(ships,u).length;
          base+=.14+.26*(n>1)+.26/(1+exits);
        }
      }
      return base;
    }
    return Math.max(-500,Math.min(500,score(side)-score(other(side))));
  }
  // Empirical frequencies from fictitious play on the sampled zero-sum matrix.
  function mixture(rows) {
    const x=rows.map(()=>0),y=rows[0].scores.map(()=>0);
    const u=x.slice(),v=y.slice();
    for(let k=0;k<100;k++) {
      const i=u.indexOf(Math.max(...u)),j=v.indexOf(Math.min(...v));
      x[i]++;y[j]++;
      rows.forEach((r,t)=>u[t]+=r.scores[j]);
      y.forEach((_,t)=>v[t]+=rows[i].scores[t]);
    }
    return {x,y,gap:(Math.max(...u)-Math.min(...v))/100};
  }
  function choose(rows,lead,method='adaptive') {
    if(['mean','regret','maximin','hybrid'].includes(method)) return L.select(rows,method);
    const mix=method==='mixed'?mixture(rows):null;
    const weight=lead>2?.32:lead< -2?.10:.22;
    for(const [i,row] of rows.entries()) {
      const sorted=row.scores.slice().sort((a,b)=>a-b);
      const tail=mean(sorted.slice(0,Math.ceil(sorted.length/4)));
      const avg=mean(sorted),worst=sorted[0];
      const risk=method==='tail'?.5:weight;
      const rating=mix?mix.x[i]:(1-risk)*avg+risk*tail;
      Object.assign(row,{rating,avg,worst,allWin:worst===1000,loss:worst===-1000});
    }
    const safe=rows.filter(r=>!r.loss);
    const pool=method==='adaptive'&&safe.length?safe:rows;
    return pool.reduce((a,b)=>a.allWin!==b.allWin?(b.allWin?b:a):
      b.rating>a.rating||b.rating===a.rating&&b.avg>a.avg?b:a);
  }
  function* search(b,opt={}) {
    const start=performance.now(),s=b.side,t=other(s),seed=opt.seed??1;
    const {profile='commander',model='full',method='adaptive',trace=false}=opt;
    const [n,m,max]=opt.width||configs[profile];
    const a=actions(b,s),e=actions(b,t);
    const lead=sum(live(b).map(h=>(h.side===s?1:-1)*worth(h)));
    const full=opt.exact===false?null:exact(a,e,max);
    const pool=full?null:generate(b,s,a,e,seed,n+8);
    const rivals=full?null:generate(b,t,e,a,seed+101,m+20);
    const plans=full?.rows||pool.plans.slice(0,n),replies=full?.columns||rivals.plans.slice(0,m);
    const rows=[],probes=[];
    let sims=0,expanded=false,depth=0;
    const generationMs=performance.now()-start;
    const best=()=>choose(rows,lead,method);
    function finish(complete) {
      const plan=rows.length?best().plan:[];
      OD.command.prepare(L.snapshot(b,{[s]:plan,[t]:[]}));
      return {plan:L.freeze(plan),complete,completed:rows.length,simulations:sims,
        exhaustive:!!full&&complete,expanded,depth,generationMs,ms:performance.now()-start,
        ...(trace?{rows,replies,probes,lead,ownTags:pool?.tags,enemyTags:rivals?.tags}:{})};
    }
    function test(p,q) {
      if(++sims>max) throw Error('simulation cap');
      const r=L.simulate(b,{[s]:p,[t]:q});
      return evaluate(r,s,model);
    }
    if(yield) return finish(false);
    for(const plan of plans) {
      const row={plan,scores:[]};
      for(const reply of replies) {
        row.scores.push(test(plan,reply));
        if(row.scores.length===replies.length) rows.push(row);
        if(yield) return finish(false);
      }
    }
    if(full) return finish(true);
    // Expand against the provisional best. Commit a new column only after every row is ready.
    if(opt.expand!==false&&max-sims>rows.length) {
      const leader=best();
      const spare=Math.min(m+1,max-sims-rows.length);
      for(const reply of rivals.plans.slice(m,m+spare)) {
        probes.push({reply,score:test(leader.plan,reply)});
        if(yield) return finish(false);
      }
      const danger=probes.sort((a,b)=>a.score-b.score)[0];
      if(danger&&danger.score<mean(leader.scores)) {
        const scores=[];
        for(const r of rows) {
          scores.push(test(r.plan,danger.reply));
          if(yield) return finish(false);
        }
        scores.forEach((score,i)=>rows[i].scores.push(score));
        replies.push(danger.reply);expanded=true;
      }
    }
    // One symmetric continuation of the most uncertain non-terminal cell of each finalist.
    if(opt.deep!==false&&max-sims>=12&&rows.length>1) {
      const first=best(),second=choose(rows.filter(r=>r!==first),lead,method);
      const focus=[first,second];
      if(b.dominium.active||Math.abs(first.rating-second.rating)<1||lead>2||first.worst===-1000) {
        const corrections=[];
        for(const row of focus) {
          const j=row.scores.findIndex(x=>Math.abs(x)<1000);
          if(j<0) continue;
          const r=L.simulate(b,{[s]:row.plan,[t]:replies[j]});sims++;
          if(r.outcome.next!=="COMMAND") continue;
          const next=L.advance(r);
          const future=bySide(side=>{
            const d=L.decide(L.observe(next,side),{seed,width:[2,1]});sims+=d.simulations;
            return d.plan;
          });
          const v=evaluate(L.simulate(next,future),s,model);sims++;
          corrections.push({row,j,v:.55*row.scores[j]+.45*v});
          if(yield) return finish(false);
        }
        for(const {row,j,v} of corrections) row.scores[j]=v;
        depth=corrections.length;
      }
    }
    return finish(true);
  }
  function decide(b,opt={}) {
    const until=performance.now()+(opt.budgetMs??Infinity),it=search(b,opt);
    let r=it.next();
    while(!r.done) r=it.next(performance.now()>=until||opt.signal?.aborted);
    return r.value;
  }
  async function cooperate(b,opt={}) {
    const until=performance.now()+(opt.budgetMs??Infinity),it=search(b,opt);
    let r=it.next();
    while(!r.done) {
      const end=performance.now()+5;
      do {r=it.next(performance.now()>=until||opt.signal?.aborted);} while(!r.done&&performance.now()<end);
      if(!r.done) await new Promise(resolve=>setTimeout(resolve,0));
    }
    return r.value;
  }
  return {generate,enumerate,exact,choose,mixture,evaluate,configs,search,decide,cooperate};
})();
