'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {cases}=require('../carrier-p15/cases.cjs');
const {named,context}=require('../resolution-p14/inputs.cjs');
const {sample,minimum}=require('../resolution-p14/controls.json');
const {hold,leave}=require('../command-p12/tactics.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {submit}=require('../command-p12/common.cjs');
const {classes,other}=require('../battle-simulation/model.cjs');
const {research,reflect}=require('./models.cjs');
const {minima}=require('./archive.cjs');
const {find}=require('./read.cjs');
const R='red',B='blue',V='corvette',T='battleship',H='carrier',L='battlecruiser',W='airwing';
const rowspec=[
 // foe of E5, second red, second blue, left/right racing to E5, blue/red flank, crossing
 ['D4','C3','F6','D5','F5','C4','G4',null],
 ['D3','B2','G6','D3','F3','B2','H2',['D4','F5','F4','D5']],
 ['D4','C3','F6','D4','F4','C3','G3',['D4','F6','F4','D6']],
 ['D5','C5','F5','D5','F5','D4','F4',['D5','F5','E4','E6']],
 ['D4','C3','F6','D4','F4','C3','G3',['D4','F6','F4','D6']],
 ['D4','C3','F6','D4','F4','C3','G3',['D4','E5','E4','D5']]
];
function matrix(i) {
  const k=classes[i+1],[x,b,y,l,r,u,v,cross]=rowspec[i];
  const a='E5',flank=i<4?k:V;
  const pair=[['A',R,k,a,x,1],['X',B,k,x,a,1]];
  const race=[['A',R,k,l,a,1],['X',B,k,r,a,1]];
  const bases=k===H?[]:[['P',R,H,'A1'],['Q',B,H,'J10']];
  const launch=[['W',R,W,null,x,2],['Z',B,W,null,a,2]];
  const second=[...pair.map(t=>t[1]===R?[...t.slice(0,5),2]:t),['B',R,flank,b,x,1]];
  const support=['S',R,V,'D6','+A',2];
  const defended=[pair[0].slice(0,4),pair[1],support];
  const tree=[...race.map(t=>[...t.slice(0,5),2]),['U',B,H,i===1?'C2':u,l,3],['V',R,H,i===1?'G2':v,r,3],
    ['D',R,V,'D5','E5',1]];
  return {pair,race,stand:[pair[0].slice(0,4),pair[1]],defended,
    invalidSupport:[...pair,support],
    wing:[...pair,...bases,...launch],wingPivot:[...pair,...bases.slice(0,1),launch[0]],
    twins:[...pair,...bases,['W',R,W,null,a,2],['Z',B,W,null,x,2]],
    second,central:[...second.slice(0,2).map(t=>[...t.slice(0,5),2]),second[2],['Y',B,flank,y,a,1]],
    diagonal:[...race,['B',B,flank,u,l,2],['Y',R,flank,v,r,2]],
    ...(cross?{cross:[['A',R,k,cross[0],cross[1],1],['X',B,k,cross[2],cross[3],1]]}:{}),
    ...(i===1||i===2||i===4?{tree}:{}),
    ...(i===3?{tree:named.tree}:{}),
    ...(i===0?{tree:[...tree.slice(0,4),['D',R,'frigate','C6','E5',1]]}:{}),
    ...(i===5?{tree:[...tree.slice(0,2),['U',B,T,u,l,3],['V',R,T,v,r,3],tree[4]]}:{}),
    holdWing:[...pair,...bases,...launch],holdExchange:pair,holdDefense:defended};
}
function transform(rows,prior,mode) {
  const ids=new Map(rows.map(([id],j)=>[id,mode==='rename'?'unit'+(rows.length-j):id]));
  const flip=c=>mode==='mirror'&&[R,B].includes(c)?other(c):c;
  const loc=x=>mode==='mirror'?reflect(x,1):x;
  const next=rows.map(([id,c,k,at,to,n])=>[ids.get(id),flip(c),k,loc(at),...(to?
    [to.startsWith('+')?'+'+ids.get(to.slice(1)):loc(to),n]:[])]);
  if(mode==='reverse')next.reverse();
  return {next,prior:{...prior,holder:flip(prior.holder)},ids,flip,loc};
}
function canonical(p,{ids,flip,loc}) {
  const names=a=>a.map(i=>ids.get(i)).sort();
  const encode=h=>{
    const t=p.pool[h.state];
    return JSON.stringify([names(h.excluded),names(h.moves),names(h.dead),names(h.veto),h.wings.map(loc).sort(),
      h.positions.map(([i,c])=>[ids.get(i),loc(c)]).sort(),t?.stage,flip(t?.score.winner),t?.score.reason,
      flip(t?.control),flip(t?.score.holder),t?.score.count,t?.occurrence,t?.used.map(flip).sort(),
      t?.next.map(([c,n,h,w])=>[flip(c),n,names(h),w]).sort()]);
  };
  return [p.kind,p.groups.map(g=>JSON.stringify([names(g.ids),g.terminal,g.weak.map(encode).sort()])).sort(),
    ...[p.A,p.C,p.legacy].map(q=>[q.kind,q.histories.map(encode).sort(),q.fixed.length])];
}
function control(rows,prior=initial,diagnostic=false) {
  const p=research(rows,{prior,diagnostic,whole:rows.length<=8||rows.filter(t=>t[4]).length<=6});
  if(!diagnostic){
    assert.equal(submit(rows).ok,p.kind!=='INVALID');
    if(p.kind==='INVALID')return {rows,prior,kind:p.kind};
  }
  for(const mode of ['reverse','rename','mirror']) {
    const m=transform(rows,prior,mode);
    const q=research(m.next,{prior:m.prior,diagnostic,reverse:mode==='reverse'});
    assert.deepEqual(canonical(p,m),canonical(q,transform(m.next,m.prior,'identity')));
  }
  const compact={...p};
  if(['SPLIT','EMPTY','SAME'].includes(p.kind)&&rows.filter(t=>t[4]).length<=8)
    compact.minimum=minima(rows,p.kind);
  return compact;
}
async function generate(){
  const examples={},table={};
  for(let i=0;i<6;i++) {
    const set=table[classes[i+1]]={};
    for(const [name,rows] of Object.entries(matrix(i))) {
      const t=control(rows,name.startsWith('hold')?hold(R):initial);
      assert.equal(t.kind==='INVALID',name==='invalidSupport',name);
      set[name]=t;
    }
  }
  for(const k of ['diagonal','central','twins','tree','wingPivot','second','first','nested','remaining',
    'blockade','withoutB','paradox','withoutX','sector','sectorSwap','flipWinner','CASCADE',62426,'support','mirrored']) {
    const t=sample[k];examples[k]=control(t.rows,t.prior,!t.L2);
  }
  examples.mismatch=control(named.mismatch);
  examples.minRemaining=control(minimum.remaining.result.rows);
  examples.full75426=control(require('../command-p12/results.json').named['75426-full'].before.rows,initial,true);
  for(const [k,rows] of Object.entries(cases))if(k.startsWith('mirror-')||
    ['carrierDuel','symmetricL','holdL','afterLaunch','relay','independent','supportCycle','hold','disrupt','reverseWin'].includes(k))
    examples[k]=control(rows,['holdL','hold','disrupt','reverseWin'].includes(k)?hold(R):context(k));
  for(const n of [8,11,166,930,16732]) {
    const t=await find(n);examples['P14-'+n]=control(t.rows,t.prior);
  }
  examples.holdLBefore=control(leave(cases.holdL,'X'),hold(R));
  examples.duelBefore=control(leave(cases.carrierDuel,'Q'));
  examples.pivotWithDuel=control([...named.wingPivot,['r',R,V,'A9','B9',3],['b',B,V,'C9','B9',2]]);
  examples.minBlock=control([...named.first,['p',B,T,'E5']],hold(B));
  examples.minBlockBefore=control(leave(examples.minBlock.rows,'A'),hold(B));
  examples.minHold=control([...named.first,['p',R,T,'E5']],hold(R));
  examples.emptyTrap=control(named.second);
  examples.beforeTrap=control(leave(named.second,'X'));
  examples.freeze=control([...named.diagonal,['P',R,T,'E5']],hold(R));
  examples.beforeFreeze=control(leave(examples.freeze.rows,'B'),hold(R));
  for(const k of ['CASCADE','62426','twins','minRemaining']) {
    const t=examples[k];
    for(const [j,subset] of t.minimum.found.entries()) {
      const rows=t.rows.flatMap(r=>!r[4]||subset.includes(r[0])?[r]:r[3]?[r.slice(0,4)]:[]);
      examples[k+'-core'+j]=control(rows,t.prior);
    }
  }
  for(const [name,t] of Object.entries({examples,table}))
    fs.writeFileSync(__dirname+'/'+name+'.json',JSON.stringify(t)+'\n');
  console.table(Object.fromEntries(Object.entries(table).map(([k,v])=>[k,Object.fromEntries(Object.entries(v).map(([n,t])=>[n,t.kind]))])));
  console.log(Object.keys(examples).length);
}
module.exports={generate,control,matrix,transform,canonical};
if(require.main===module)generate();
