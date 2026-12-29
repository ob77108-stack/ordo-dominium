'use strict';
// CAUSAL STAGES C. No session state or presentation dependencies.
OD.battle=(()=>{
  const {sides,classes,compare,byCell,bySide,power,advantage,sector,positionKey,prepare,InvalidCommand}=OD.command;
  const protocol=OD.battleProtocol;
  const mobile=u=>u?.kind==='MOVE'||u?.kind==='ATTACK';
  const rank=p=>classes.indexOf(p.actor.type);
  const external=(a,b)=>a.actor.sequence-b.actor.sequence;
  const lossOrder=(a,b)=>rank(a)-rank(b)||Number(a.role==='HOME')-Number(b.role==='HOME')||external(a,b);
  const entryOrder=(a,b)=>rank(a)-rank(b)||external(a,b);
  function invariant(ok,detail) {if(!ok) throw Error('Battle invariant: '+detail);}

  function clash(cell,layer,team,contact=false) {
    const engagementId=[cell,contact?'CONTACT':'PRIMARY'];
    const groups=bySide(side=>team.filter(p=>p.actor.side===side));
    const redPower=power(groups.red.map(p=>p.actor)),bluePower=power(groups.blue.map(p=>p.actor));
    const d=advantage(redPower,bluePower);
    const winner=d>0?'red':d<0?'blue':null;
    const win=d>0?groups.red:groups.blue,lose=d>0?groups.blue:groups.red;
    const quota=winner?Math.min(lose.length,win.length-1):0;
    const deaths=winner?[...lose,...win.sort(lossOrder).slice(0,quota)]:team;
    const alive=winner?win.slice(quota):[];
    const entry=alive.some(p=>p.role==='HOME')?null:
      alive.filter(p=>p.role!=='SUPPORT').sort(entryOrder)[0]?.actor??null;
    const result=!team.length?'EMPTY':!winner?'MUTUAL':!lose.length?'UNOPPOSED':'VICTORY';
    return {cell,layer,engagementId,team,redPower,bluePower,result,winner,quota,deaths,entry};
  }

  function graph(actors) {
    const nodes=new Map();
    function node(cell) {
      if(!nodes.has(cell)) nodes.set(cell,{cell,links:[],incoming:[],needs:[]});
      return nodes.get(cell);
    }
    for(const u of actors) {
      if(u.at) node(u.at).owner=u;
      if(!u.to) continue;
      const to=node(u.to);
      to.incoming.push(u);
      if(!u.at) continue; // An airborne wing has no dependency on its carrier.
      const from=node(u.at);
      from.links.push(to);to.links.push(from);
      from.next=to;
      if(u.kind==='SUPPORT') to.needs.push(from);
    }
    const groups=[],seen=new Set();
    for(const cell of [...nodes.keys()].sort(byCell)) {
      const start=nodes.get(cell);
      if(seen.has(start)) continue;
      const pending=[start],group=[];
      while(pending.length) {
        const n=pending.pop();
        if(seen.has(n)) continue;
        seen.add(n);group.push(n);pending.push(...n.links);
      }
      // Every weak component has a single sink or one directed circuit.
      const path=new Set();
      let n=start;
      while(n&&!path.has(n)) {path.add(n);n=n.next;}
      while(n&&!n.ring) {
        invariant(mobile(n.owner),'stationary cycle');
        n.ring=true;n=n.next;
      }
      for(const v of group) if(mobile(v.owner)&&!v.ring) v.needs.push(v.next);
      groups.push(group.sort((a,b)=>byCell(a.cell,b.cell)));
    }
    return groups;
  }

  function resolveGroup(nodes,dead,entered) {
    const componentId=nodes.map(n=>n.cell),ringCells=nodes.filter(n=>n.ring).map(n=>n.cell);
    const layers=[];
    function commit(layer) {
      const seen=new Set();
      for(const e of layer.battles) {
        for(const {actor} of e.team) {
          invariant(!dead.has(actor)&&!seen.has(actor),'duplicate role or late action');
          seen.add(actor);
        }
        for(const {actor} of e.deaths) {
          invariant(e.result==='VICTORY'||e.result==='MUTUAL','unopposed death');
          dead.add(actor);
        }
      }
      layers.push(layer);
    }
    const remaining=new Set(nodes);
    let number=1;
    while(remaining.size) {
      const ready=nodes.filter(n=>remaining.has(n)&&n.needs.every(d=>!remaining.has(d)));
      invariant(ready.length,'dependency cycle');
      const skipped=[];
      const battles=ready.map(n=>{
        const team=[],h=n.owner;
        if(h&&!n.ring&&!dead.has(h)&&!entered.has(h)) team.push({actor:h,role:'HOME'});
        for(const actor of n.incoming) {
          if(dead.has(actor)) {
            invariant(actor.kind==='SUPPORT','lost commitment');
            skipped.push(actor);
          } else team.push({actor,role:actor.kind});
        }
        remaining.delete(n);
        return clash(n.cell,number,team);
      });
      commit({number,battles,skipped,kind:'PRIMARY'});
      // Freeze ALL primary claims before testing any home. Losing a contact
      // cannot restore its claimant to the set of defenders.
      const forward=new Set(battles.map(e=>e.entry).filter(Boolean));
      const contacts=[];
      for(const [i,e] of battles.entries()) {
        const u=e.entry;
        if(!u) continue;
        const n=ready[i],h=n.owner;
        if(!n.ring||dead.has(h)||forward.has(h)) {
          entered.add(u);
        } else if(h.side!==u.side) {
          const contact=clash(n.cell,number+1,[{actor:h,role:'HOME'},{actor:u,role:u.kind}],true);
          contacts.push(contact);
          e.contact=contact;
        } else invariant(u.kind==='AIR_WING','allied entry');
      }
      if(contacts.length) {
        commit({number:number+1,battles:contacts,skipped:[],kind:'CONTACT'});
        for(const e of contacts) if(e.entry) entered.add(e.entry);
      }
      // Reserve layer 2 for the local contact barrier (P17 numbering).
      number=number===1?3:number+1;
    }
    return {componentId,ringCells,layers};
  }

  function boundary(input,live) {
    const {prior,resources}=input;
    const liveCounts=bySide(s=>live.filter(u=>u.side===s).length);
    const {control,sectorHullIds}=sector(live);
    let dominium={...prior},winner=null,reason=null;
    const history=new Map(input.history);
    const repetition={registered:false,key:null,occurrence:null};
    const wings=bySide(s=>{
      const w=resources[s];
      return {...w,spent:w.spent||w.launched};
    });
    if(!liveCounts.red||!liveCounts.blue) {
      winner=liveCounts.red?'red':liveCounts.blue?'blue':'draw';
      reason='elimination';
    } else {
      if(prior.active||sides.every(s=>liveCounts[s]<=3)) {
        const count=control?(prior.holder===control?prior.count+1:1):0;
        dominium={active:true,holder:control,count};
        if(count===2) {winner=control;reason='DOMINIUM';}
      }
      if(!winner) {
        const key=positionKey(live,dominium,sides.map(s=>wings[s].spent));
        const occurrence=(history.get(key)||0)+1;
        history.set(key,occurrence);
        Object.assign(repetition,{registered:true,key,occurrence});
        if(occurrence===3) {winner='draw';reason='threefold';}
      }
    }
    for(const w of Object.values(wings))
      w.availableNext=!winner&&!w.spent&&live.some(h=>h.id===w.carrierId);
    return {liveCounts,wings,dominium,control,sectorHullIds,repetition,
      history:[...history].sort(([a],[b])=>compare(a,b)),outcome:{next:winner?'END':'COMMAND',winner,reason}};
  }

  function calculate(input) {
    const {canonVersion,rules,wegoId,hulls,ships,launches}=input;
    const dead=new Set(),entered=new Set(),occupied=new Set();
    const groups=graph([...ships,...launches]).map(nodes=>resolveGroup(nodes,dead,entered));
    const live=[],positions=[],lost=new Set();
    for(const u of ships) {
      if(dead.has(u)) {lost.add(u.id);continue;}
      const moved=entered.has(u),at=moved?u.to:u.at;
      invariant(!occupied.has(at)&&(!moved||mobile(u)),'illegal placement');
      occupied.add(at);
      live.push({...u,at});
      positions.push({id:u.id,from:u.at,to:at,basis:moved?'ENTRY':'HOME'});
    }
    for(const w of launches) if(entered.has(w)) {
      invariant(!dead.has(w)&&!occupied.has(w.to),'wing placement');
      occupied.add(w.to);
    }
    const board=live.map(u=>({cell:u.at,id:u.id})).sort((a,b)=>byCell(a.cell,b.cell));
    const result={canonVersion,rules,wegoId,board,positions,
      hulls:hulls.map(h=>lost.has(h.id)?{...h,alive:false}:h),
      lossesBySide:bySide(s=>ships.filter(u=>u.side===s&&lost.has(u.id)).map(u=>u.id)),
      ...boundary(input,live)};
    Object.assign(result,protocol(input,groups,entered,result));
    invariant(result.losses.length===dead.size&&board.length+lost.size===ships.length,'loss accounting');
    invariant(result.contributions.filter(p=>p.role!=='HOME'&&p.engagementId[1]==='PRIMARY').length+
      result.skippedSupports.length===input.queue.red.length+input.queue.blue.length,'missing order');
    invariant(result.rights.filter(r=>r.realized).length===entered.size,'entry accounting');
    return result;
  }

  function resolveWego(snapshot) {
    try {
      const input=prepare(snapshot);
      if(!sides.every(s=>input.ships.some(u=>u.side===s))) throw new InvalidCommand('BOARD','fleet');
      return {ok:true,result:calculate(input)};
    } catch(e) {
      if(!(e instanceof InvalidCommand)) throw e;
      return {ok:false,errors:[{code:e.code,path:e.path,detail:e.message}]};
    }
  }
  return Object.freeze({resolveWego});
})();
