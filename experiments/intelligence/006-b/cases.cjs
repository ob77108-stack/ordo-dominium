'use strict';
// Frozen before tuning. Columns and flags follow 006-A/TACTICS.md.
const {Lab:L}=require('../load.cjs');
const A=require('../tactics.cjs');
const tune=[
['Линейный крейсер на фланге','rA9','fJ9','A9>J9','','win'],
['Погоня за разведчиком','bC3','cH8','C3>H8','H8>G8','entry:H8'],
['Клещи','cE3 cG3','kF4','E3>F4 G3>F4','','sacrifice','b'],
['Защита фрегата','fB4 dD2','rH4','D2>B4','H4>B4','win'],
['Смена контроля','rF1','dF6','F1>F6','','win'],
['Перехват','dC2','cF4','C2>E4','F4>E4','win'],
['Тяжёлый рейд','fC7 kB1','rD5','C7>D5 *>D5','','strike','r'],
['Победа без расхода','bA3 kB7','rH3','A3>H3','','reserve','r'],
['Пустой сектор','fD3','cI7','D3>E5','','hold'],
['Защита сектора','bF6 cG7','rF1','G7>F6','F1>F6','win'],
['Не повторять','rI9','cB9','I9>B9','','win','2'],
['Спасение повтором','cI2','rC9 dB3 bH7','','','draw','2'],
['Уход с линии','kG7','bA7','G7>H8','A7>G7','carrier','r'],
['Приоритет входа','rC1 rJ3','cC3','C1>C3 J3>C3','C3>D3','first:C1:C3'],
['Разрыв опоры','bJ4','rD4 cC3','J4>D4','D4>C4','entry:D4'],
['Отказ от размена','cH4','cG5','H4>I4','G5>H4','safe']
];
const holdout=[
['Финал против двух','rA3 dD6','cH3 fG9','A3>H3 D6>G9','','win'],
['Взятие носителя до расхода','fG2 rA3','kE3','G2>E3 A3>E3','','win','b'],
['Встречное уклонение','fJ1','rJ9','J1>H2','J9>J1','safe'],
['Перекрёстная атака','dJ1 rH1','bH3','J1>H3 H1>H3','','win'],
['Преследование корвета','rC7','cI7','C7>I7','I7>H7','entry:I7'],
['Спорная клетка на краю','fC3','cA2','C3>A2','A2>B2','entry:A2'],
['Жертва ради вторжения','cH8 dF6','bG7','H8>G7 F6>G7','','sacrifice'],
['Сохранить носитель при двух угрозах','kD2','bI2 rD9','D2>C3','I2>D2 D9>D2','carrier','r'],
['Затенённый фрегат','kA1 fE8','dF6','E8>F6 *>F6','','strike','r'],
['Дальняя оборона крыла','kJ9 cC7','rI7','*>C7','I7>C7','strike','r'],
['Вылет переживает гибель носителя','kH2 cC6','rH9 bD7 fF1','C6>D7 *>D7','H9>H2 F1>H2','kill:D7','r'],
['Беречь резерв при перевесе','kI10 rD8','fD3','D8>D3','','reserve','r'],
['Переход контроля без потерь','bG7','fE5','G7>F6','','hold'],
['Второе удержание под угрозой','rE6 cD7','bE9 fJ3','D7>E6','E9>E6','sector'],
['Материал или сектор','rF5','cF10 bJ2','','','sector'],
['Сорвать второе удержание','fG7','cF5','G7>F5','','deny'],
['Крыло в секторе','fC7 kB9','kE6','C7>E6 *>E6','','strike','r'],
['Уничтожение при угрозе сектора','cD4 cF4','bE5','D4>E5 F4>E5','','eliminate'],
['Ждать ничью','cB7','dI3 bG9','','','draw','2'],
['Преимущество против P8','dJ2','fG5','J2>G5','','win','2'],
['Очередь одинаковых нападающих','cC7 cE7','cD8','E7>D8 C7>D8','D8>E8','first:E7:D8'],
['Двойная цепь','cG8 rG2 rI2','dD5 dE4','I2>G2 G2>G8','D5>G8 E4>G2','win'],
['Разрыв защиты','bB8','fG8 cH7','B8>G8','G8>H6','entry:G8'],
['Позиционная угроза','rB3','cI9','B3>I3','','threat']
];
function passes(b,test,r) {
  const [type,from,to]=test.split(':');
  const id=L.live(b).find(h=>h.at===from)?.id;
  if(type==='first') return r.board.some(h=>h.id===id&&h.cell===to);
  if(type==='kill') return r.lossesBySide.blue.includes(id);
  if(type==='eliminate') return r.outcome.winner==='red'&&r.outcome.reason==='elimination';
  if(type==='threat') return r.outcome.winner==='red'||L.live(r).some(h=>h.side==='red'&&
    require('../load.cjs').OD.movement.targets(L.live(r),h).some(t=>t.attack));
  return A.passes(test,r);
}
function setup(task) {
  const [name,red,blue,example,challenge,test,flags]=task;
  const b=L.position(red,blue,flags);
  const witness=A.parse(b,'red',example),reply=A.parse(b,'blue',challenge);
  if(!passes(b,test,L.simulate(b,{red:witness,blue:reply}))) throw Error(name);
  return {name,b,witness,reply,test};
}
module.exports={setup,passes,groups:{dev:A.tasks,tune,holdout}};
if(require.main===module) for(const t of [...tune,...holdout]) try{setup(t);}catch(e){console.log(t[0],e.message);}
