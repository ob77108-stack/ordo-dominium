'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),readline=require('node:readline');
const {position}=require('../battle-simulation/model.cjs');
const {analyze}=require('../resolution-p13/solver.cjs');
async function* records() {
  const stream=fs.createReadStream(__dirname+'/records.jsonl.gz').pipe(zlib.createGunzip());
  const lines=readline.createInterface({input:stream,crlfDelay:Infinity});
  try {for await(const line of lines) yield JSON.parse(line);}
  finally {lines.close();stream.destroy();}
}
// Each variable is incident to its own and/or target battle factor. Lists
// include the relevant sides of the counterfactual for each rejected row.
function explain(t) {
  const s=position(t.rows);
  const factors=[...new Set(s.flatMap(u=>[u.at,u.to]).filter(Boolean))].map(cell=>{
    const owner=s.find(u=>u.at===cell),incoming=s.filter(u=>u.to===cell).map(u=>u.id);
    return {cell,owner:owner?.id??null,incoming,
      dependsOn:incoming.concat(owner?.kind?[owner.id]:[])};
  });
  const result={...t,factors};
  if(t.kind==='REJECTED') {
    result.diagnosticOnly=analyze(t.rows,'B',{diagnostic:true,prior:t.prior}).groups;
    result.outcomes='All policies reject the support graph before confirmation';
  }
  return result;
}
async function find(source,id) {
  for await(const t of records()) if(id===undefined?t.n===Number(source):t.source===source&&String(t.id)===id)
    return explain(t);
  throw Error('Unknown source or ID');
}
module.exports={records,find,explain};
if(require.main===module) find(...process.argv.slice(2)).then(t=>console.log(JSON.stringify(t,null,2)));
