'use strict';
// Accessibility and layout checks on a real Chrome with emulated viewports.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const sizes=[[1440,900],[1280,800],[390,844],[375,667],[320,568],[844,390]];
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const errors=[];
    const p=await browser.newPage({offline:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(String(e)));
    p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
    await p.goto(pathToFileURL(process.env.GAME||'index.html').href);
    const click=q=>p.viewportSize().width<=844?p.tap(q):p.click(q);
    const eachSize=async(stage,inspect)=>{
      for(const [width,height] of sizes){
        await p.setViewportSize({width,height});
        await p.waitForTimeout(100);
        await inspect();
        if(stage!=='menu')assert(await p.evaluate(()=>{
          const header=document.querySelector('header').getBoundingClientRect();
          const toggle=audioToggle.getBoundingClientRect();
          const title=document.querySelector('header h1');
          const range=document.createRange();
          range.selectNodeContents(title);
          const text=range.getBoundingClientRect();
          return header.top>=toggle.bottom||header.bottom<=toggle.top||text.right<toggle.left;
        }),stage+' sound toggle overlaps heading at '+width);
        if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+width+'-'+stage+'.png'});
        console.log(width,stage,'OK');
      }
    };
    const visible=async selectors=>{
      const bad=await p.evaluate(selectors=>selectors.split(' ').filter(q=>{
        const el=document.querySelector(q);
        if(!el)return true;
        const {top,left,width,height,bottom,right}=el.getBoundingClientRect();
        return top<-.5||left<-.5||bottom>innerHeight+.5||right>innerWidth+.5||
          !el.contains(document.elementFromPoint(left+width/2,top+height/2));
      }),selectors);
      assert.deepEqual(bad,[],JSON.stringify(p.viewportSize())+' '+selectors+' clipped or covered '+bad);
    };
    await p.waitForSelector('#modes[open]');
    await eachSize('menu',async()=>{
      await visible('#study #solo #hotseat #audioToggle');
      await click('#audioToggle');
      await visible('#audioToggle #musicVolume #effectsVolume');
      assert.deepEqual(await p.evaluate(()=>[musicValue.textContent,effectsValue.textContent,
        musicVolume.valueAsNumber,effectsVolume.valueAsNumber]),['10,5%','31,5%',10.5,31.5]);
      await click('#musicStop');await click('#musicPlay');await click('#audioToggle');
      await click('#study');
      await p.keyboard.press('Tab');await p.keyboard.press('Shift+Tab');
      assert.equal(await p.evaluate(()=>getComputedStyle(document.activeElement).outlineColor),'rgb(255, 219, 134)');
      for(let n=1;n<=11;n++){
        await click('[data-lesson="'+n+'"]');
        const actions='#studyHome #studyList #studyAgain #audioToggle'+(n>1?' #studyCheck':'');
        await visible(actions);
        assert(await p.evaluate(()=>[academy,studyContent,document.documentElement].every(x=>x.scrollWidth<=x.clientWidth+1)));
        if(n>1)await visible('#studyBoard');
        if(n===9){
          if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+p.viewportSize().width+'-center.png'});
          await click('#audioToggle');await visible('#audioToggle #musicVolume #effectsVolume');await click('#audioToggle');
        }
        await p.locator('#studyHint').scrollIntoViewIfNeeded();
        await visible(actions);
        await click('#studyAgain');
        if(n===1){
          await click('[data-hull=carrier]');await visible(actions+' #studyCheck');
          await click('#studyCheck');assert.match(await p.textContent('#studyTitle'),/Развёртывание/);
        }
        if(n===10){
          await click('#studyCheck');await p.waitForSelector('[data-result=yes]');
          await visible(actions);await click('#studyCheck');
          assert.match(await p.textContent('#studyTitle'),/Учебное/);
        }
        await click('#studyList');
      }
      await click('#studyHome');
    });
    await p.evaluate(()=>localStorage.setItem('ordo-dominium.audio.v1',JSON.stringify({
      enabled:true,musicEnabled:false,musicVolume:15,effectsVolume:45
    })));
    await p.reload();await p.waitForSelector('#modes[open]');await click('#audioToggle');
    assert.deepEqual(await p.evaluate(()=>[musicValue.textContent,effectsValue.textContent,
      OD.audio.state.musicEnabled,OD.audio.state.playing]),['15%','45%',false,false]);
    await p.locator('#musicVolume').fill('0');
    await p.locator('#effectsVolume').fill('100');
    assert.deepEqual(await p.evaluate(()=>[musicValue.textContent,effectsValue.textContent,
      OD.audio.state.musicVolume,OD.audio.state.effectsVolume]),['0%','100%',0,100]);
    await click('#audioToggle');await click('#hotseat');
    const cell=async(x,y)=>{
      const {width,height}=p.viewportSize();
      const u=await p.evaluate(()=>parseFloat(document.body.style.getPropertyValue('--half'))/5);
      await p.touchscreen.tap(width/2+(x-4.5)*u,height/2+(y-4.5)*u);
    };
    const pass=async()=>{await click('#advance');await click('#accept');await p.waitForTimeout(400);};
    for(const side of [0,1]){
      if(!side)await eachSize('deployment',()=>visible('#audioToggle [data-type=corvette] [data-type=carrier]'));
      let i=0;
      for(const [type,n] of Object.entries({corvette:8,frigate:2,cruiser:2,battlecruiser:2,battleship:1,carrier:1})){
        await click('[data-type='+type+']');
        for(let j=0;j<n;j++,i++)await cell(side?9-Number(i>=8):Number(i>=8),i%8);
      }
      if(!side)await pass();else await click('#advance');
    }
    await eachSize('planning',()=>visible('#audioToggle #advance #home'));
    await cell(1,4);await cell(8,4);await click('[data-action=ATTACK]');
    await pass();await click('#advance');
    await eachSize('wego',async()=>{
      await visible('#audioToggle #home');
      assert.match(await p.textContent('#phase'),/WEGO/);
    });
    await p.waitForSelector('#continue',{timeout:85000});
    for(let i=0;i<2;i++){
      await p.waitForTimeout(400);await click('#continue');await p.waitForTimeout(400);
      await pass();await click('#advance');
    }
    assert.equal(await p.textContent('#continue'),'Новая партия');
    await eachSize('final',()=>visible('#audioToggle #continue #home'));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
