'use strict';
// A separate Chrome profile and random local origin. Remove only this test install.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
  const host=await require('./libertas-server.cjs')();
  const context=await chromium.launchPersistentContext('',{channel:'chrome',args:['--test-type']});
  const page=context.pages()[0],manifestId=host.url;
  const cdp=await context.newCDPSession(page);
  let installed=false;
  try{
    await page.goto(host.url);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    assert.equal((await cdp.send('Page.getAppManifest')).manifest.id,manifestId);
    await cdp.send('PWA.install',{manifestId,installUrlOrBundleUrl:host.url});
    installed=true;
    console.log('Chrome PWA installed');
    await cdp.send('PWA.changeAppUserSettings',{manifestId,displayMode:'standalone'});
    host.offline=true;
    const opened=context.waitForEvent('page',{timeout:15000});
    opened.catch(()=>{});
    await cdp.send('PWA.launch',{manifestId});
    const app=await opened;
    await app.waitForSelector('#modes[open]');
    console.log(await app.evaluate(()=>[location.href,matchMedia('(display-mode: standalone)').matches,!!navigator.serviceWorker.controller]));
    assert(await app.evaluate(()=>matchMedia('(display-mode: standalone)').matches&&!!navigator.serviceWorker.controller));
    console.log('Standalone cold launch with server disconnected OK');
    await app.close();
  }finally{
    try{if(installed) await cdp.send('PWA.uninstall',{manifestId});}
    finally{host.close();await context.close();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
