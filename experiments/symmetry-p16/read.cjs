'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),readline=require('node:readline');
async function* records(name) {
  if(!['split','empty','mini','duels'].includes(name))throw Error(name);
  const input=fs.createReadStream(__dirname+'/'+name+'.jsonl.gz');
  const stream=input.pipe(zlib.createGunzip());
  const lines=readline.createInterface({input:stream,crlfDelay:Infinity});
  try {for await(const line of lines) yield JSON.parse(line);}
  finally {lines.close();stream.destroy();input.destroy();}
}
async function find(n) {
  for(const name of ['split','empty','mini','duels'])for await(const r of records(name))if(r.n===Number(n))return r;
  throw Error('Unknown P14 number');
}
module.exports={records,find};
if(require.main===module)find(process.argv[2]).then(t=>console.log(JSON.stringify(t,null,2)));
