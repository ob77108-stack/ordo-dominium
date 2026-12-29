'use strict';
const source=require('../load.cjs').source+'\n'+require('node:fs').readFileSync(__dirname+'/ii.js','utf8');
module.exports={...Function(source+'\nreturn {OD,Lab,II}')(),source};
