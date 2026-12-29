'use strict';
const source=require('../006-b/load.cjs').source+'\n'+require('node:fs').readFileSync(__dirname+'/iii.js','utf8');
module.exports={...Function(source+'\nreturn {OD,Lab,II,III};')(),source};
