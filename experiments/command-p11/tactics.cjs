'use strict';
const {check,shape}=require('./replay.cjs');
const {prepare}=require('../battle-simulation/finality-p10.cjs');
const assert=require('node:assert/strict');
const R='red',B='blue',V='corvette',K='cruiser',L='battlecruiser',H='carrier',T='battleship';
const cells=['D4','E4','E5','D5'],attackers=['C3','F3','F6','C6'];
const star=[['A',R,H,'E5'],['B',R,V,'D4','+A',1],['C',R,V,'F4','+A',2],
  ['D',R,L,'E2','+A',3],['X',B,L,'E8','E5',1],['Y',B,V,'C3','D4',2],['Z',B,V,'G3','F4',3]];
function formation(types,targets,enemy) {
  return types.map((type,i)=>['r'+i,R,type,cells[i],...(targets[i]==null?[]:['+r'+targets[i],i+1])])
    .concat(enemy.flatMap((type,i)=>type?[['b'+i,B,type,attackers[i],cells[i],i+1]]:[]));
}
const legal=a=>[V,K,L,H,T].every((t,i)=>a.filter(u=>u===t).length<=[8,2,2,1,1][i]);
function* products(options,items=[]) {
  if(!options.length) {if(legal(items)) yield items;return;}
  for(const t of options[0]) yield* products(options.slice(1),[...items,t]);
}
function trials() {
  const tests={triangle:[[1,2,0],[[L,T,H],[L,T,H],[K,V,T,H]]],
    chain:[[1,2,null],[[L,T,H],[L,T,H],[K,V,T,H]]],
    fan:[[1,null,1],[[L,T,H],[L,T,H],[L,T,H]]],
    chain4:[[1,2,3,null],[[L,T,H],[L,T,H],[L,T,H],[L,T,H]]],
    ring4:[[1,2,3,0],[[L,T,H],[L,T,H],[L,T,H],[L,T,H]]]};
  const data={};
  for(const [name,[targets,classes]] of Object.entries(tests)) {
    const d=data[name]={n:0,types:{},samples:{}};
    for(const units of products(classes))
      for(const attacks of products(classes.map(()=>[null,V,K,H,T]))) {
        if(attacks.filter(Boolean).length>3) continue;
        const rows=formation(units,targets,attacks),p=prepare(rows);
        const kind=p.A?'UNIQUE':p.B?'SAME':p.groups.some(g=>g.kind==='EMPTY')?'EMPTY':'SPLIT';
        d.n++;d.types[kind]=(d.types[kind]||0)+1;
        d.samples[kind]??=check(rows);
        d.shape??=shape(rows);
      }
  }
  const fans=[];
  for(let m=0;m<8;m++) for(let n=0;n<8;n++) {
    const rows=star.map((t,i)=>i===0||((i<4?m:n)&(1<<((i-1)%3)))?t:t.slice(0,4));
    const v=check(rows);assert(!shape(rows).relay);
    fans.push({m,n,...v});
  }
  return {data,fans};
}
if(require.main===module) console.log(JSON.stringify(trials(),null,2));
module.exports={star,formation,trials};
