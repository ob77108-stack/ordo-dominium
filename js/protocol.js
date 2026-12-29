'use strict';
OD.battleProtocol=(()=>{
  const {byCell,compare,bySide}=OD.command;
  const types=('WEGO_STARTED WING_LAUNCHED LAYER_STARTED CONTACT_STARTED SUPPORT_SKIPPED '+
    'ENGAGEMENT_STARTED UNIT_PARTICIPATED CONTRIBUTION_APPLIED ENGAGEMENT_RESOLVED UNIT_DESTROYED '+
    'ENTRY_GRANTED LAYER_CLOSED ENTRY_RESOLVED UNIT_PLACED WING_REMOVED BOARD_FINALIZED '+
    'DOMINIUM_EVALUATED POSITION_REGISTERED WEGO_FINISHED GAME_ENDED').split(' ');
  const ref=u=>[u.side,u.sequence];
  const order=(a,b)=>a.wave-b.wave||types.indexOf(a.type)-types.indexOf(b.type)||
    compare(a.componentId?.[0]?.[0],b.componentId?.[0]?.[0])||
    (a.componentId&&b.componentId&&byCell(a.componentId[0],b.componentId[0]))||
    a.layer-b.layer||(a.cell&&b.cell&&byCell(a.cell,b.cell))||
    compare(a.payload.unit?.[0],b.payload.unit?.[0])||compare(a.payload.unit?.[1],b.payload.unit?.[1]);

  return function protocol(input,groups,entered,result) {
    const {canonVersion,wegoId,rules,ships,launches,queue,prior}=input;
    const {board,dominium,repetition,outcome,wings}=result;
    const events=[],engagements=[],contacts=[],contributions=[],losses=[],rights=[],skippedSupports=[];
    const launch=new Map(),death=new Map(),grant=new Map(),entry=new Map(),components=new Map();
    const finalLayers=[];
    function emit(type,payload,dependencies,componentId=null,layer=null,cell=null,engagementId=null) {
      const wave=dependencies.reduce((n,e)=>Math.max(n,e.wave+1),0);
      const event={protocol:1,canonVersion,wegoId,type,componentId,layer,cell,engagementId,payload,wave,dependencies};
      events.push(event);
      return event;
    }
    const start=emit('WEGO_STARTED',{rules,initialBoard:ships.map(h=>({id:h.id,cell:h.at})).sort((a,b)=>byCell(a.cell,b.cell)),
      confirmedQueue:queue,dominiumBefore:prior},[]);
    for(const w of launches) launch.set(w,emit('WING_LAUNCHED',{unit:w.unit,carrierId:w.carrierId,origin:w.origin,
      to:w.to,orderRef:ref(w),spentAfter:true},[start],null,null,w.to));

    for(const {componentId,ringCells,layers} of groups) {
      for(const cell of componentId) components.set(cell,componentId);
      let barrier=[start,...launch.values()];
      for(const {number,kind,battles,skipped} of layers) {
        const begin=emit('LAYER_STARTED',{kind,cells:battles.map(e=>e.cell),ringCells},barrier,componentId,number);
        const ends=[],grants=[],deaths=[];
        const exclusions=skipped.map(u=>{
          const payload={unit:u.unit,orderRef:ref(u),targetId:u.targetId,deathEventId:death.get(u)};
          skippedSupports.push(payload);
          return emit('SUPPORT_SKIPPED',payload,[begin,death.get(u)],componentId,number,u.to,[u.to,'PRIMARY']);
        });
        for(const e of battles) {
          const {cell,engagementId,team,redPower,bluePower,winner,quota}=e;
          const local=(type,payload,deps)=>emit(type,payload,deps,componentId,number,cell,engagementId);
          const excluded=exclusions.filter(x=>x.cell===cell);
          const deps=[begin,...excluded];
          if(kind==='CONTACT') {
            const [h,u]=team.map(p=>p.actor);
            const payload={home:h.unit,claimant:u.unit,rightEventId:grant.get(u),primaryId:[cell,'PRIMARY']};
            contacts.push({cell,engagementId,...payload});
            deps.push(local('CONTACT_STARTED',payload,[begin,grant.get(u)]));
          }
          const participants=team.map(p=>[p.actor.unit,p.role]);
          const opened=local('ENGAGEMENT_STARTED',{participants,excludedSupports:excluded.map(x=>x.payload.unit)},deps);
          const applied=team.map(({actor:u,role})=>{
            const orderRef=role==='HOME'?null:ref(u);
            const joined=local('UNIT_PARTICIPATED',{unit:u.unit,role,orderRef,home:u.at,
              targetId:role==='SUPPORT'?u.targetId:null},[opened]);
            contributions.push({unit:u.unit,role,engagementId,orderRef});
            return local('CONTRIBUTION_APPLIED',{unit:u.unit,participationEventId:joined,side:u.side,class:u.type,count:1},[joined]);
          });
          const resolution={redPower,bluePower,result:e.result,winner,quota,casualties:e.deaths.map(p=>p.actor.unit)};
          engagements.push({componentId,layer:number,cell,engagementId,participants,...resolution});
          const resolved=local('ENGAGEMENT_RESOLVED',resolution,applied.length?applied:[opened]);
          ends.push(resolved);
          const killed=e.deaths.map(({actor:u,role})=>{
            const cause=!winner?'MUTUAL':winner===u.side?'LOSS_PRIORITY_B':'DEFEAT';
            losses.push({unit:u.unit,engagementId,layer:number,cell,home:u.at,cause});
            const event=local('UNIT_DESTROYED',{unit:u.unit,role,home:u.at,cause,resolutionEventId:resolved},[resolved]);
            death.set(u,event);deaths.push(u.unit);
            return event;
          });
          ends.push(...killed);
          if(kind==='PRIMARY'&&e.entry) {
            const u=e.entry;
            const awarded=local('ENTRY_GRANTED',{unit:u.unit,orderRef:ref(u),primaryId:engagementId,
              origin:u.at,temporary:!u.at},[resolved,...killed]);
            grant.set(u,awarded);grants.push(u.unit);ends.push(awarded);
          }
        }
        const closed=emit('LAYER_CLOSED',{kind,engagementIds:battles.map(e=>e.engagementId),deaths,rights:grants},
          ends,componentId,number);
        barrier=[closed];
        for(const e of battles) {
          const u=kind==='CONTACT'?e.team[1].actor:e.entry;
          if(!u||e.contact) continue;
          const realized=entered.has(u),contactId=kind==='CONTACT'?e.engagementId:null;
          const reason=realized?'ENTERED':contactId?'KILLED_IN_CONTACT':'ALLIED_HOME';
          const primaryId=[e.cell,'PRIMARY'];
          rights.push({cell:e.cell,unit:u.unit,primaryId,contactId,realized,reason});
          const event=emit('ENTRY_RESOLVED',{unit:u.unit,rightEventId:grant.get(u),realized,reason,contactId},
            [closed,grant.get(u)],componentId,number,e.cell,primaryId);
          entry.set(u,event);barrier.push(event);
        }
      }
      finalLayers.push(...barrier);
    }
    const placed=[];
    for(const u of [...ships,...launches]) {
      if(death.has(u)||(!u.at&&!entered.has(u))) continue;
      const to=entered.has(u)?u.to:u.at,basis=!u.at?'TEMPORARY':entered.has(u)?'ENTRY':'HOME';
      placed.push(emit('UNIT_PLACED',{unit:u.unit,from:u.at,to,basis,entryEventId:entry.get(u)??null},
        finalLayers,components.get(to),null,to));
    }
    const removed=launches.map(w=>emit('WING_REMOVED',{unit:w.unit,launchEventId:launch.get(w),
      reason:death.has(w)?'DESTROYED':'EXPIRED',deathEventId:death.get(w)??null,occupiedCell:entered.has(w)?w.to:null},
      [...finalLayers,...placed],null,null,w.to));
    const finalized=emit('BOARD_FINALIZED',{board,lostHullIds:ships.filter(u=>death.has(u)).map(u=>u.id),
      spent:bySide(s=>wings[s].spent),liveCounts:result.liveCounts},[...finalLayers,...placed,...removed]);
    let last=finalized;
    if(outcome.reason!=='elimination') last=emit('DOMINIUM_EVALUATED',{before:prior,after:dominium,
      activated:!prior.active&&dominium.active,control:result.control,credited:!!dominium.holder,
      sectorHullIds:result.sectorHullIds},[last]);
    if(repetition.registered) last=emit('POSITION_REGISTERED',{key:repetition.key,previousCount:repetition.occurrence-1,
      occurrence:repetition.occurrence},[last]);
    last=emit('WEGO_FINISHED',{outcome,availableNext:bySide(s=>wings[s].availableNext),boardEventId:finalized},[last]);
    if(outcome.next==='END') emit('GAME_ENDED',{winner:outcome.winner,reason:outcome.reason,finishEventId:last},[last]);

    // Assign numbers after the graph is complete. Event references in payloads
    // are symbolic until this point and never determine a combat priority.
    events.sort(order);
    events.forEach((event,i)=>{event.eventId=i+1;});
    for(const e of events) {
      e.dependsOn=e.dependencies.map(d=>d.eventId).sort((a,b)=>a-b);
      delete e.wave;delete e.dependencies;
      for(const k in e.payload) if(k.endsWith('EventId')&&e.payload[k]) e.payload[k]=e.payload[k].eventId;
    }
    for(const c of contacts) c.rightEventId=c.rightEventId.eventId;
    return {events,engagements,contacts,contributions,losses,rights,skippedSupports};
  };
})();
