'use strict';
// Names, fleets, one feasible example, unseen reply, criterion, flags.
const {Lab:L,OD}=require('../006-b/load.cjs');
const {parse}=require('../tactics.cjs');
const {passes}=require('../006-b/cases.cjs');
const cases=[
['Паритет на краю','rA2 cC2 fB6 kA9','rJ9 cH9 fI5 kJ2','A2>A5','','progress','2'],
['Развитие до повтора','bC3 fD1 dA7 cB8','cH8 fG4 dJ3 cI8','C3>H8','','gain','2'],
['Выход из взаимного прикрытия','dB3 cC4 rB8 fA2','cF7 cH9 cI2 cJ8','B8>F8','','progress','2'],
['Повтор под угрозой','cJ8','bC1 rD3 kH2','','','draw','2'],
['Обмен последними','fC8','fE7','C8>E7','','draw'],
['Победа вместо повтора','fH4','cF3','H4>F3','','win','2'],
['Две лёгкие цели','cF7 cH7','rG8','H7>G8 F7>G8','','sacrifice'],
['Сорвать контроль ценой корвета','cE4 fH6','bF5','E4>F5 H6>F5','','sacrifice'],
['Закрыть рубеж','cD7 rE6','bJ6 fJ9','D7>E6','J6>E6','sectorSac'],
['Сохранить угрозу после размена','cB8 fA6 rA2','bC7 cJ8','B8>C7 A6>C7 A2>J2','','sacThreat'],
['Отказ от невыгодной жертвы','cC9','kD8','C9>B9','D8>C9','safe'],
['Удар крыла по флагману','cH3 kA1','bI4','H3>I4 *>I4','','strike','r'],
['Потеря носителя','cC3 kH8','bD4 rH1 fJ7','C3>D4 *>D4','H1>H8 J7>H8','kill:D4','r'],
['Спасти линейный крейсер','rA6 kH8','bF6','*>A6','F6>A6','strike','r'],
['Крыло в секторе','dB2 kI10','kE5','B2>E5 *>E5','','strike','r'],
['Сохранить резерв при взятии','rG9 kC2','dG3','G9>G3','','reserve','r'],
['Уничтожить готовый носитель','dC8 fH6','kF5','C8>F5 H6>F5','','win','b'],
['Разорвать две линии','cD3 rD1 rH1','dG6 dB3','H1>D1 D1>D3','G6>D3 B3>D1','win'],
['Прикрытие на краю','cI5 rI10 dF7','dF2 rA10','F7>I10 I10>I5','F2>I5 A10>I10','win'],
['Двойной удар в ответ','bD4 rB2','fF5 cG5','D4>F6 B2>B3','F5>D4','safe'],
['Удар в спорную клетку','rI6','cB6','I6>C6','B6>C6','win'],
['Ловушка на отходе','bB7','cG7','B7>F7','G7>F7','win'],
['Приоритет входа','rA4 rI8','cI4','I8>I4 A4>I4','I4>H4','first:I8:I4'],
['Отнять второй контроль','dH3','cE6','H3>E6','','win'],
['Удержать вместо атаки','bF6','cI9 dA9','','','sector'],
['Центр под прикрытием','rB6 cD4','fJ9','B6>E6','','hold'],
['Уход от поражения в центре','cG6','cE5','G6>F6','','deny'],
['Выбор победы уничтожением','kE6','cF7','E6>F7','','eliminate'],
['Линия для двух атак','rA4 rI8','cF7','A4>F4 I8>I7','','joint'],
['Перехват последнего','dI1','cC7','I1>C7','C7>B7','entry:C7'],
['Создать угрозу на фланге','fA1','cD4','A1>B3','','progress'],
['Тяжёлый прорыв','fB5 cE3 dG7','kD4 rD9','B5>D4 E3>D4 G7>D4','D9>D4','win']
];
function check(b,t,r) {
  const live=L.live(r),hit=live.filter(h=>h.side==='red').flatMap(h=>OD.movement.targets(live,h).filter(p=>p.attack).map(OD.board.label));
  const sacrifice=r.lossesBySide.red.some(id=>id.includes('corvette'));
  if(t==='progress') return !r.outcome.winner&&!r.lossesBySide.red.length&&hit.length>0;
  if(t==='joint') return !r.outcome.winner&&new Set(hit).size<hit.length;
  if(t==='gain') return r.lossesBySide.blue.length>r.lossesBySide.red.length;
  if(t==='sectorSac') return sacrifice&&passes(b,'sector',r);
  if(t==='sacThreat') return sacrifice&&hit.length>0&&r.lossesBySide.blue.length>0;
  return passes(b,t,r);
}
function decode(task) {
  const [name,r,s,p,q,test,flags]=task,b=L.position(r,s,flags);
  const witness=parse(b,'red',p),reply=parse(b,'blue',q);
  if(!check(b,test,L.simulate(b,{red:witness,blue:reply}))) throw Error(name);
  return {name,b,witness,reply,test};
}
module.exports={cases,check,decode};
if(require.main===module) for(const [i,t] of cases.entries()) try{decode(t);}catch(e){console.log(i+1,t[0],e.message);}
