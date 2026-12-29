'use strict';
// A single pass. Wall time spent in a hidden tab is excluded. No access to
// COMMAND, the receipt store or any mutation of the mathematical state.
OD.BattlePlayer=class {
  constructor(snapshot,result) {
    this.timeline=OD.visualTimeline.compile(snapshot,result);
    this.elapsed=0;
    this.previous=null;
    this.frame=OD.visualTimeline.frame(this.timeline,0);
    this.finished=this.timeline.duration===0;
  }
  suspend() {this.previous=null;}
  advance(now) {
    if(this.finished) return false;
    const step=this.previous===null?0:Math.min(OD.battleVisual.maxFrameMs,Math.max(0,now-this.previous));
    this.previous=now;
    this.elapsed=Math.min(this.timeline.duration,this.elapsed+step);
    const old=this.frame;
    this.frame=OD.visualTimeline.frame(this.timeline,this.elapsed);
    this.finished=this.elapsed>=this.timeline.duration;
    return this.frame.fleet.some((u,i)=>old.fleet[i].lost!==u.lost);
  }
};
