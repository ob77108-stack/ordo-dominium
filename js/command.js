'use strict';
// Common rules for the editor and the independent COMMAND snapshot validator.
OD.command=(()=>{
  const sides=Object.freeze(['red','blue']);
  const roster=Object.freeze({corvette:8,frigate:2,cruiser:2,battlecruiser:2,battleship:1,carrier:1});
  const classes=Object.freeze(['airwing',...Object.keys(roster)]);
  const canonVersion='P18-C/1';
  const rules=Object.freeze({includeActivation:true,allowWingInDominium:true});
  const label=OD.board.label, targets=OD.movement.targets;
  const cell=s=>typeof s==='string' && /^[A-J](10|[1-9])$/.test(s);
  const point=s=>({x:s.charCodeAt(0)-65,y:Number(s.slice(1))-1});
  const compare=(a,b)=>a<b?-1:a>b?1:0;
  const byId=(a,b)=>compare(a.id,b.id);
  const byCell=(a,b)=>compare(a[0],b[0]) || Number(a.slice(1))-Number(b.slice(1));
  const bySide=f=>({red:f('red'),blue:f('blue')});
  const sequence=o=>Number.isSafeInteger(o.sequence)&&o.sequence>0;
  const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
  const pair=o=>record(o)&&Object.keys(o).length===2&&sides.every(s=>Object.hasOwn(o,s));
  const check=(ok,code,path=code)=>{
    if(!ok) throw new InvalidCommand(code,path);
  };
  class InvalidCommand extends Error {
    constructor(code,path) {super(code+' '+path);this.code=code;this.path=path;}
  }

  function planError(orders,wing) {
    if(orders.length+Number(!!wing)>3) return 'L2';
    const sources=new Map(orders.map(o=>[o.shipId,o]));
    for(const o of orders) {
      if(o.kind!=='SUPPORT') continue;
      const seen=new Set([o.shipId]);
      for(let next=sources.get(o.targetId);next;next=sources.get(next.targetId)) {
        if(next.kind!=='SUPPORT') return 'SUPPORT_MOVING';
        if(seen.has(next.shipId)) return 'SUPPORT_CYCLE';
        seen.add(next.shipId);
      }
    }
    return null;
  }

  function power(units) {
    const vector=[units.length,0,0,0,0,0,0,0];
    for(const u of units) vector[classes.length-classes.indexOf(u.type)]++;
    return vector;
  }
  function advantage(red,blue) {
    for(let i=0;i<red.length;i++) if(red[i]!==blue[i]) return red[i]-blue[i];
    return 0;
  }
  function sector(ships) {
    const central=ships.filter(u=>['E5','E6','F5','F6'].includes(u.at));
    const vectors=bySide(side=>power(central.filter(u=>u.side===side)));
    const d=advantage(vectors.red,vectors.blue);
    return {control:d>0?'red':d<0?'blue':null,sectorHullIds:central.map(u=>u.id).sort()};
  }
  function series(d,ships,path) {
    check(record(d)&&Object.keys(d).length===3&&typeof d.active==='boolean'&&
      (d.count===0&&d.holder===null||d.active&&d.count===1&&sides.includes(d.holder)),'CONTEXT',path);
    if(d.active) check(sides.every(side=>ships.filter(u=>u.side===side).length<=3)
      &&d.holder===sector(ships).control,'CONTEXT',path);
  }
  function positionKey(ships,d,spent) {
    return JSON.stringify(['P8','L2','B',true,d.active?'DOMINIUM':'COMMAND',d.active,d.holder,d.count,
      [...ships].sort(byId).map(u=>[u.id,u.side,u.type,u.at]),spent,[]]);
  }
  function validateHistory(history,registry,wings,prior) {
    check(Array.isArray(history),'CONTEXT','history');
    const keys=new Set();
    for(const item of history) {
      const valid=ok=>check(ok,'CONTEXT','history');
      valid(Array.isArray(item)&&item.length===2&&[1,2].includes(item[1]));
      const key=item[0];
      valid(typeof key==='string'&&!keys.has(key));keys.add(key);
      let fields;
      try {fields=JSON.parse(key);} catch {valid(false);}
      valid(Array.isArray(fields));
      const [,,,,,active,holder,count,rows,spent]=fields;
      valid(Array.isArray(rows)&&Array.isArray(spent)&&spent.length===2&&
        spent.every((v,i)=>typeof v==='boolean'&&(!v||wings[sides[i]].spent)));
      const seen=new Set(),occupied=new Set();
      const ships=rows.map(row=>{
        valid(Array.isArray(row));
        const [id,side,type,at]=row,u=registry.get(id);
        valid(u&&u.side===side&&u.type===type&&cell(at)&&!seen.has(id)&&!occupied.has(at));
        seen.add(id);occupied.add(at);
        return {id,side,type,at};
      });
      valid([...registry.values()].every(h=>!h.alive||seen.has(h.id)));
      const d={active,holder,count};
      series(d,ships,'history');
      valid(active===sides.every(side=>ships.filter(u=>u.side===side).length<=3)&&
        (!active||prior.active)&&positionKey(ships,d,spent)===key);
    }
  }

  // Convert the locked application data into plain, portable values.
  function snapshot(input,wegoId) {
    const {ships,orders,wings}=input;
    const source=(o,side,id)=>{
      check(ships.some(h=>h.id===id&&h.side===side&&o.side===side&&h.x===o.x&&h.y===o.y&&
        h.type===(o.kind==='AIR_WING'?'carrier':o.type)),'ORDER','source');
      check(Number.isInteger(o.to.x)&&Number.isInteger(o.to.y),'ORDER','to');
      return {kind:o.kind,to:label(o.to),sequence:o.sequence};
    };
    const hullOrders=bySide(s=>orders[s].map(o=>({...source(o,s,o.shipId),shipId:o.shipId,targetId:o.targetId??null})));
    const aviation=bySide(s=>{
      const {carrierId,status,order}=wings[s];
      check(['spent','available','reserved'].includes(status)&&(status==='reserved')===!!order&&
        (!order||order.carrierId===carrierId),'AIR_RESOURCE');
      return {carrierId,spent:status==='spent',order:order?source(order,s,carrierId):null};
    });
    return {canonVersion,rules,wegoId,size:10,
      hulls:ships.map(({id,type,side})=>({id,type,side,alive:true})),
      board:ships.map(h=>({id:h.id,cell:label(h)})),orders:hullOrders,wings:aviation,
      queue:bySide(s=>queueFor(hullOrders[s],aviation[s])),
      dominium:{active:false,holder:null,count:0},history:[]};
  }
  function queueFor(orders,wing) {
    const queue=orders.map(({kind,sequence,shipId})=>({kind,sequence,sourceId:shipId}));
    if(wing.order) queue.push({kind:'AIR_WING',sequence:wing.order.sequence,sourceId:wing.carrierId});
    return queue.sort((a,b)=>a.sequence-b.sequence);
  }

  function prepare(t) {
    check(record(t)&&t.canonVersion===canonVersion&&typeof t.wegoId==='string'&&t.wegoId.length&&
      record(t.rules)&&Object.keys(t.rules).length===2&&t.rules.includeActivation===true&&
      t.rules.allowWingInDominium===true,'VERSION');
    check(t.size===10&&Array.isArray(t.board)&&Array.isArray(t.hulls)&&t.hulls.length===32,'BOARD');
    const registry=new Map(),home=new Map(),sites=new Set();
    for(const h of t.hulls) {
      check(record(h)&&typeof h.id==='string'&&h.id.length&&!registry.has(h.id)&&sides.includes(h.side)&&
        typeof h.type==='string'&&Object.hasOwn(roster,h.type)&&typeof h.alive==='boolean','BOARD','hulls');
      registry.set(h.id,{id:h.id,side:h.side,type:h.type,alive:h.alive});
    }
    for(const side of sides) for(const [type,n] of Object.entries(roster))
      check(t.hulls.filter(h=>h.side===side&&h.type===type).length===n,'BOARD','roster');
    for(const b of t.board) {
      check(record(b)&&cell(b.cell)&&!sites.has(b.cell)&&!home.has(b.id)&&registry.get(b.id)?.alive,'BOARD','board');
      home.set(b.id,b.cell);sites.add(b.cell);
    }
    const hulls=[...registry.values()].sort(byId),ships=[];
    for(const h of hulls) if(h.alive) {
      const at=home.get(h.id);
      check(at,'BOARD','missing');
      ships.push({...h,...point(at),at,unit:['HULL',h.id]});
    }
    series(t.dominium,ships,'dominium');
    check(pair(t.orders)&&pair(t.queue)&&pair(t.wings),'ORDER','fleets');
    const launches=[],queue={},resources={};
    for(const side of sides) {
      const orders=t.orders[side],w=t.wings[side],q=t.queue[side];
      check(Array.isArray(orders)&&record(w)&&Array.isArray(q),'ORDER',side);
      const carrier=registry.get(w.carrierId);
      check(carrier?.type==='carrier'&&carrier.side===side&&typeof w.spent==='boolean','AIR_RESOURCE',side);
      resources[side]={carrierId:w.carrierId,spent:w.spent,launched:w.order!==null};
      if(w.order!==null) {
        const o=w.order;
        check(record(o)&&carrier.alive&&!w.spent&&o.kind==='AIR_WING'&&cell(o.to)&&sequence(o),'AIR_RESOURCE',side);
        launches.push({unit:['WING',side],side,type:'airwing',at:null,to:o.to,kind:o.kind,
          sequence:o.sequence,carrierId:w.carrierId,origin:home.get(w.carrierId)});
      }
      check(orders.length+Number(!!w.order)<=3,'L2',side);
      for(const o of orders) {
        check(record(o)&&cell(o.to)&&sequence(o)&&['MOVE','ATTACK','SUPPORT'].includes(o.kind),'ORDER',side);
        const h=ships.find(u=>u.id===o.shipId);
        check(h&&h.side===side&&!h.kind,'ORDER','source');
        const support=o.kind==='SUPPORT',target=targets(ships,h,support).find(p=>label(p)===o.to);
        check(target&&(support?target.targetId===o.targetId:o.targetId===null&&
          o.kind===(target.attack?'ATTACK':'MOVE')),'ORDER','target');
        Object.assign(h,{to:o.to,kind:o.kind,sequence:o.sequence,targetId:o.targetId});
      }
      const error=planError(orders,w.order);
      check(!error,error,side);
      const expected=queueFor(orders,w);
      check(q.length===expected.length&&expected.every((e,i)=>record(q[i])&&e.sequence===q[i].sequence&&
        e.kind===q[i].kind&&e.sourceId===q[i].sourceId&&e.sequence!==expected[i-1]?.sequence),'QUEUE',side);
      queue[side]=expected;
    }
    validateHistory(t.history,registry,resources,t.dominium);
    const {active,holder,count}=t.dominium;
    return {canonVersion,rules,wegoId:t.wegoId,hulls,ships,launches,queue,resources,
      prior:{active,holder,count},history:t.history.map(([k,n])=>[k,n])};
  }
  return Object.freeze({canonVersion,rules,roster,sides,classes,planError,point,compare,byId,byCell,bySide,
    power,advantage,sector,positionKey,snapshot,prepare,InvalidCommand});
})();
