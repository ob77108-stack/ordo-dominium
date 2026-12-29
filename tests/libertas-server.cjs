'use strict';
// A loopback-only origin with the same base path as GitHub Pages.
const http=require('node:http'), fs=require('node:fs'),path=require('node:path');
const types={html:'text/html',js:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',png:'image/png',wav:'audio/wav'};
module.exports=async function host(probe){
  const state={version:'initial',fail:'',offline:false,hits:0};
  const server=http.createServer((req,res)=>{
    if(probe?.(req,res,state)) return;
    const file=req.url.split('?')[0].replace(/^\/ordo-dominium\//,'')||'index.html';
    const type=types[path.extname(file).slice(1)];
    if(state.offline||state.fail===file) return res.destroy();
    if(!type||!/^([a-z0-9-]+\/)*[a-z0-9.-]+$/.test(file)||!fs.existsSync(file)) return res.writeHead(404).end();
    state.hits++;
    const headers={'Content-Type':type,'Cache-Control':'no-store'};
    if(file==='sw.js'||file==='precache.js'){
      let data=fs.readFileSync(file,'utf8');
      if(state.version!=='initial') data=data.replace(/"version": "[0-9a-f]+"/,'"version": "'+state.version+'"');
      return res.writeHead(200,headers).end(data+'\n// '+state.version);
    }
    const size=fs.statSync(file).size;
    const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
    const start=match?+match[1]:0,end=Math.min(size-1,+match?.[2]||size-1);
    if(match) headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
    res.writeHead(match?206:200,{...headers,'Content-Length':end-start+1,'Accept-Ranges':'bytes'});
    const stream=fs.createReadStream(file,{start,end});
    res.on('close',()=>stream.destroy());
    stream.pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return Object.assign(state,{url:'http://127.0.0.1:'+server.address().port+'/ordo-dominium/',close:()=>server.close()});
};
