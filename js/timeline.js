'use strict';
// A single immutable receipt is compiled into clips in board coordinates.
// Scheduling uses the maximum finish time of actual parents, never a global cursor.
OD.visualTimeline=(()=>{
  const point=OD.command.point;
  const key=unit=>unit[0]+':'+unit[1];
  const battleKey=e=>e.engagementId.join(':');
  const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
  const delta=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const wing=a=>a.type==='airwing';
  const heading=(a,from,to)=>delta(angle(from,to)-(a.side==='blue'?Math.PI:0));
  const pose=(p,angle=0)=>({x:p.x,y:p.y,angle});
  const hostile=e=>['VICTORY','MUTUAL'].includes(e.payload.result);

  function compile(snapshot,result) {
    const cfg=OD.battleVisual,events=result.events;
    if(snapshot.wegoId!==result.wegoId||events[0]?.type!=='WEGO_STARTED') throw Error('Wrong visual receipt');
    const tracks=new Map(),engagements=new Map(),grants=new Set(),contacts=new Set();
    const clocks=new Map(),effects=[],slots=[];
    const hulls=new Map(snapshot.hulls.map(u=>[u.id,u]));
    function track(unit,type,side,origin) {
      const initial=pose(point(origin));
      const a={unit,type,side,origin,initial,last:initial,end:0,clips:[],death:null,removed:null};
      tracks.set(key(unit),a);
      return a;
    }
    for(const {id,cell} of snapshot.board) {
      const {type,side}=hulls.get(id);
      track(['HULL',id],type,side,cell);
    }
    // Read a battle's full cast and entitlements before staging any movement.
    for(const e of events) {
      const p=e.payload;
      if(e.type==='WING_LAUNCHED') track(p.unit,'airwing',p.unit[1],p.origin);
      if(e.type==='ENGAGEMENT_STARTED') engagements.set(battleKey(e),{cast:[],cell:e.cell});
      if(e.type==='UNIT_PARTICIPATED') engagements.get(battleKey(e)).cast.push({actor:tracks.get(key(p.unit)),role:p.role});
      if(e.type==='ENGAGEMENT_RESOLVED') {
        const battle=engagements.get(battleKey(e));
        battle.fighting=hostile(e);
        battle.casualties=new Set(p.casualties.map(key));
      }
      if(e.type==='ENTRY_GRANTED') grants.add(key(p.unit));
      if(e.type==='CONTACT_STARTED') contacts.add(key(p.claimant));
    }
    function clip(a,kind,start,ms,to,extra={}) {
      if(a.death||a.removed||start<a.end||!Number.isFinite(ms)||ms<0) throw Error('Invalid visual track');
      const end=start+ms;
      a.clips.push({kind,start,end,from:a.last,to,...extra});
      a.last=to;a.end=end;
      return end;
    }
    function turn(a,start,direction,settling=false) {
      const amount=delta(direction-a.last.angle);
      if(Math.abs(amount)<.001) return start;
      const duration=wing(a)?200:(settling?cfg.settleTurnMs:cfg.turnMs)*OD.demoDuration[a.type];
      return clip(a,'turn',start,duration*(.45+.8*Math.abs(amount)/Math.PI),pose(a.last,direction),{amount});
    }
    function travel(a,start,to,closing=false) {
      const distance=dist(a.last,to);
      if(distance<.00001) return start;
      const direction=heading(a,a.last,to);
      const begin=turn(a,start,direction);
      const ms=wing(a)?cfg.wingEntryMs:OD.Demo.duration(a.type)*cfg.travelScale*
        (closing?.34:Math.min(1.6,Math.max(.67,Math.sqrt(distance/3))));
      return clip(a,wing(a)?'flight':'move',begin,ms,pose(to,direction),{distance});
    }
    function effect(kind,start,ms,e,extra) {
      const end=start+ms;
      effects.push({kind,start,end,eventId:e.eventId,cell:e.cell,...extra});
      return end;
    }

    // A firing line short of the cell keeps the opposing silhouettes apart.
    // Only a realized entry can take a hull to the actual centre.
    function approach(a,battle) {
      const target=point(battle.cell),origin=a.initial;
      const bearing=dist(origin,target)?angle(target,origin):(a.side==='red'?Math.PI:0);
      const home=battle.cast.some(p=>p.role==='HOME')||contacts.has(key(a.unit));
      const offset=wing(a)?-.79:home?.18:.26;
      const r=wing(a)?.81:Math.min(dist(origin,target)*.9,home?cfg.firingDistance:.82);
      return {x:target.x+r*Math.cos(bearing+offset),y:target.y+r*Math.sin(bearing+offset)};
    }
    function stage(e,b,start) {
      const target=point(e.cell);
      let end=start;
      for(const {actor:a,role} of b.cast) {
        if(a.death||a.removed) throw Error('Action after destruction');
        if(wing(a)) {end=Math.max(end,a.end);continue;}
        if(role==='HOME'||role==='SUPPORT'||e.engagementId[1]==='CONTACT') continue;
        const id=key(a.unit);
        if(b.casualties.has(id)||contacts.has(id)||(b.fighting&&grants.has(id))) {
          end=Math.max(end,travel(a,start,approach(a,b)));
        } else if(!grants.has(id)) {
          const aimed=turn(a,start,heading(a,a.last,target));
          end=Math.max(end,aimed);
          if(!b.fighting) end=Math.max(end,effect('commit',aimed,cfg.launchMs,e,{actor:a,from:a.last}));
        }
      }
      // Aim from the actual staging positions. An unopposed support has a
      // shield signal instead of a shot directed towards its ally.
      for(const {actor:a,role} of b.cast) {
        const rival=b.cast.find(p=>p.actor.side!==a.side)?.actor;
        const aim=rival?.last??(role==='SUPPORT'?target:null);
        if(aim&&dist(a.last,aim)>.01)
          end=Math.max(end,turn(a,Math.max(a.end,start),heading(a,a.last,aim)));
      }
      return end;
    }
    function exchange(e,b,start) {
      const cast=b.cast,contact=e.engagementId[1]==='CONTACT';
      const duration=b.fighting?(contact?cfg.contactMs:cfg.volleyMs):
        cast.some(p=>p.role==='SUPPORT')?cfg.supportMs:0;
      for(const [i,{actor:a,role}] of cast.entries()) {
        if(role==='SUPPORT') effect('support',start,duration,e,{actor:a,from:a.last,to:point(e.cell)});
        if(!b.fighting) continue;
        const foes=cast.filter(p=>p.actor.side!==a.side);
        const shots=contact?cfg.salvos-1:cfg.salvos;
        const spacing=(duration-cfg.pulseMs)/(shots-.3);
        for(let j=0;j<shots;j++) {
          const enemy=foes[(i+j)%foes.length].actor;
          const time=start+spacing*(j+.65*i/cast.length);
          effect('fire',time,cfg.pulseMs,e,{actor:a,enemy,from:a.last,to:enemy.last,role,burst:j});
        }
      }
      for(const {actor:a} of cast) {
        if(b.casualties.has(key(a.unit))||grants.has(key(a.unit))||wing(a)) continue;
        // Hold the firing pose until the final pulse. A subsequent layer
        // starts from this heading, without a snap back to the fleet axis.
        a.end=Math.max(a.end,start+duration);
      }
      // A fatally hit attacker carries momentum into the near edge of
      // the engagement cell. Supporters and defenders stay on their hulls.
      let end=start+duration;
      const target=point(e.cell);
      for(const {actor:a,role} of cast) {
        if(role==='HOME'||role==='SUPPORT'||!b.casualties.has(key(a.unit))) continue;
        const d=dist(a.last,target);
        if(d<=cfg.approachRadius) continue;
        const q=cfg.approachRadius/d;
        const to=pose({x:mix(target.x,a.last.x,q),y:mix(target.y,a.last.y,q)},a.last.angle);
        const ms=wing(a)?cfg.impactMs*.5:cfg.impactMs*OD.demoDuration[a.type];
        end=Math.max(end,clip(a,'drift',start+duration,ms,to));
      }
      return end;
    }

    for(const e of events) {
      const p=e.payload,a=p.unit&&tracks.get(key(p.unit));
      let start=0;
      for(const id of e.dependsOn) {
        if(!clocks.has(id)) throw Error('Missing visual dependency');
        start=Math.max(start,clocks.get(id));
      }
      let end=start;
      switch(e.type) {
        case 'WING_LAUNCHED': {
          const battle=engagements.get(e.cell+':PRIMARY'),to=approach(a,battle);
          const distance=dist(a.initial,to),direction=heading(a,a.initial,to);
          const duration=cfg.flightMs+cfg.wingMsPerCell*distance;
          clip(a,'flight',start,duration,pose(to,direction),{distance,launch:true});
          effect('launch',start,cfg.launchMs,e,{actor:a,from:a.initial});
          end=start+cfg.launchMs;
          break;
        }
        case 'LAYER_STARTED':
          if(e.layer>1&&start>0) end+=cfg.layerGapMs;
          break;
        case 'ENGAGEMENT_STARTED':
          end=stage(e,engagements.get(battleKey(e)),start);
          break;
        case 'ENGAGEMENT_RESOLVED':
          end=exchange(e,engagements.get(battleKey(e)),start);
          break;
        case 'UNIT_DESTROYED': {
          const scale=wing(a)?.44:OD.classes[a.type].scale;
          end=effect('blast',start,cfg.blastMs*(.63+.29*scale),e,
            {actor:a,from:a.last,scale,role:p.role,contact:e.engagementId[1]==='CONTACT'});
          a.death={start,end,cell:e.cell,role:p.role};
          break;
        }
        case 'ENTRY_RESOLVED':
          if(p.realized) {
            end=travel(a,start,point(e.cell),dist(a.initial,a.last)>.001);
            if(!wing(a)) end=turn(a,end,0,true);
          }
          break;
        case 'UNIT_PLACED':
          if(dist(a.last,point(p.to))>.00001||a.death) throw Error('Visual placement mismatch');
          if(!wing(a)) end=Math.max(start,turn(a,a.end,0,true));
          break;
        case 'WING_REMOVED':
          if(!a.death) {
            end=start+cfg.wingHoldMs+cfg.wingFadeMs;
            a.fade=end-cfg.wingFadeMs;
          }
          a.removed=end;
          break;
      }
      if(!Number.isFinite(end)) throw Error('Invalid visual time');
      clocks.set(e.eventId,end);
      slots.push({eventId:e.eventId,start,end});
    }
    const duration=Math.max(0,...clocks.values());
    // Previous casualties belong only to the roster, never to a visual track.
    const priorLosses=snapshot.hulls.filter(h=>!h.alive).map(({id,type,side})=>({id,type,side,lost:true}));
    return {duration,tracks:[...tracks.values()],effects,slots,priorLosses};
  }

  const smooth=t=>t*t*t*(10+t*(-15+6*t));
  const mix=(a,b,t)=>a+(b-a)*t;
  function sample(a,ms) {
    let current=a.initial;
    for(const c of a.clips) {
      if(ms<c.start) break;
      if(ms>=c.end) {current=c.to;continue;}
      const t=(ms-c.start)/(c.end-c.start),p=smooth(t);
      const {from,to}=c;
      if(c.kind==='drift') return {x:mix(from.x,to.x,p),y:mix(from.y,to.y,p),angle:from.angle};
      if(c.kind==='turn') return pose(from,from.angle+c.amount*p);
      if(c.kind==='flight') {
        const q=c.launch?1-(1-t)**2:p;
        const bend=(c.launch?.36:.06)*Math.sin(Math.PI*q);
        const dir=to.angle+(a.side==='blue'?Math.PI:0);
        return {x:mix(from.x,to.x,q)-Math.sin(dir)*bend,y:mix(from.y,to.y,q)+Math.cos(dir)*bend,
          angle:to.angle+Math.atan2(bend*Math.PI*Math.cos(Math.PI*q),c.distance),
          alpha:c.launch?Math.min(1,t*6):1,thrust:OD.engineIntensity*.6*Math.sin(Math.PI*t)};
      }
      // Reuse the approved demo curve in a local longitudinal frame, then
      // rotate its arc, tangent, residual roll and engine envelope into world space.
      const local=OD.Demo.pose(a.type,{x:0,y:0},{x:c.distance,y:0},t*OD.Demo.duration(a.type));
      const dx=(to.x-from.x)/c.distance,dy=(to.y-from.y)/c.distance;
      return {x:from.x+dx*local.x-dy*local.y,y:from.y+dy*local.x+dx*local.y,
        angle:from.angle+local.angle,thrust:local.thrust};
    }
    return current;
  }
  function frame(timeline,ms) {
    const fleet=[...timeline.priorLosses],ships=[],airborne=[];
    for(const a of timeline.tracks) {
      const {type,side,death}=a,air=wing(a);
      if(air&&ms>=a.removed) continue;
      const lost=!!death&&ms>=death.start;
      const unit={id:a.unit[1],side,type,lost,...sample(a,ms)};
      if(!air) fleet.push(unit);
      if(death&&ms>=death.end) continue;
      if(lost) unit.alpha=Math.max(0,1-2.6*(ms-death.start)/(death.end-death.start));
      if(air&&a.fade<=ms) unit.alpha=(a.removed-ms)/(a.removed-a.fade);
      (air?airborne:ships).push(unit);
    }
    return {ships:[...ships,...airborne],fleet,effects:timeline.effects.filter(f=>ms>=f.start&&ms<f.end),ms};
  }
  return {compile,frame};
})();
