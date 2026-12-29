'use strict';
// Lab factory. The public view and both hypothetical plans are the only P18 inputs.
function makePrimus(L,OD,II) {
  const centre=a=>['E5','E6','F5','F6'].includes(a);
  const fire=a=>a.kind==='ATTACK';
  function stage(b) {
    const ships=L.live(b),r=ships.filter(x=>x.side==='red').length;
    return Math.max(r,ships.length-r);
  }
  function features(b,s) {
    const ships=L.live(b),own=ships.filter(h=>h.side===s);
    const entries=own.flatMap(h=>OD.movement.targets(ships,h).filter(p=>centre(OD.board.label(p))).map(p=>OD.board.label(p)));
    const supports=own.flatMap(h=>OD.movement.targets(ships,h,true).filter(p=>centre(OD.board.label(p))));
    return {routes:entries.length,joint:entries.length-new Set(entries).size,cover:supports.length};
  }
  function value(r,s,useD) {
    const base=L.evaluate(r,s);
    if(!useD||r.outcome.winner)return base;
    const weight=Math.max(0,6-Math.max(r.liveCounts.red,r.liveCounts.blue))/3;
    if(!weight)return base;
    const potential=k=>{
      const a=features(r,k);
      return .45*Math.min(4,a.routes)+.35*a.joint+.35*a.cover;
    };
    return base+weight*(potential(s)-potential(L.other(s)));
  }
  function pool(v,s,a,e,n,seed,variant) {
    const base=L.candidates(v,s,a,e,n,seed),extra=[];
    function add(p){
      if(p.length&&!p.includes(undefined)&&L.compatible(p))extra.push(p);
    }
    const fill=(p,list)=>{
      for(const x of list)if(p.length<3&&L.compatible([...p,x]))p.push(x);
      return p;
    };
    const close=variant.includes('D')&&stage(v)<=5;
    const ships=L.live(v),at=x=>ships.find(h=>h.at===x);
    const attacks=a.filter(fire),wings=a.filter(L.wing);
    if(close){
      const central=a.filter(x=>!L.wing(x)&&centre(x.to));
      const entry=central.filter(x=>x.kind!=='SUPPORT');
      const support=central.filter(x=>x.kind==='SUPPORT');
      const hits=attacks.filter(x=>centre(x.to));
      add(fill([],central));add(fill([],hits.concat(entry,support,attacks)));
      add(fill([],support.concat(entry)));add(fill([],attacks.concat(entry)));
      for(const x of entry) {
        add([x]);add(fill([x],support.concat(entry)));
      }
    }
    if(variant.includes('A')&&wings.length){
      const ranked=attacks.slice().sort((x,y)=>L.value[at(y.to).type]-L.value[at(x.to).type]);
      const wing=to=>wings.find(x=>x.to===to);
      const danger=e.filter(fire).sort((x,y)=>L.value[at(y.to).type]-L.value[at(x.to).type]);
      const strikes=[];
      for(const x of ranked){
        const p=fill([x,wing(x.to)],ranked.filter(y=>y.to===x.to));
        if(p.length===3)add(p);
        strikes.push(p);
      }
      if(danger.length){
        const to=danger[0].to;
        add(fill([wing(to)],a.filter(x=>x.kind==='SUPPORT'&&x.to===to).concat(ranked.filter(x=>x.shipId!==at(to).id))));
      }
      for(const p of strikes)add(p);
      if(ranked.length)add(fill(strikes[0].slice(),base.flat().filter(x=>x.kind==='MOVE')));
    }
    if(!extra.length)return base;
    const keep=close?(v.dominium.active?2:Math.ceil(.55*n)):Math.max(3,n-2);
    const seen=new Set(),out=[];
    for(const p of [...base.slice(0,keep),...extra,...base.slice(keep)]){
      const key=L.key(p);
      if(!seen.has(key)){seen.add(key);out.push(p);}
      if(out.length===n)break;
    }
    return out;
  }
  function* search(v,opt){
    const start=performance.now(),{variant,seed,width}=opt,[n,m,limit]=width;
    const s=v.side,t=L.other(s),a=L.actions(v,s),e=L.actions(v,t);
    const useD=variant.includes('D')&&!opt.baseScore,close=(variant.includes('D')||variant==='R')&&stage(v)<=5;
    const full=close?II.exact(a,e,limit):null;
    const own=full?.rows||pool(v,s,a,e,n,seed,opt.baseRows?'':variant==='R'?'D':variant);
    const replies=full?.columns||pool(v,t,e,a,m,seed+101,opt.baseReplies?'':variant);
    const gen=performance.now()-start,rows=[];
    let simulations=0;
    function finish(complete){
      const safe=close&&!opt.noSafety?rows.filter(x=>!x.scores.includes(-1000)):[];
      const winner=rows.length?L.select(safe.length?safe:rows,'hybrid'):null;
      const plan=winner?.plan||[];
      OD.command.prepare(L.snapshot(v,{[s]:plan,[t]:[]}));
      return {plan:L.freeze(plan),completed:rows.length,simulations,complete,exhaustive:!!full&&complete,
        reason:!winner?'empty':!complete?'partial':winner.allWin?'wins':'hybrid',generationMs:gen,ms:performance.now()-start,
        ...(opt.trace?{rows,replies}:{})};
    }
    if(yield)return finish(false);
    for(const plan of own){
      const scores=[];
      for(const reply of replies){
        if(++simulations>limit)throw Error('budget');
        scores.push(value(L.simulate(v,{[s]:plan,[t]:reply}),s,useD));
        if(scores.length===replies.length)rows.push({plan,scores});
        if(yield)return finish(false);
      }
    }
    return finish(true);
  }
  function decide(v,opt) {
    const end=performance.now()+(opt.budgetMs??Infinity),it=search(v,opt);
    let r=it.next();
    while(!r.done)r=it.next(performance.now()>=end);
    return r.value;
  }
  return {search,decide,value,pool,features};
}
if(typeof module!=='undefined')module.exports=makePrimus;
