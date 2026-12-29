'use strict';
// Optional acceptance with Playwright and an installed Chrome. No server.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
async function exercise(browser,width,height,touch=false) {
  const page=await browser.newPage({offline:true,viewport:{width,height},hasTouch:touch});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('requestfailed',r=>errors.push(r.url().slice(0,100)));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  page.setDefaultTimeout(5000);
  await page.addInitScript(()=>{
    const Native=Audio;
    window.tracks=[];
    window.Audio=function(){const t=new Native();tracks.push(t);return t;};
  });
  const click=q=>touch?page.tap(q):page.click(q);
  const shot=async label=>{
    if(!process.env.SHOTS)return;
    fs.mkdirSync(process.env.SHOTS,{recursive:true});
    await page.screenshot({path:process.env.SHOTS+'/'+width+'-'+label+'.png'});
  };
  const cell=async label=>{
    const loc=page.locator('#studyBoard');
    await loc.scrollIntoViewIfNeeded();
    const r=await loc.boundingBox(),u=(r.width-46)/10;
    const x=r.x+23+(label.charCodeAt(0)-64.5)*u,y=r.y+23+(Number(label.slice(1))-.5)*u;
    if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
  };
  const order=async(a,b,k)=>{
    await cell(a);await cell(b);await click('[data-action='+k+']');
  };
  try {
    await page.goto(pathToFileURL(process.env.GAME||'index.html').href);
    await page.waitForSelector('#modes[open]');
    assert.deepEqual(await page.locator('#modes > section:first-of-type button').allTextContents(),
      ['Академия флота','Против компьютера','Два игрока']);
    assert.deepEqual(await page.evaluate(()=>[OD.audio.state.enabled,OD.audio.state.musicEnabled,
      OD.audio.state.musicVolume,OD.audio.state.effectsVolume,tracks.length,tracks[0].paused]),[true,true,10.5,31.5,1,true]);
    await shot('menu');
    await click('#study');
    await page.waitForFunction(()=>OD.audio.state.playing&&tracks[0].currentTime>0&&tracks[0].volume===.105);
    assert.equal(await page.locator('[data-lesson]').count(),11);
    await shot('catalog');
    for(let n=1;n<=11;n++) {
      console.log(width,'lesson',n);
      await click('[data-lesson="'+n+'"]');
      await page.waitForTimeout(100);
      assert(await page.evaluate(()=>academy.scrollWidth<=academy.clientWidth+1));
      if([1,3,9,11].includes(n))await shot('lesson'+n);
      if(n===1){
        await click('[data-hull=corvette]');await page.waitForSelector('[data-result=no]');
        await click('[data-hull=carrier]');
      } else if(n===2){
        await cell('D5');await page.waitForSelector('[data-result=no]');
        await cell('A1');await cell('B9');
      } else if(n===3){
        await click('#studyCheck');await page.waitForSelector('[data-result=no]');
        await click('#studyAgain');
        await order('D5','E4','ATTACK');
      } else if(n===4){
        await order('B1','D2','MOVE');await order('B2','D3','MOVE');await order('B5','D5','MOVE');
      } else if(n===5){
        await order('B5','I5','ATTACK');await order('G7','I5','ATTACK');
      } else if(n===6)await order('A4','B5','SUPPORT');
      else if(n===7){
        await order('B8','I5','AIR_WING');await order('B5','I5','ATTACK');
      } else if(n===8)await order('B5','C5','MOVE');
      else if(n===9)await order('D6','E6','MOVE');
      if(n===11){
        await page.evaluate(()=>{
          const compute=OD.computePlan;
          OD.computePlan=(job,...args)=>{
            window.matrix=job.options.width;
            return compute(job,...args);
          };
        });
        await click('#studyCheck');
        await page.waitForSelector('#training:not([hidden])');
        let i=0;
        for(const [type,n] of Object.entries({corvette:8,frigate:2,cruiser:2,battlecruiser:2,battleship:1,carrier:1})) {
          await click('[data-type='+type+']');
          for(let j=0;j<n;j++,i++){
            const unit=await page.evaluate(()=>parseFloat(document.body.style.getPropertyValue('--half'))/5);
            const x=width/2+(Number(i>=8)-4.5)*unit,y=height/2+(i%8-4.5)*unit;
            if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
          }
        }
        await click('#advance');
        await page.waitForTimeout(410);
        assert.deepEqual(await page.evaluate(()=>window.matrix),[5,3]);
        await shot('training');
        await click('#advance');
        await page.waitForFunction(()=>document.querySelector('#phase').textContent.includes('WEGO')||
          !document.querySelector('#continue').hidden);
        if(!touch)await page.waitForSelector('#continue',{timeout:95000});
        await click('#restartTraining');await click('#quitTraining');
        await page.waitForSelector('#academy[open]');
      } else {
        if(n>1)await click('#studyCheck');
        if(n===7){await page.waitForTimeout(1400);await shot('wing');}
        await page.waitForSelector('[data-result=yes]',{timeout:55000});
        if(n===9)await shot('dominium');
      }
      await click('#studyList');
    }
    await click('#studyHome');
    await click('#hotseat');
    assert.equal(await page.locator('#red .row').count(),6);
    assert.equal(await page.locator('#red h3 b').textContent(),'16');
    assert.equal(await page.evaluate(()=>tracks.length),1);
    await click('#audioToggle');await click('#musicStop');
    await page.locator('#musicVolume').fill('26');
    await page.locator('#effectsVolume').fill('30');
    await page.waitForFunction(()=>tracks[0].paused);
    await page.reload();await click('#solo');
    assert.deepEqual(await page.evaluate(()=>[OD.audio.state.musicVolume,OD.audio.state.effectsVolume,
      OD.audio.state.musicEnabled,tracks[0].paused]),[26,30,false,true]);
    await click('[data-level=Commander]');await click('[data-side=red]');
    await page.waitForSelector('#red .row');
    await click('#audioToggle');
    await click('#soundEnabled');
    await page.reload();await click('#study');
    assert.deepEqual(await page.evaluate(()=>[OD.audio.state.enabled,tracks[0].paused]),[false,true]);
    assert.deepEqual(errors,[]);
    console.log(width,'OK');
  }catch(e){console.error(errors);await shot('failure');throw e;}
  finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
  try {await Promise.all([exercise(browser,1440,900),exercise(browser,390,844,true)]);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
