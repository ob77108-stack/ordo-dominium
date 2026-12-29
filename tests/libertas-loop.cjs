'use strict';
// A full track in real time. No seek, accelerated clocks or synthetic audio.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const host=await require('./libertas-server.cjs')();
  const context=await chromium.launchPersistentContext('',{channel:'chrome'});
  try{
    await context.addInitScript(()=>{
      window.tracks=[];
      window.wraps=0;
      window.faults=0;
      window.Audio=class extends Audio{
        constructor(){
          super();
          tracks.push(this);
          let last=0;
          this.addEventListener('timeupdate',()=>{
            if(last>this.duration-2&&this.currentTime<2) wraps++;
            last=this.currentTime;
          });
          this.addEventListener('error',()=>faults++);
        }
      };
    });
    const first=context.pages()[0];
    await first.goto(host.url);
    await first.evaluate(async()=>{await navigator.serviceWorker.ready;});
    host.offline=true;
    await context.setOffline(true);
    const page=await context.newPage();
    await first.close();
    await page.goto(host.url);
    await page.click('#study');
    await page.waitForFunction(()=>tracks.length===1&&tracks[0].currentTime>1);
    await page.waitForFunction(()=>wraps===1&&tracks[0].currentTime>1,null,{timeout:180000});
    const result=await page.evaluate(()=>({wraps,faults,tracks:tracks.length,playing:!tracks[0].paused}));
    assert.deepEqual(result,{wraps:1,faults:0,tracks:1,playing:true});
    console.log(result);
  }finally{host.close();await context.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
