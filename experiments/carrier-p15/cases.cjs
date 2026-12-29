'use strict';
const assert=require('node:assert/strict');
const {byModel,models,flags,run,allowed}=require('./gate.cjs');
const {named,context}=require('../resolution-p14/inputs.cjs');
const {transform}=require('../resolution-p14/audit.cjs');
const {initial}=require('../battle-simulation/dominium-p7.cjs');
const {submit}=require('../command-p12/common.cjs');
const {find}=require('../resolution-p14/read.cjs');
const {hold}=require('../command-p12/tactics.cjs');
const {outcomes}=require('./replay.cjs');
const R='red',B='blue',H='carrier',T='battleship',K='cruiser',L='battlecruiser',V='corvette',F='frigate',W='airwing';
const p=['P',R,H,'A1'],q=['Q',B,H,'F5'],t=['T',B,T,'E5'],w=['W',R,W,null,'E5',1],
  cover=[...q,'+T',1],k=['K',R,K,'D4','E5',2],l=['L',R,L,'E1','E5',3],
  z=['Z',B,W,null,'E5',2],victim=['Q',B,H,'E5'],h=['P',R,H,'D5'];
const attacks=[[T,'E1'],[L,'J5'],[K,'C3'],[F,'D3'],[V,'F6']];
const assaults=attacks.map(([kind,at],i)=>['R'+i,R,kind,at,'E5',i+1]);
const cases={
  friendlyAttack:[p,w,t,[...q,'E5',1]],
  noCover:[p,w,t,q],
  support:[p,w,t,cover],
  twoWings:[p,w,t,cover,z],
  thirdDefense:[p,w,t,cover,k],
  redPair:[[...h,'E5',2],w,t,q],
  moving:[p,w,[...t,'E4',1],q],
  movingAndCovered:[p,w,[...t,'E4',2],cover],
  lostInAttack:[['P',R,H,'E4'],w,[...t,'E4',1],q],
  overwhelmed:[p,w,t,cover,k,l],
  simultaneous:[p,w,t,cover,z,k,l],
  // T supports a different battle. Loss at home suppresses that order.
  relay:[p,w,[...t,'+S',1],q,['S',B,V,'F6'],k,['Y',R,L,'F9','F6',3]],
  // No one targeted a carrier at COMMAND.
  thirdVacancy:[[...h,'E5',1],[...q,'E5',1]],
  concentration:[[...h,'E5',2],w,[...q,'E5',1]],
  ambush:[p,w,l,[...q,'E5',1]],
  defendCarrier:[victim,['S',B,V,'D4','+Q',1],assaults[0],assaults[1]],
  killWithCover:[victim,['S',B,V,'D4','+Q',1],assaults[0],assaults[1],assaults[3]],
  twoAxes:[victim,assaults[0],assaults[1],['U',B,V,'J9']],
  equalSupport:[victim,['S',B,V,'D4','+Q',1],['U',B,V,'F6','+Q',2],assaults[0]],
  afterLaunch:[victim,['Z',B,W,null,'J9',1],assaults[0],assaults[1],
    ['Y',B,K,'I8','J9',2],['D',R,L,'J9']],
  supportAttacker:[victim,assaults[0],['S',R,V,'D2','+R0',2]],
  supportCycle:[['P',R,H,'D5','+T',1],['T',R,T,'E5','+P',2],q],
  through:[p,['Q',B,H,'C3'],['T',B,T,'F6'],['W',R,W,null,'F6',1]],
  detour:[p,['Q',B,H,'C3'],['W',R,W,null,'C3',1]],
  evacuated:[p,w,[...victim,'F5',1]],
  hold:[['P',R,H,'E5'],['Q',B,H,'D4']],
  disrupt:[['P',R,H,'E5'],['Q',B,H,'D4','E5',1]],
  reverseWin:[['P',R,H,'E5'],['Q',B,H,'D4','E5',1],['Z',B,W,null,'E5',2]],
  carrierDuel:[['P',R,H,'E5','F5',1],['Q',B,H,'F5','E5',1],
    ['W',R,W,null,'F5',2],['Z',B,W,null,'E5',2]],
  onlyHulls:[['P',R,H,'E5','F5',1],['Q',B,H,'F5','E5',1]],
  onlyWings:[['P',R,H,'E5'],['Q',B,H,'F5'],['W',R,W,null,'F5',1],['Z',B,W,null,'E5',1]],
  independent:[...named.diagonal,['P',R,H,'J10','I10',3],['Q',B,H,'I10']],
  symmetricL:[p,['Q',B,H,'J1'],['A',R,L,'E5','F5',1],['X',B,L,'F5','E5',1],
    ['W',R,W,null,'F5',2],['Z',B,W,null,'E5',2]],
  holdL:[p,['Q',B,H,'J10'],['C',R,V,'F6'],['A',R,L,'E5','F5',1],['X',B,L,'F5','E5',1],
    ['W',R,W,null,'F5',2],['Z',B,W,null,'E5',2]],
  otherDraw:[['R',R,L,'D5','E5',1],['B',B,L,'F5','E5',1]],
  ...Object.fromEntries(['exchange','first','second','wingPivot','tree','nested','diagonal','central',
    'twins','flipWinner','blockade','paradox','mirrored','mismatch','sector','sectorSwap'].map(id=>[id,named[id]]))
};
for(const [i,[kind,at]] of attacks.entries()) {
  cases['mirror-'+kind]=[p,['Q',B,H,'J10'],['A',R,kind,at,'E5',1],['X',B,kind,'E5',at,1],
    ['W',R,W,null,'E5',2],['Z',B,W,null,at,2]];
  cases['hit-'+kind]=[victim,assaults[i]];
  cases['target-'+kind]=[[...h,'E5',2],w,['X',B,kind,'E5'],q];
  cases['wing-'+kind]=[p,w,['X',B,kind,'E5'],q];
}
function sample(rows,prior=initial) {
  const a=run(rows,'A',{prior});
  if(a.kind!=='INVALID') {
    assert(submit(rows).ok);
    for(const mode of ['reverse','rename','flip']) transform({rows,prior,id:'control',source:'P15'},a,mode);
  }
  const policy=byModel(m=>{
    const v=run(rows,m,{prior});
    if(v.kind==='INVALID')return 'INVALID';
    assert.deepEqual(v.groups,a.groups);
    assert.deepEqual(v.outcomes,a.outcomes);
    assert.deepEqual(v.states.map(t=>({...t,rules:null})),a.states.map(t=>({...t,rules:null})));
    return v.kind;
  });
  return {rows,prior,mask:flags(rows),policy,baseline:a};
}
async function generate() {
  const data={};
  for(const [id,rows] of Object.entries(cases))data[id]=sample(rows,
    ['hold','disrupt','reverseWin','holdL'].includes(id)?hold(R):context(id));
  for(const [name,v] of Object.entries(require('../resolution-p14/controls.json').minimum))
    data['min-'+name]=sample(v.result.rows,v.result.prior);
  for(const n of [4,15,74,177,212,301,9110,11548,41505,38178,61252]) {
    const t=await find(n);
    data[n]=sample(t.rows,t.prior);
  }
  return data;
}
module.exports={generate,cases,sample,assaults,victim};
if(require.main===module)generate().then(result=>{
  require('node:fs').writeFileSync('cases.json',JSON.stringify(result,null,2)+'\n');
  for(const [id,t] of Object.entries(result)) {
    const p=t.baseline;
    console.log(id,t.mask,t.policy.A,p.kind!=='INVALID'?outcomes(p,'strict').map(u=>
      [u.board.map(v=>v[0]+v[3]).join(','),u.score.winner||u.control||'-'].join(' ')).join(' / '):'');
  }
});
