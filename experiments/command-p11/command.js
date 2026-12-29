'use strict';
// Experimental COMMAND. Same implementation in the browser and the replay tests.
function supportShape(edges) {
  const targets=new Set(edges.values());
  const relay=[...edges.keys()].some(id=>targets.has(id));
  let pair=false,cycle=false;
  for(const [id,target] of edges) {
    if(edges.get(target)===id) pair=true;
    const visited=new Set();
    for(let node=id;edges.has(node);node=edges.get(node)) {
      if(visited.has(node)) {cycle=true;break;}
      visited.add(node);
    }
  }
  return {pair,cycle,relay};
}
function command(OD,rows,{policy='star',spent=[]}={}) {
  if(!['pair','dag','star'].includes(policy)) throw Error('policy');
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
  function options(id,cell) {
    if(!own(id)||!cell||!Number.isInteger(cell.x)||!Number.isInteger(cell.y)||!OD.board.cell(cell.x,cell.y)) return [];
    const ship=byId.get(id),target=OD.board.shipAt(ships,cell);
    const to=label(cell),result=[];
    const canFly=ship.type==='carrier'&&!spent.includes(side);
    const add=(kind,key,removed=[])=>{
      const prior=draft.get(key);
      if(prior?.to===to&&prior.kind===kind) return;
      if(draft.size+Number(!prior)-removed.length>3) return;
      result.push({kind,id,to,removed:removed.map(t=>t.id),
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
        const edges=new Map(orders().filter(o=>o.kind==='SUPPORT').map(o=>[o.id,o.targetId]));
        edges.set(id,target.id);
        const q=supportShape(edges);
        if((!plan||plan.kind==='SUPPORT')&&!(policy==='star'?q.relay:policy==='dag'?q.cycle:q.pair))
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
    for(const source of action.removed) next.delete(source);
    const {to,targetId}=action;
    next.set(kind==='AIR_WING'?wing:id,Object.freeze({id,side,kind,to,targetId,sequence:++seq}));
    draft=next;
    return true;
  }
  function confirm() {
    if(!side) return false;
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
  return Object.freeze({ships,get side(){return side;},get left(){return 3-draft.size;},orders,options,
    apply,confirm,accept,snapshot});
}
if(typeof module!=='undefined') module.exports={supportShape,command};
