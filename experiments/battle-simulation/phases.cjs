'use strict';
// Only input generation uses a PRNG. A phase index is its own replay key.
const fs=require('node:fs'), vm=require('node:vm'), path=require('node:path');
const assert=require('node:assert/strict');
const {position,reference}=require('./model.cjs');
const OD=vm.runInNewContext(['config','board','movement','deployment'].map(n=>
  fs.readFileSync(path.resolve(__dirname,'../../js',n+'.js'),'utf8')).join('\n')+'\nOD');
const labels=Array.from({length:100},(_,i)=>String.fromCharCode(65+i%10)+(1+Math.floor(i/10)));
const sides=['red','blue'];
const modes=['reference','deployment','attrition','random','attack','support','wings','focus','dense','center'];

function phase(index) {
  let state=(0x041c2026+Math.imul(index+1,0x9e3779b9))>>>0;
  function random() {
    state^=state<<13;state^=state>>>17;state^=state<<5;
    return (state>>>0)/4294967296;
  }
  const pick=a=>a[Math.floor(random()*a.length)];
  function shuffle(a) {
    for(let i=a.length-1;i>0;i--) {
      const j=Math.floor(random()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  }
  const mode=modes[index%modes.length], rows=reference();
  if (mode==='deployment') {
    const deploy=new OD.Deployment();
    for(const side of sides) {
      const pool=shuffle(labels.filter(c=>(side==='red'?'AB':'IJ').includes(c[0])));
      for(const row of rows.filter(s=>s[1]===side)) {
        const c=row[3]=pool.pop();
        deploy.place(row[2],{x:c.charCodeAt(0)-65,y:Number(c.slice(1))-1});
      }
      assert(deploy.ready);
      deploy.confirm();
      if(side==='red') deploy.accept();
    }
  } else if (mode!=='reference') {
    let pool=shuffle(labels.slice());
    if (mode==='dense' || mode==='support') pool=pool.filter(c=>'CDEFGH'.includes(c[0])&&+c.slice(1)>=3&&+c.slice(1)<=8);
    if (mode==='center') {
      // Maximal simultaneous claims on an empty cell. Each ray has one
      // attacker, all four frigates jump and both wings take part.
      const cells={battlecruiser:['D5','F5','E4','E6'],cruiser:['D4','D6','F4','F6'],
        frigate:shuffle(['C4','C6','D3','D7','F3','F7','G4','G6']).slice(0,4)};
      const reserved=new Set(['E5',...Object.values(cells).flat()]);
      pool=pool.filter(c=>!reserved.has(c));
      for(const a of Object.values(cells)) shuffle(a);
      for(const row of rows) row[3]=cells[row[2]]?.pop()||pool.pop();
    } else for(const row of rows) row[3]=pool.pop();
    if (mode==='attrition') {
      const damaged=sides.flatMap(side=>shuffle(rows.filter(s=>s[1]===side)).slice(0,1+Math.floor(15*random())));
      rows.splice(0,rows.length,...damaged);
    }
  }
  const ships=position(rows);
  const options=ships.map(s=>({s,moves:Array.from(OD.movement.targets(ships,s),c=>OD.board.label(c)),
    ally:Array.from(OD.movement.targets(ships,s,true),c=>'+'+c.targetId)}));
  const freq=new Map(), taken=new Set(ships.map(s=>s.at));
  for (const {moves} of options) for(const to of moves) freq.set(to,(freq.get(to)||0)+1);
  const max=Math.max(...freq.values());
  const focus=mode==='center'?'E5':pick([...freq.keys()].filter(c=>freq.get(c)===max));
  const drafts=new Map();
  for (const {s,moves,ally} of options) {
    const enemy=moves.filter(c=>taken.has(c));
    let to;
    if (mode==='random'||mode==='reference'||mode==='deployment'||mode==='attrition') to=pick([...moves,...ally,null]);
    else if ((mode==='center'||mode==='focus') && moves.includes(focus)) to=focus;
    else if (mode==='support' && ally.length && random()<0.86) to=pick(ally);
    else if (mode==='dense' && ally.length && random()<0.25) to=pick(ally);
    else to=pick(enemy.length?enemy:moves.length?moves:ally);
    if (to) drafts.set(s.id,to);
  }
  const records=rows.map(row=>{
    const to=drafts.get(row[0]);
    const target=to?.startsWith('+') && drafts.get(to.slice(1));
    return !to || (target && !target.startsWith('+')) ? row : [...row,to];
  });
  for (const side of sides) {
    if (rows.some(s=>s[1]===side&&s[2]==='carrier') &&
        (['center','wings','dense','support'].includes(mode)||random()<0.4)) {
      const to=mode==='center'?'E5':mode==='support'?pick(rows.filter(r=>r[1]===side))[3]:
        mode==='wings'?pick(rows)[3]:mode==='focus'&&focus?focus:pick(labels);
      records.push([side+'W',side,'airwing',null,to]);
    }
    shuffle(records.filter(r=>r[1]===side&&r[4])).forEach((row,i)=>row.push(i+1));
  }
  return records;
}
module.exports={phase,modes};
