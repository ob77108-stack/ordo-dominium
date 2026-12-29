'use strict';
(()=>{
  const {point,bySide,positionKey}=OD.command;
  const types={c:'corvette',f:'frigate',d:'cruiser',r:'battlecruiser',b:'battleship',k:'carrier'};
  function position(red,blue,flags='') {
    const read=str=>str.split(' ').map(t=>({type:types[t[0]],...point(t.slice(1))}));
    const b=Lab.reveal({red:read(red),blue:read(blue)},bySide(s=>!flags.includes(s[0])));
    if(flags.includes('2')) {
      b.history=[[positionKey(Lab.live(b),b.dominium,[b.spent.red,b.spent.blue]),2]];
      b.round=3;
    }
    return b;
  }
  function samples() {
    const start=Lab.opening(42);
    const middle=position('cC4 cB2 cF7 fD7 fB6 dC3 dG9 rE2 rA6 bD4 kB1',
      'cG5 cH2 cD8 fF4 fH8 dI3 dH6 rE9 rJ7 bG7 kI10');
    return {start,middle,sparse:position('rB1 fD3 cG4 kA9','dD8 cF3 bH9 fI4'),
      sector:position('fC4 cD6 kB2','rE5 cH7'),air:{...middle,spent:bySide(()=>false)}};
  }
  Object.assign(Lab,{position,samples});
})();
