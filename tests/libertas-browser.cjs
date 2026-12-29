'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const audio='assets/music/arrival-loop.wav';
const bytes=fs.readFileSync(audio);
(async()=>{
  const host=await require('./libertas-server.cjs')();
  const context=await chromium.launchPersistentContext('',{channel:'chrome',hasTouch:true,viewport:{width:1024,height:768}});
  let page;
  const errors=[];
  context.on('request',req=>{
    if(/^https?:/.test(req.url())&&!req.url().startsWith(host.url)) errors.push(req.url());
  });
  await context.addInitScript(()=>{
    window.tracks=[];
    window.Audio=class extends Audio{constructor(){super();tracks.push(this);}};
  });
  const click=q=>page.tap(q);
  const title=word=>page.waitForFunction(w=>document.querySelector('#libertas summary')?.textContent.includes(w),word,{timeout:35000});
  async function open(){
    page=await context.newPage();
    page.on('pageerror',err=>errors.push(String(err)));
    await page.goto(host.url);
    await page.waitForSelector('#modes[open]');
    await title('сохранено');
  }
  async function inspect(){
    return page.evaluate(async()=>{
      const keys=await caches.keys();
      const names=await Promise.all(keys.map(async key=>(await (await caches.open(key)).keys()).length));
      return {keys,names};
    });
  }
  try{
    host.fail=audio;
    page=await context.newPage();
    await page.goto(host.url);
    await title('неполна');
    await click('#libertas summary');
    host.fail='';
    await click('#libertas button');
    await title('сохранено');
    console.log('Initial installation interrupted before Arrival, manual retry OK');
    const first=await inspect();
    assert.deepEqual(first.names,[53]);
    const client=await context.newCDPSession(page);
    const manifest=await client.send('Page.getAppManifest');
    assert.equal(manifest.errors.length,0);
    assert.equal(JSON.parse(manifest.data).display,'standalone');
    assert.deepEqual((await client.send('Page.getInstallabilityErrors')).installabilityErrors,[]);
    console.log(context.browser().version(),'manifest and installability OK',first);
    await page.close();
    host.offline=true;
    await context.setOffline(true);
    await open();
    assert(await page.evaluate(()=>!!navigator.serviceWorker.controller));
    assert.doesNotMatch(await page.locator('#libertas summary').innerText(),/готово/);
    for(const [field,status,first,last] of [
      ['bytes=0-1',206,0,1],['bytes=38043401-',206,38043401,38043403],
      ['bytes=-10',206,38043394,38043403],['bytes=38043403-50000000',206,38043403,38043403],
      ['bytes=38043404-',416],['bytes=4-2',416],['bytes=-0',416]
    ]){
      const response=await page.evaluate(async([url,range])=>{
        const res=await fetch(url,{headers:{Range:range}});
        return [res.status,res.headers.get('Content-Range'),[...new Uint8Array(await res.arrayBuffer())]];
      },[audio,field]);
      assert.deepEqual(response,[status,'bytes '+(status===206?first+'-'+last:'*')+'/'+bytes.length,
        status===206?[...bytes.subarray(first,last+1)]:[]]);
    }
    await click('#audioToggle');
    await click('#musicPlay');
    await title('готово');
    await page.waitForFunction(()=>tracks.length===1&&tracks[0].currentTime>1.3);
    const seconds=await page.evaluate(()=>tracks[0].duration);
    assert(seconds>140 && seconds<150);
    await page.locator('#musicVolume').fill('32');
    await page.waitForFunction(()=>tracks[0].volume===.32);
    await page.evaluate(()=>{tracks[0].currentTime=tracks[0].duration-.4;});
    await page.waitForFunction(()=>tracks[0].currentTime<2&&!tracks[0].paused);
    await click('#musicStop');
    await page.waitForFunction(()=>tracks[0].paused);
    await click('#musicPlay');
    await page.waitForFunction(()=>tracks.length===1&&!tracks[0].paused&&tracks[0].currentTime>1);
    console.log('Offline WAV, 7 ranges, play, volume, loop boundary, pause/resume OK',seconds);
    await page.close();
    await open();
    await click('#study');
    await page.waitForSelector('#academy[open]');
    await page.waitForFunction(()=>tracks.length===1&&tracks[0].currentTime>1.3&&tracks[0].volume===.32);
    await click('#studyHome');
    await click('#hotseat');
    await page.waitForSelector('#red .row');
    const unit=await page.evaluate(()=>parseFloat(document.body.style.getPropertyValue('--half'))/5);
    for(const side of ['red','blue']){
      let i=0;
      for(const [type,n] of Object.entries({corvette:8,frigate:2,cruiser:2,battlecruiser:2,battleship:1,carrier:1})){
        await click('[data-type='+type+']');
        for(let j=0;j<n;j++,i++){
          const x=side==='red'?Number(i>=8):9-Number(i>=8);
          await page.touchscreen.tap(512+(x-4.5)*unit,384+(i%8-4.5)*unit);
        }
      }
      await click('#advance');
      if(side==='red') await click('#accept');
    }
    await page.waitForTimeout(410);
    await click('#advance');
    await click('#accept');
    await page.waitForTimeout(410);
    await click('#advance');
    await page.waitForSelector('#continue');
    console.log('Restart + academy + two fleet deployments and handover OK');
    host.offline=false;
    await context.setOffline(false);
    async function update(version,fail){
      host.version=version;
      host.fail=fail;
      return page.evaluate(async()=>{
        const reg=await navigator.serviceWorker.getRegistration();
        const result=new Promise(resolve=>{
          reg.onupdatefound=()=>{
            const w=reg.installing;
            w.addEventListener('statechange',()=>{
              if(['redundant','installed'].includes(w.state)) resolve(w.state);
            });
          };
          setTimeout(()=>resolve('timeout'),30000);
        });
        await reg.update();
        return result;
      });
    }
    assert.equal(await update('interrupted',audio),'redundant');
    assert.equal(await page.evaluate(async()=>(await fetch('assets/music/arrival-loop.wav',{headers:{Range:'bytes=0-1'}})).status),206);
    assert.equal(await update('replacement',''),'installed');
    assert(await page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting&&!document.querySelector('#modes').open));
    for(let i=0;i<3 && await page.locator('#continue').textContent()!=='Новая партия';i++){
      await page.waitForTimeout(410);
      await click('#continue');
      await page.waitForTimeout(410);
      await click('#advance');
      await click('#accept');
      await page.waitForTimeout(410);
      await click('#advance');
      await page.waitForSelector('#continue');
    }
    assert.match(await page.locator('#phase').innerText(),/троекратное/i);
    assert(await page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting));
    console.log('Hot-seat draw completed while update was waiting');
    await page.close();
    await new Promise(resolve=>setTimeout(resolve,1300));
    await open();
    const next=await inspect();
    assert.deepEqual(next.names,[53]);
    assert(next.keys[0].endsWith(':replacement'));
    console.log('Failed update retained old files. Waiting update activated after close.');
    host.offline=true;
    await context.setOffline(true);
    await page.evaluate(async url=>{
      const c=await caches.open((await caches.keys())[0]);
      await c.delete(url);
    },audio);
    await click('#libertas summary');
    await title('неполна');
    assert(await page.isVisible('#libertas button'));
    host.offline=false;
    await context.setOffline(false);
    await title('сохранено');
    assert.deepEqual((await inspect()).names,[53]);
    await page.evaluate(async()=>{for(const key of await caches.keys()) await caches.delete(key);});
    host.offline=true;
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector('a:text("Повторить")');
    host.offline=false;
    await context.setOffline(false);
    await click('a');
    await page.waitForSelector('#modes[open]');
    await title('сохранено');
    assert.deepEqual((await inspect()).names,[53]);
    assert.deepEqual(errors,[]);
    console.log('Missing audio, cache eviction, offline fallback, recovery and no external requests OK');
  }catch(error){
    console.error(await page?.locator('#libertas').textContent({timeout:500}).catch(()=>null),errors);
    throw error;
  }finally{host.close();await context.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
