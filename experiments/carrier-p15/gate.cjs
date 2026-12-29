'use strict';
// P15 has no state in the application. A-D are COMMAND rules, not casualty rules.
const {command,OD,cell,valid,fits}=require('../command-p12/common.cjs');
const {position}=require('../battle-simulation/model.cjs');
const {inspect}=require('../resolution-p14/study.cjs');
const {session}=require('../resolution-p13/solver.cjs');
const models=['A','B','C','D'];
const modes={A:0,B:1,C:2,D:3};
const byModel=f=>Object.fromEntries(models.map(m=>[m,f(m)]));
function restriction(source,side,target) {
  if(!target||target[1]===side||target[2]!=='carrier') return 0;
  return source==='carrier'?1:source==='airwing'?2:0;
}
// Trusted archived snapshots only. Separate validation for untrusted plans below.
function flags(rows) {
  const at=new Map(rows.filter(r=>r[3]).map(r=>[r[3],r]));
  let mask=0;
  for(const [,side,type,,to] of rows) if(to) mask|=restriction(type,side,at.get(to));
  return mask;
}
function forbidden(mask,m) {
  if(!models.includes(m)) throw Error('unknown model');
  return !!(mask&modes[m]);
}
function allowed(rows,m,spent=[]) {
  // Native tuples have no route, second target or delayed command fields.
  if(!rows.every(t=>Array.isArray(t)&&(t.length===4||t.length===6&&typeof t[4]==='string'&&t[4]))||
     !fits(rows)||!valid(rows)||forbidden(flags(rows),m)) return false;
  try {
    const s=position(rows,spent);
    return s.every((t,i)=>!!t.kind===!!rows[i][4]);
  } catch(e) {if(e.code==='ERR_ASSERTION') return false;throw e;}
}
function editor(board,m,spent=[]) {
  const rows=board.filter(t=>t[3]).map(t=>t.slice(0,4)),draft=command(OD,rows,{spent});
  function options(id,to) {
    if(typeof to!=='string'||!/^[A-J](10|[1-9])$/.test(to)) return [];
    const ship=rows.find(t=>t[0]===id),target=rows.find(t=>t[3]===to);
    return draft.options(id,cell(to)).filter(o=>!forbidden(
      restriction(o.kind==='AIR_WING'?'airwing':ship[2],ship[1],target),m));
  }
  return {options,orders:draft.orders,accept:draft.accept,confirm:draft.confirm,
    apply(id,to,kind,...extra) {
      return !extra.length&&options(id,to).some(o=>o.kind===kind)&&draft.apply(id,cell(to),kind);
    },
    snapshot() {
      const plan=draft.snapshot();
      return plan&&allowed(plan,m,spent)?plan:null;
    }};
}
function run(rows,m,opts={}) {
  if(!allowed(rows,m,opts.spent)) return {kind:'INVALID',registered:false};
  return inspect(rows,{...opts,rules:'P15-'+m});
}
function game(m,opts={}) {
  const g=session('B',opts);
  return {status:g.status,start(rows) {
    if(!allowed(rows,m,g.status().spent)) return null;
    return g.start(rows);
  }};
}
module.exports={flags,forbidden,byModel,models,allowed,editor,run,game};
