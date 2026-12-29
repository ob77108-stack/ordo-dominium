'use strict';
const fs=require('node:fs'),path=require('node:path');
const files=['config','board','movement','command','protocol','battle','deployment','plans','game'].map(n=>'../../js/'+n+'.js').concat('lab.js','search.js','positions.js');
const source=files.map(n=>fs.readFileSync(path.join(__dirname,n),'utf8')).join('\n');
module.exports={...Function(source+'\nreturn {OD,Lab};')(),source};
