'use strict';
// Scripted illustration only. No orders, combat or collision rules.
OD.Demo = class {
  phase='Развёртывание';
  ships=[];
  moving=new Map();
  blast=null;
  losses=0;
  constructor(compare=false) { this.compare=compare; this.reset(); }
  reset() {
    this.ships=[];
    this.losses=0;
    const rear=['frigate','cruiser','battlecruiser','carrier','battleship','battlecruiser','cruiser','frigate'];
    for(const side of OD.sides) {
      const x=side==='red'?0:9;
      rear.forEach((type,i)=>{
        this.ships.push({side,type,x,y:i+1});
        this.ships.push({side,type:'corvette',x:x===0?1:8,y:i+1});
      });
    }
    if(this.compare) {
      // Place one of each class on parallel clear lanes, preserving both rosters.
      const red=this.ships.filter(s=>s.side==='red');
      const front=Object.keys(OD.classes);
      const rest=red.map(s=>s.type);
      for(const type of front) rest.splice(rest.indexOf(type),1);
      red.forEach(s=>{ s.type=(s.x===1 && front[s.y-1]) || rest.shift(); });
    }
  }
  static duration(type) {
    return (OD.classes[type].travel+OD.settleMs)*OD.demoDuration[type];
  }
  // The visual arc and heading never enter the board state.
  static pose(type,from,to,elapsed) {
    const {travel,arc,sway}=OD.classes[type];
    elapsed/=OD.demoDuration[type];
    const t=Math.max(0,Math.min(1,elapsed/travel));
    const p=t*t*t*(10+t*(-15+6*t));
    const speed=16*t*t*(1-t)*(1-t); // normalized derivative of smootherstep
    const dx=to.x-from.x,dy=to.y-from.y;
    const direction=Math.sign(dx);
    const bend=direction*arc*Math.sin(Math.PI*p)**2;
    const tangent=dy+direction*arc*Math.PI*Math.sin(2*Math.PI*p);
    const turn=Math.atan2(tangent,dx)-(direction<0?Math.PI:0);
    const shortest=Math.atan2(Math.sin(turn),Math.cos(turn));
    const settle=Math.min(1,Math.max(0,elapsed/(travel+OD.settleMs)));
    const roll=sway*Math.PI/180*Math.sin(5*Math.PI*settle)
      *Math.sin(Math.PI*settle)**2*Math.exp(-settle);
    return {
      x:t===1?to.x:from.x+dx*p,
      y:t===1?to.y:from.y+dy*p+bend,
      angle:settle===1?0:shortest+roll,
      thrust:OD.engineIntensity*speed
    };
  }
  advance(refresh,paint) {
    if(this.phase==='WEGO') return;
    if(this.phase!=='Планирование') {
      if(this.losses===2 || this.compare) this.reset();
      this.phase='Планирование';
      refresh();
      return;
    }
    this.phase='WEGO';
    const side=this.losses===0?'red':'blue';
    const participants=this.compare
      ? this.ships.filter(s=>s.x===1 && s.y<=6)
      : [this.ships.find(s=>s.side===side && s.type==='corvette' && s.y===(side==='red'?4:5))];
    const moves=participants.map(ship=>({
      ship, from:{x:ship.x,y:ship.y},
      to:{x:ship.x+(ship.side==='red'?3:-3),y:ship.y}
    }));
    const impact=350+Math.max(...participants.map(s=>OD.Demo.duration(s.type)));
    const end=impact+(this.compare?0:700);
    const start=performance.now();
    refresh();
    const tick=now=>{
      const t=now-start;
      this.ms=t;
      for(const {ship,from,to} of moves) {
        const elapsed=t-350;
        if(elapsed>=OD.classes[ship.type].travel*OD.demoDuration[ship.type]) Object.assign(ship,to);
        if(elapsed>=OD.Demo.duration(ship.type)) this.moving.delete(ship);
        else this.moving.set(ship,{type:ship.type,side:ship.side,...OD.Demo.pose(ship.type,from,to,elapsed)});
      }
      const ship=participants[0];
      if(!this.compare && t>=impact && !ship.lost) {
        ship.lost=true;
        this.losses++;
        refresh();
      }
      this.blast=ship.lost?{ship,age:(t-impact)/700}:null;
      if(t<end) { paint(); requestAnimationFrame(tick); }
      else { this.blast=null; this.phase='Итоги WEGO'; refresh(); }
    };
    requestAnimationFrame(tick);
  }
};
