'use strict';
// A same-origin test frame. Only the harness stays online during the second load.
const {execFileSync}=require('node:child_process');
async function probe(){
  const frame=document.querySelector('iframe');
  const log=msg=>fetch('/probe/'+encodeURIComponent(msg),{method:'POST'});
  try{
    await log(navigator.userAgent);
    const wait=async()=>{
      for(let n=0;n<160;n++){
        await new Promise(resolve=>setTimeout(resolve,250));
        const doc=frame.contentDocument;
        if(doc?.querySelector('#modes[open]')&&doc.querySelector('#libertas summary')?.textContent.includes('сохранено')) return;
      }
      throw Error(frame.contentDocument?.querySelector('#libertas')?.textContent||'Menu missing');
    };
    await wait();
    await log('disconnect');
    frame.contentWindow.location.reload();
    await new Promise(resolve=>frame.addEventListener('load',resolve,{once:true}));
    await wait();
    const win=frame.contentWindow;
    if(!win.navigator.serviceWorker.controller) throw Error('uncontrolled');
    const result=await win.fetch('./assets/music/arrival-loop.wav',{headers:{Range:'bytes=0-3'}});
    if(result.status!==206||await result.text()!=='RIFF') throw Error('range');
    const doc=frame.contentDocument;
    doc.querySelector('#study').click();
    if(!doc.querySelector('#academy[open]')) throw Error('academy');
    await log('pass');
    document.body.innerText='ORDO DOMINIUM · Проверка запуска Safari завершена. Вкладку можно закрыть.';
  }catch(e){await log('fail '+e.message);}
}
(async()=>{
  let timer;
  const host=await require('./libertas-server.cjs')((req,res,state)=>{
    if(!req.url.startsWith('/probe/')) return false;
    if(req.method==='GET'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<iframe style="width:95vw;height:90vh" src="/ordo-dominium/"></iframe><script>('+probe+')()</script>');
    }else{
      const info=decodeURIComponent(req.url.slice(7));
      console.log(info);
      res.end();
      if(info==='disconnect') state.offline=true;
      if(info==='pass'||info.startsWith('fail')){
        clearTimeout(timer);
        host.close();
        process.exitCode=Number(info!=='pass');
      }
    }
    return true;
  });
  timer=setTimeout(()=>{host.close();process.exitCode=1;console.error('timeout');},100000);
  execFileSync('open',['-a','Safari',new URL('/probe/',host.url).href]);
})();
