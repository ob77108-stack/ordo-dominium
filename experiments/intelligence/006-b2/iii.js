'use strict';
const III=(()=>{
  const L=Lab,{actions,wing,live,key,other,compatible}=L;
  const {bySide,point}=OD.command;
  const attack=a=>a.kind==='ATTACK',support=a=>a.kind==='SUPPORT',move=a=>a.kind==='MOVE';
  const sum=a=>a.reduce((s,x)=>s+x,0),mean=a=>sum(a)/a.length;
  const profiles={cadet:[5,3,15],commander:[9,7,63],admiral:[14,10,140],deep:[32,24,768]};
  const types={
    A:{method:'hybrid',air:'I',features:'mt',source:'I'},
    B:{method:'context',air:'threat',features:'t',source:'II'},
    C:{method:'context',air:'dynamic',features:'mjt',source:'II',adapt:true}
  };
  function value(r,s,c) {
    const winner=r.outcome.winner;
    if(winner) return winner==='draw'?0:winner===s?1000:-1000;
    const ships=live(r),fans=new Map(),stats=bySide(()=>({points:0,links:0,attacks:0}));
    for(const h of ships) {
      const z=stats[h.side],targets=OD.movement.targets(ships,h);
      z.points+=c.noMaterial?0:L.value[h.type]+.55;
      if(c.features.includes('m')) z.points+=.018*targets.length;
      if(c.features.includes('s')) z.points+=.03*OD.movement.targets(ships,h,true).length;
      if(c.features.includes('p')) z.points-=.04*Math.max(Math.abs(h.x-4.5),Math.abs(h.y-4.5));
      for(const p of targets) if(p.attack) {
        const t=OD.board.shipAt(ships,p);
        fans.set(t,(fans.get(t)||0)+1);z.attacks++;
      }
    }
    for(const h of ships) {
      const z=stats[other(h.side)],n=fans.get(h)||0;
      if(n&&c.features.includes('t')) z.points+=.135*L.value[h.type];
      if(n>1&&c.features.includes('j')) z.points+=.24*(n-1);
      if(h.type!=='carrier'||!r.wings[h.side].availableNext) continue;
      const own=stats[h.side],dynamic=.18+.17*Math.min(3,own.attacks);
      const reserve={I:.85,II:.72+.1*OD.movement.targets(ships,h).filter(p=>p.attack).length,
        zero:0,dynamic,threat:dynamic/(1+n),immediate:.25*Math.min(2,own.attacks)};
      own.points+=reserve[c.air];
    }
    if(!c.noDom&&r.dominium.holder) stats[r.dominium.holder].points+=16;
    return Math.max(-500,Math.min(500,stats[s].points-stats[other(s)].points));
  }
  function candidates(v,s,a,e,seed,n,c) {
    const main=c.source==='I'?L.candidates(v,s,a,e,n+10,seed):II.generate(v,s,a,e,seed,n+10).plans;
    const fire=a.filter(attack),escort=a.filter(support),wings=a.filter(wing);
    const enemies=live(v).filter(h=>h.side!==s),target=x=>enemies.find(t=>t.at===x.to);
    const priority=x=>L.value[target(x).type]+(e.some(q=>support(q)&&q.shipId===target(x).id)?1:0);
    fire.sort((x,y)=>priority(y)-priority(x));
    const pool=[],seen=new Set();
    function add(p) {
      if(!p||p.includes(undefined)||!compatible(p)||seen.has(key(p))||pool.length>=n) return;
      seen.add(key(p));pool.push(p);
    }
    function fill(a) {
      const p=[];
      for(const x of a) if(p.length<3&&compatible([...p,x])) p.push(x);
      return p;
    }
    const pairs=fire.flatMap(x=>fire.filter(y=>x.shipId!==y.shipId&&x.to===y.to).map(y=>[x,y]));
    const separate=fire.flatMap(x=>fire.filter(y=>x.shipId!==y.shipId&&x.to!==y.to).map(y=>[x,y]));
    const danger=e.filter(attack),risky=x=>danger.some(y=>y.to===x.to);
    const cover=escort.filter(risky);
    const chain=escort.flatMap(x=>cover.filter(y=>x.targetId===y.shipId&&compatible([x,y])).map(y=>[x,y]));
    const joint=fire.flatMap(x=>wings.filter(w=>w.to===x.to).map(w=>[x,w]));
    const defense=wings.filter(risky);
    const sector=a.filter(x=>!wing(x)&&!support(x)&&['E5','E6','F5','F6'].includes(x.to));
    add([]);
    if(v.dominium.active) add([sector[0]]);
    add(pairs[0]);add(main[1]);add(main[2]);
    add(separate[0]);add(chain[0]);
    add(joint[0]);add([defense[0]]);
    add([cover[0]]);
    add([main.flat().find(move)]);
    add(fill(fire));add(fill(cover));
    for(let i=0;i<main.length&&pool.length<n;i++) {
      add(main[i]);add([fire[i]]);add(joint[i]);add(pairs[i]);add(separate[i]);
    }
    return pool;
  }
  function select(rows,ctx,c) {
    if(c.method!=='context') return II.choose(rows,ctx.lead,c.method);
    const w=ctx.dom?.23:ctx.lead>2?.24:ctx.lead< -2?.06:ctx.repeat?.10:.14;
    for(const r of rows) {
      const a=r.scores.slice().sort((x,y)=>x-y);
      r.worst=a[0];r.allWin=r.worst===1000;
      r.avg=mean(a);r.rating=(1-w)*r.avg+w*mean(a.slice(0,Math.ceil(a.length/4)));
    }
    return rows.reduce((a,b)=>a.allWin!==b.allWin?(b.allWin?b:a):
      b.rating>a.rating||b.rating===a.rating&&b.worst>a.worst?b:a);
  }
  // One decision owns one immutable public view. Never share a cell across boundaries.
  function* search(v,opt={}) {
    const start=performance.now(),s=v.side,t=other(s),seed=opt.seed??1;
    const c={...types[opt.variant||'A'],...opt};
    const [size,width,cap]=opt.width||profiles[opt.profile||'commander'];
    const a=actions(v,s),e=actions(v,t),ships=live(v);
    const ctx={lead:sum(ships.map(h=>(h.side===s?1:-1)*(.55+L.value[h.type]))),
      dom:v.dominium.active,repeat:!c.noRepeat&&v.history.some(([,n])=>n===2)};
    const full=c.exact===false?null:II.exact(a,e,cap);
    const tactical=ctx.dom||ctx.repeat||a.filter(attack).length>=2;
    const adaptive=!full&&c.adapt&&cap>=42;
    const n=adaptive?size-1:size,m=adaptive?width-1:width;
    const pool=full?.rows||candidates(v,s,a,e,seed,n,c);
    const hypotheses=full?.columns||candidates(v,t,e,a,seed+101,m+10,c);
    const replies=full?hypotheses:hypotheses.slice(0,m);
    const rows=[],probes=[],cache=new Map();
    const generationMs=performance.now()-start;
    let sims=0,expanded=false,depth=0,hits=0;
    function evaluate(p,q) {
      const id=JSON.stringify([p,q]);
      if(cache.has(id)){hits++;return cache.get(id);}
      if(++sims>cap) throw Error('cap');
      const r=L.simulate(v,{[s]:p,[t]:q});
      const score=value(r,s,c);cache.set(id,score);
      return score;
    }
    function finish(complete) {
      const winner=rows.length?select(rows,ctx,c):null;
      const plan=winner?.plan||[];
      OD.command.prepare(L.snapshot(v,{[s]:plan,[t]:[]}));
      return {plan:L.freeze(plan),complete,completed:rows.length,simulations:sims,hits,expanded,depth,
        exhaustive:complete&&!!full,reason:!winner?'empty':!complete?'partial':winner.allWin?'wins':c.method,
        generationMs,ms:performance.now()-start,...(opt.trace?{rows,replies,probes,ctx}:{})};
    }
    if(yield) return finish(false);
    for(const plan of pool) {
      const row={plan,scores:[]};
      for(const q of replies) {
        row.scores.push(evaluate(plan,q));
        if(row.scores.length===replies.length) rows.push(row);
        if(yield) return finish(false);
      }
    }
    if(full||!adaptive) return finish(true);
    const leader=select(rows,ctx,c);
    if(c.strategy!=='depth'&&(tactical||c.strategy==='counter')) {
      const reserve=Math.min(10,cap-sims-rows.length+1);
      for(const q of hypotheses.slice(m,m+reserve)) {
        probes.push({q,score:evaluate(leader.plan,q)});
        if(yield) return finish(false);
      }
      const danger=probes.sort((a,b)=>a.score-b.score)[0];
      if(danger&&danger.score<mean(leader.scores)) {
        const col=[];
        for(const row of rows) {
          col.push(evaluate(row.plan,danger.q));
          if(yield) return finish(false);
        }
        col.forEach((v,i)=>rows[i].scores.push(v));
        replies.push(danger.q);expanded=true;
      }
    }
    if(c.strategy!=='counter'&&sims+4<=cap&&rows.length>1) {
      const first=select(rows,ctx,c),second=select(rows.filter(x=>x!==first),ctx,c);
      const edits=[];
      for(const j of [0,1,2]) {
        if(j>=replies.length||sims+4>cap||j>0&&c.strategy!=='depth') break;
        for(const row of [first,second]) {
          const r=L.simulate(v,{[s]:row.plan,[t]:replies[j]});sims++;
          if(r.outcome.next!=='COMMAND') continue;
          const next=L.advance(r);
          const future=bySide(k=>{
            const view=L.observe(next,k),own=actions(view,k),enemy=actions(view,other(k));
            return L.candidates(view,k,own,enemy,3,seed+17)[1]||[];
          });
          const nextScore=value(L.simulate(next,future),s,c);sims++;
          edits.push({row,j,score:.7*row.scores[j]+.3*nextScore});
          if(yield) return finish(false);
        }
      }
      for(const x of edits) x.row.scores[x.j]=x.score;
      depth=edits.length;
    }
    return finish(true);
  }
  function decide(v,opt={}) {
    const end=performance.now()+(opt.budgetMs??Infinity),it=search(v,opt);
    let r=it.next();
    while(!r.done) r=it.next(opt.signal?.aborted||performance.now()>=end);
    return r.value;
  }
  async function cooperate(v,opt={}) {
    const end=performance.now()+(opt.budgetMs??Infinity),it=search(v,opt);
    let r=it.next();
    while(!r.done) {
      const until=performance.now()+5;
      do {r=it.next(opt.signal?.aborted||performance.now()>=end);} while(!r.done&&performance.now()<until);
      if(!r.done) await new Promise(resolve=>setTimeout(resolve,0));
    }
    return r.value;
  }
  return {types,profiles,candidates,value,select,decide,cooperate,search};
})();
