'use strict';
// Read-only regression of the accepted C law. The comparator is the stored P17 output.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {records}=require('../resolution-p14/read.cjs');
const {solve,part}=require('../commitment-p17/law.cjs');
const {verify,mirror}=require('../commitment-p17/check.cjs');
const {diff}=require('../commitment-p17/archive.cjs');
const {position,sorted}=require('../battle-simulation/model.cjs');
const dir=path.resolve(__dirname,'../commitment-p17');
const bump=(d,k)=>d[k]=(d[k]||0)+1;
function verifyGraph(rows,p) {
  const units=position(rows),byId=new Map(units.map(t=>[t.id,t]));
  const sites=new Set();
  for(const g of p.groups){
    const s=g.ids.map(i=>byId.get(i)),owner=new Map(s.filter(u=>u.at).map(u=>[u.at,u]));
    const cells=new Set(s.flatMap(u=>[u.at,u.to]).filter(Boolean));
    for(const c of cells){assert(!sites.has(c));sites.add(c);}
    // Peel leaves independently of P17's pointer walk, including two-cycles.
    const degree=new Map([...cells].map(x=>[x,0]));
    for(const u of s)if(u.at&&u.to)degree.set(u.to,degree.get(u.to)+1);
    const stack=[...cells].filter(c=>!degree.get(c));
    while(stack.length){
      const c=stack.pop(),next=owner.get(c)?.to;
      if(next){degree.set(next,degree.get(next)-1);if(!degree.get(next))stack.push(next);}
    }
    const ring=[...cells].filter(c=>degree.get(c)>0);
    assert.deepEqual(sorted(ring.map(c=>owner.get(c).id)),g.cycle);
    const first=new Map(),contacts=new Map(),death=new Map(),rights=new Set();
    for(const e of g.log){
      const table=e.phase==='target'?first:contacts;
      assert(!table.has(e.at));table.set(e.at,e);
      for(const i of e.dead)death.set(i,e.stage);
      if(e.phase==='target'&&e.entry)rights.add(e.entry);
    }
    assert.equal(first.size,cells.size);
    for(const c of cells) {
      const o=owner.get(c),e=first.get(c),expected=[];
      if(o?.kind==='attack'&&!ring.includes(c)) {
        const to=first.get(o.to);
        assert(to.stage<e.stage);
        if(contacts.has(o.to))assert(contacts.get(o.to).stage<e.stage);
      }
      if(o&&!ring.includes(c)&&!rights.has(o.id)&&!(death.get(o.id)<e.stage))expected.push([o.id,'home']);
      for(const u of s.filter(v=>v.to===c)) {
        if(u.kind==='support'){
          assert(first.get(u.at).stage<e.stage);
          if(death.get(u.id)<e.stage)continue;
        }
        expected.push([u.id,u.kind]);
      }
      assert.deepEqual(e.team,expected.sort());
      const applicant=byId.get(e.entry);
      const stays=ring.includes(c)&&!rights.has(o.id)&&!(death.get(o.id)===1);
      const contact=contacts.get(c);
      if(ring.includes(c)){assert.equal(e.stage,1);assert.equal(o.kind,'attack');}
      if(stays&&applicant&&o.side!==applicant.side){
        assert.equal(contact.stage,2);
        assert.deepEqual(contact.team,[[o.id,'home'],[applicant.id,applicant.kind]].sort());
      }else assert(!contact);
      if(applicant) {
        const realized=contact?contact.entry===applicant.id:!stays;
        assert.equal(applicant.at?p.moves.includes(applicant.id):p.wings.includes(c),realized);
      }
    }
    // Replay one component in isolation with a different traversal, without
    // running launch validation on the component in the absence of its carrier.
    const r=part(s.toReversed(),'C');
    for(const key of ['positions','moves','active','off','dead','cycle','wings'])assert.deepEqual(r[key],g[key]);
    const events=x=>x.log.map(t=>JSON.stringify(t)).sort();
    assert.deepEqual(events(r),events(g));
  }
}
async function audit(){
  const stats={total:0,strict:{},ends:{},transforms:0,components:0,rings:0,contacts:0,changed:{},unresolved:0};
  const reference=new Map(fs.readFileSync(path.join(dir,'results.tsv'),'utf8').trimEnd().split('\n').slice(1)
    .map(l=>l.split('\t')).filter(r=>r[2]==='C').map(r=>[+r[0],r]));
  assert.equal(reference.size,38438);
  for await(const t of records()) {
    if(t.duplicate||!t.L2||!t.groups)continue;
    const {rows,prior,n}=t,p=solve(rows,'C',{prior});
    assert(p.final&&!p.unplaced.length,'unresolved '+n);
    verify(rows,p);verifyGraph(rows,p);
    for(const mode of ['mirror','rename','reverse']){mirror(rows,prior,p,mode);stats.transforms++;}
    const v=p.final,d=diff(t,p);
    const actual=[n,t.kind,'C',d.change,d.exact,v.score.winner||'play',v.control||'-',d.flags.join(),Object.keys(d.losses).join()].map(String);
    assert.deepEqual(actual,reference.get(n),'P17 record '+n);
    reference.delete(n);
    stats.total++;bump(stats.strict,t.kind);bump(stats.ends,v.score.reason||v.stage+'-next');
    if(d.fields.length)bump(stats.changed,t.kind);
    stats.components+=p.groups.length;stats.rings+=p.groups.filter(g=>g.cycle.length).length;
    stats.contacts+=p.groups.flatMap(g=>g.log).filter(e=>e.phase==='contact').length;
  }
  assert.equal(reference.size,0);
  assert.deepEqual(stats.strict,{UNIQUE:21232,SAME:604,SPLIT:9746,EMPTY:6856});
  assert.deepEqual(stats.ends,require('../commitment-p17/archive.json').C.ends);
  assert.deepEqual(stats.changed,{UNIQUE:3014,SAME:603});
  fs.writeFileSync(path.join(__dirname,'regression.json'),JSON.stringify(stats,null,2)+'\n');
  console.log(stats);
}
module.exports={verifyGraph};
if(require.main===module)audit();
