'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),readline=require('node:readline');
const path=require('node:path');
async function* archive() {
  const input=fs.createReadStream(path.join(__dirname,'conflicts-p10.jsonl.gz')).pipe(zlib.createGunzip());
  const lines=readline.createInterface({input,crlfDelay:Infinity});
  try {for await(const line of lines) yield JSON.parse(line);}
  finally {lines.close();input.destroy();}
}
async function inspect(source,id) {
  for await(const row of archive()) if(row.source===source&&String(row.id)===id) {
    console.log(JSON.stringify(row,null,2));return;
  }
  throw Error('Unknown source or ID');
}
module.exports={archive};
if(require.main===module) inspect(...process.argv.slice(2));
