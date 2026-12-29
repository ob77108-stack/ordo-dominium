'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'libertas-restart-'));
  const host=await require('./libertas-server.cjs')();
  const launch=()=>chromium.launchPersistentContext(profile,{channel:'chrome'});
  let context;
  try{
    context=await launch();
    const first=context.pages()[0];
    await first.goto(host.url);
    await first.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await context.close();
    host.offline=true;
    context=await launch();
    await context.setOffline(true);
    const page=context.pages()[0];
    await page.goto(host.url);
    await page.waitForSelector('#modes[open]');
    assert(await page.evaluate(()=>!!navigator.serviceWorker.controller));
    await page.click('#libertas summary');
    await page.waitForFunction(()=>document.querySelector('#libertas summary').textContent.includes('готово'));
    console.log('Offline restart in a fresh Chrome process with the same test profile OK');
  }finally{
    host.close();
    await context?.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
