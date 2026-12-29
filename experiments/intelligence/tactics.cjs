'use strict';
const {Lab:L}=require('./load.cjs');
const assert=require('node:assert/strict');
const tasks=[
// title, red, blue, witness, hidden challenge, criterion, flags (r/b ready, 2 repeats)
['Прямой удар','bB2','cH2','B2>H2','','win'],
['Отказ от проигрышной атаки','cB2','bC3','B2>A2','','safe'],
['Две атаки на линкор','cB2 cD2','bC3','B2>C3 D2>C3','','win'],
['Поддержать корвет','cC3 rC1','dF6','C1>C3','F6>C3','win'],
['Цепочка под двойным ударом','cC3 rC1 rA1','dF6 dE3','A1>C1 C1>C3','F6>C3 E3>C1','win'],
['Уход от встречной атаки','cB2','bC3','B2>C2','C3>B2','safe'],
['Спорная клетка','rB3','cE3','B3>D3','E3>D3','win'],
['Жертва корвета','cB2 fB5','bC3','B2>C3 B5>C3','','sacrifice'],
['Сохранить носитель','kB2','rH2','B2>B3','H2>B2','carrier','r'],
['Вылет вместе с атакой','cB2 kA9','bC3','B2>C3 *>C3','','strike','r'],
['Удар по носителю после вылета','rB2 rH4','kH2','B2>H2 H4>H2','*>A1','capture','b'],
['Выход в сектор','cD5','cJ8','D5>E5','','hold'],
['Оспорить второе удержание','rA5','cE5','A5>E5','','deny'],
['Удержать вместо погони','bE5','cE9 cJ10','','','sector'],
['Ничья при отставании','cA2','bH8 rI7','','','draw','2'],
['Отказ от ничьей при перевесе','bB2','cH2','B2>H2','','win','2'],
['Прикрытие вместо размена','cD4 cC3','cE3','C3>D4','E3>D4','win'],
['Риск уклонения цели','rB3','cH3','B3>H3','H3>I3','entry:H3'],
['Связка вылета и движения','kB2','cJ2','B2>C3 *>B2','J2>I2','sortie','r'],
['Вылет на оборону','cB2 kA9','bC3','*>B2','C3>B2','strike','r'],
['Сберечь крыло','kB2 bA4','cH4','A4>H4','','reserve','r'],
['Размен последнего корабля','cB2','cC3','B2>C3','','draw'],
['Вторжение фрегата','fC4','cE5','C4>E5','','win'],
['Оспорить сектор без боя','bA6','cE5','A6>E6','','hold'],
['Проигрыш по материалу, победа в секторе','cE5','bJ9 rI10 fH8','','','sector'],
['Оттянуть потерю сектора','cD6','cF5','D6>E6','','deny'],
['Тройная концентрация','cB2 cD2 dA5','bC3 rC1','B2>C3 D2>C3 A5>C3','C1>C3','win'],
['Защита двумя кораблями','cC3 rC1 dA5','bH3 fD5','C1>C3 A5>C3','H3>C3 D5>C3','win'],
['Эвакуация с линии огня','fA1','bA8','A1>B3','A8>A1','safe'],
['Встречный проход','rA2','rH2','A2>H2','H2>A2','entry:H2'],
['Удар после расхода крыла','kC4 cB2','bC3','C4>C3 B2>C3','','win'],
['Дальний перехват центра','dA1','cJ8','A1>E5','','hold'],
['Срыв победы крылом','cD4 kB2','bE5','*>E5 D4>E5','','strike','r'],
['Спасение от размена','cB2','cC3','B2>A2','C3>B2','safe'],
['Второе удержание под атакой','rE5 cD4','bJ5','D4>E5','J5>E5','win']
];
function parse(b,s,orders) {
  const list=L.actions(b,s),ships=L.live(b);
  return orders?orders.split(' ').map(str=>{
    const [from,to]=str.split('>');
    const a=list.find(a=>a.to===to&&(from==='*'?L.wing(a):!L.wing(a)&&a.shipId===ships.find(h=>h.at===from)?.id));
    assert.ok(a,str);return a;
  }):[];
}
function passes(test,r) {
  const {winner,reason}=r.outcome,win=winner==='red',safe=winner!=='blue'&&!r.lossesBySide.red.length;
  const carrier=L.live(r).some(h=>h.type==='carrier'&&h.side==='red');
  if(test.startsWith('entry:')) return safe&&L.live(r).some(h=>h.side==='red'&&h.at===test.slice(6));
  return {win,safe,carrier:carrier&&safe,deny:winner!=='blue',draw:winner==='draw',
    hold:r.dominium.holder==='red',sector:win&&reason==='DOMINIUM',
    sacrifice:win&&r.lossesBySide.red.some(id=>id.includes('corvette')),
    strike:win&&r.wings.red.launched,capture:win&&r.wings.blue.launched,
    reserve:win&&!r.wings.red.spent,sortie:safe&&r.wings.red.launched&&r.positions.some(h=>h.id==='red:carrier0'&&h.basis==='ENTRY')
  }[test];
}
function setup(task) {
  const [name,red,blue,example,challenge,test,flags]=task;
  const b=L.position(red,blue,flags);
  const witness=parse(b,'red',example),reply=parse(b,'blue',challenge);
  const result=L.simulate(b,{red:witness,blue:reply});
  assert.ok(passes(test,result),name+' '+JSON.stringify([result.outcome,result.board]));
  return {b,witness,reply,test};
}
const methods={random:{algorithm:'random'},greedy:{algorithm:'greedy'},mean:{method:'mean'},
  maximin:{method:'maximin'},regret:{method:'regret'},hybrid:{},material:{materialOnly:true}};
function run() {
  const totals=Object.fromEntries(Object.keys(methods).map(k=>[k,0]));
  const lines=tasks.map((task,i)=>{
    const {b,reply,test}=setup(task);
    const marks=Object.entries(methods).map(([m,opts])=>{
      const {plan}=L.decide(L.observe(b,'red'),{...opts,seed:i+1});
      const ok=passes(test,L.simulate(b,{red:plan,blue:reply}));
      totals[m]+=Number(ok);
      return ok?'+':'–';
    });
    const [name,red,blue,p,q,t,f]=task;
    return '| '+[i+1,name,red,blue,f||'–',p||'∅',q||'∅',t,marks.join(' ')].join(' | ')+' |';
  });
  console.log(lines.join('\n'));console.log(totals);
}
if(require.main===module) run();
module.exports={setup,tasks,passes,parse};
