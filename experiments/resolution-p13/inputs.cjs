'use strict';
const {archive}=require('../battle-simulation/inspect-p10.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {fixtures}=require('../battle-simulation/fixtures-p5.cjs');
const {star,formation}=require('../command-p11/tactics.cjs');
const {sector,swap,hold,fork,twoIn,four,relay,tie,open,neutral,wings,leave}=require('../command-p12/tactics.cjs');
const p12=require('../command-p12/results.json');
const {examples}=require('../command-p12/tactics.json');
const {classes}=require('../battle-simulation/model.cjs');
const R='red',U='blue',V='corvette',K='cruiser',L='battlecruiser',T='battleship',H='carrier';
const priorRed=hold(R);
const hand={
  sector,sectorSwap:swap(sector),open,neutral,wings,
  // Defender and support share the same class. The home hull itself supports a third ship.
  middle:[['A',R,L,'D4','+B',2],['B',R,L,'E4','+C',1],['C',R,T,'E5'],
    ['X',U,H,'E3','E4',1],['Y',U,T,'E6','E5',2]],
  emptyTree:[['D5',R,V,'D5','E5',1],['E4',R,L,'E4','E5',2],['E6',U,L,'E6','E5',2],
    ['E3',U,T,'E3','E4',6],['E7',R,T,'E7','E6',6]],
  symmetricVacancy:[['A',R,L,'C2','D2',1],['X',U,L,'E2','D2',1],['B',U,L,'B2','C2',2],['Y',R,L,'F2','E2',2]],
  mass:[['B',R,H,'E5'],['A',R,V,'D4','+B',1],['C',R,V,'F4','+B',2],['D',R,V,'F6','+B',3],['X',U,L,'E8','E5',1]],
  two:[['A',R,V,'D4','+B',1],['B',R,V,'E5'],['X',U,L,'E8','E5',1]],
  distance:[['A',R,L,'A5','+B',2],['C',R,L,'E4','+B',1],['B',R,H,'E5'],['X',U,T,'F6','E5',1]],
  second:fixtures.second,first:fixtures.first,twins:fixtures.twins,
  ...Object.fromEntries(Object.entries(examples).map(([k,v])=>[k,v.rows])),
  hold:[...relay.slice(0,3),['idle',U,V,'J10']],
  redirected:[...relay.map(t=>t[0]==='B'?[...t.slice(0,4),'+D',3]:t),['D',R,'frigate','E4']],
  original:[...relay,['D',R,'frigate','E4']]
};
const previous=k=>k==='sector'||k==='sectorSwap'||k==='hold'?priorRed:k==='open'?hold(U):initial;
function* products(options,items=[]) {
  if(!options.length) {yield items;return;}
  for(const t of options[0]) if(!t||items.filter(x=>x===t).length<[1,8,2,2,2,1,1][classes.indexOf(t)])
    yield* products(options.slice(1),[...items,t]);
}
function* queues(left,prefix=[]) {
  yield prefix;
  for(const id of left) yield* queues(left.filter(x=>x!==id),[...prefix,id]);
}
function* extra() {
  const straight=[L,T,H],families={triangle:[[1,2,0],[straight,straight,[K,V,T,H]]],
    chain:[[1,2,null],[straight,straight,[K,V,T,H]]],fan:[[1,null,1],[straight,straight,straight]],
    chain4:[[1,2,3,null],Array(4).fill(straight)],ring4:[[1,2,3,0],Array(4).fill(straight)]};
  for(const [name,[targets,options]] of Object.entries(families)) {
    let n=0;
    for(const units of products(options)) for(const a of products(options.map(()=>[null,V,K,H,T]))) {
      if(a.filter(Boolean).length>3) continue;
      yield {source:'P11-'+name,id:++n,rows:formation(units,targets,a)};
    }
  }
  for(const t of require('../command-p11/tactics.json').fans) yield {source:'P11-fan3',id:t.m+'-'+t.n,rows:t.rows};
  for(const t of p12.anchors) for(const [j,g] of t.single.entries()) yield {source:'P12-single',id:t.id+'-'+j,rows:g.before.rows};
  for(const t of p12.cycles) for(const [j,g] of t.cuts.entries()) yield {source:'P12-cut',id:t.id+'-'+j,rows:g.before.rows};
  let i=0;
  for(const rows of [fork,twoIn,four,star,relay,tie,fixtures.unsupported]) {
    const orders=c=>rows.filter(t=>t[1]===c&&t[4]).map(t=>t[0]);
    for(const red of queues(orders(R))) for(const blue of queues(orders(U))) {
      yield {source:'P12-orders',id:++i,rows:rows.map(t=>{
        const j=(t[1]===R?red:blue).indexOf(t[0]);
        return j<0?t.slice(0,4):[...t.slice(0,5),j+1];
      })};
    }
  }
  for(const [id,t] of Object.entries(p12.named)) yield {source:'named',id,rows:t.before.rows,prior:t.before.prior};
  for(const [id,rows] of Object.entries(hand)) yield {source:'controls',id,rows,prior:previous(id)};
}
async function* inputs() {
  let n=0;
  for await(const t of archive()) {
    yield {...t,series:'archive'};
    for(const g of t.groups) if(g.mini) yield {source:'mini-P10',id:++n,rows:g.mini.rows,expected:g.mini.group};
  }
  yield* extra();
}
// Names normalize to original cells. A launch is unique per side. Ranks
// normalize within each fleet only, with no change of relative priority.
function canonical(rows,prior=initial) {
  const ids=new Map(rows.map(([id,c,,at])=>[id,at||c+'W']));
  const order={};
  for(const c of [R,U]) order[c]=rows.filter(t=>t[1]===c&&t[4]).map(t=>t[5]).sort((a,b)=>a-b);
  return JSON.stringify([prior.active,prior.holder,prior.count,rows.map(([id,c,k,at,to,n])=>
    [ids.get(id),c,k,to?.startsWith('+')?'+'+ids.get(to.slice(1)):to,order[c].indexOf(n)]).sort()]);
}
module.exports={inputs,extra,canonical,hand,previous};
