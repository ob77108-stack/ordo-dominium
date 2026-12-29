const fs=require('node:fs'),path=require('node:path');
const files=['config','board','movement','command','protocol','battle','deployment','plans',
  'game','demo','timeline','player','primus.generated','intelligence','intelligence-worker'];
module.exports=(...extra)=>Function([...files,...extra].map(n=>fs.readFileSync(
  path.join(__dirname,'../js/'+n+'.js'),'utf8')).join('\n')+'\nreturn OD;')();
