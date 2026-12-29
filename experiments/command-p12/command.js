'use strict';
// Experimental COMMAND. Same implementation in the browser and the replay tests.
// Precondition: edges is the existing acyclic draft of one fleet.
// The candidate source is a sink during this walk, even on replacement.
function permits(edges,source,target) {
  if(target===null) return true;
  let v=target;
  for(let n=0;n<=edges.size;n++) {
    if(v===source) return false;
    if(!edges.has(v)) return true;
    v=edges.get(v);
  }
  return false; // corrupt pre-existing loop
}
function acyclic(edges) {
  for(const [from,to] of edges) if(!permits(edges,from,to)) return false;
  return true;
}
function command(OD,rows,{spent=[]}={}) {
  const label=OD.board.label;
  const ships=Object.freeze(rows.map(([id,side,type,at])=>{
    const x=at.charCodeAt(0)-65,y=Number(at.slice(1))-1;
    if(!OD.board.cell(x,y)||!OD.classes[type]||!OD.sides.includes(side)) throw Error('board');
    return Object.freeze({id,side,type,x,y,at});
  }));
  const byId=new Map(ships.map(t=>[t.id,t]));
  if(byId.size!==ships.length||new Set(ships.map(t=>t.at)).size!==ships.length) throw Error('duplicate');
  const locked=new Map();
  let side='red',seq=0,draft=new Map();
  const wing=Symbol('wing');
  const orders=()=>[...draft.values()].sort((a,b)=>a.sequence-b.sequence);
  const own=id=>side&&byId.get(id)?.side===side;
  const incoming=id=>orders().filter(t=>t.kind==='SUPPORT'&&t.targetId===id);
  const supports=()=>new Map(orders().filter(t=>t.kind==='SUPPORT').map(t=>[t.id,t.targetId]));
  function closes(id,targetId) {
    return own(id)&&own(targetId)&&!permits(supports(),id,targetId);
  }
  function options(id,cell) {
    if(!own(id)||!cell||!Number.isInteger(cell.x)||!Number.isInteger(cell.y)||!OD.board.cell(cell.x,cell.y)) return [];
    const ship=byId.get(id),target=OD.board.shipAt(ships,cell);
    const to=label(cell),result=[];
    const canFly=ship.type==='carrier'&&!spent.includes(side);
    const add=(kind,key,removed=[])=>{
      const prior=draft.get(key);
      if(prior?.to===to&&prior.kind===kind) return;
      if(draft.size+Number(!prior)-removed.length>3) return;
      result.push({kind,id,to,removed,freed:removed.length,
        after:3-draft.size-Number(!prior)+removed.length,prior,
        ...(kind==='SUPPORT'?{targetId:target.id}:{})});
    };
    if(target===ship) {
      if(draft.has(id)) result.push({kind:'CANCEL',id,to});
      if(canFly&&draft.has(wing)) result.push({kind:'CANCEL_WING',id,to});
    } else {
      const friendly=target?.side===side;
      const allowed=OD.movement.allows(OD.movement.targets(ships,ship,friendly),cell);
      if(allowed&&!friendly) add(target?'ATTACK':'MOVE',id,incoming(id));
      if(allowed&&friendly) {
        const plan=draft.get(target.id);
        if((!plan||plan.kind==='SUPPORT')&&!closes(id,target.id))
          add('SUPPORT',id);
      }
    }
    if(canFly) add('AIR_WING',wing);
    return result;
  }
  function apply(id,cell,kind) {
    const action=options(id,cell).find(o=>o.kind===kind);
    if(!action) return false;
    if(kind==='CANCEL'||kind==='CANCEL_WING') return draft.delete(kind==='CANCEL'?id:wing);
    const next=new Map(draft);
    for(const source of action.removed) next.delete(source.id);
    const {to,targetId}=action;
    next.set(kind==='AIR_WING'?wing:id,Object.freeze({id,side,kind,to,targetId,sequence:++seq}));
    draft=next;
    return true;
  }
  function confirm() {
    if(!side) return false;
    if(!acyclic(supports())||draft.size>3) return false;
    locked.set(side,Object.freeze(orders()));
    side=null;draft=new Map();seq=0;return true;
  }
  function accept() {
    if(side||locked.size!==1) return false;
    side='blue';return true;
  }
  function snapshot() {
    if(locked.size!==2) return null;
    const all=[...locked.values()].flat(),wings=all.filter(o=>o.kind==='AIR_WING');
    const base=ships.map(t=>{
      const o=all.find(o=>o.id===t.id&&o.kind!=='AIR_WING');
      return [t.id,t.side,t.type,t.at,...(o?[o.kind==='SUPPORT'?'+'+o.targetId:o.to,o.sequence]:[])];
    });
    for(const o of wings) {
      let id=o.side+'W';
      while(byId.has(id)) id+='-';
      base.push([id,o.side,'airwing',null,o.to,o.sequence]);
    }
    return Object.freeze(base.map(t=>Object.freeze(t)));
  }
  return Object.freeze({ships,get side(){return side;},get left(){return 3-draft.size;},orders,options,incoming,closes,
    apply,confirm,accept,snapshot});
}
if(typeof module!=='undefined') module.exports={permits,acyclic,command};
