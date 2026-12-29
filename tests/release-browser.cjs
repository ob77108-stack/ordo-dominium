'use strict';
// Two complete UI games. Only the presentation clock is accelerated.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
  const host=process.env.PWA?await require('./libertas-server.cjs')():null;
  const browser=await chromium.launch({channel:'chrome'});
  try {
    const page=await browser.newPage({offline:!host,viewport:{width:1280,height:800}});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(host?.url))errors.push(r.url());});
    page.setDefaultTimeout(15000);
    await page.addInitScript(()=>{
      window.tracks=[];
      window.Audio=class extends Audio {constructor(){super();tracks.push(this);}};
      window.activeWorkers=new Set();
      window.Worker=class extends Worker {
        constructor(...args){super(...args);activeWorkers.add(this);}
        terminate(){activeWorkers.delete(this);super.terminate();}
      };
    });
    const click=q=>page.click(q);
    if(host){
      await page.goto(host.url);
      await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
      host.offline=true;
      await page.context().setOffline(true);
      await page.reload();
      assert(await page.evaluate(()=>!!navigator.serviceWorker.controller));
    }else await page.goto(pathToFileURL(process.env.GAME||'index.html').href);
    await page.waitForSelector('#modes[open]');
    if(process.env.SEED) await page.evaluate(seed=>{
      OD.Computer=class extends OD.Computer{
        constructor(human,level){super(human,level,seed);}
      };
    },Number(process.env.SEED));
    await page.evaluate(()=>{
      const draw=OD.render,resolve=OD.Game.prototype.resolveBattle,plan=OD.computePlan;
      window.rounds=0;
      window.jobs=[];
      OD.render=(...args)=>{if(args[0].canvas.id==='board')window.match=args[3];return draw(...args);};
      OD.Game.prototype.resolveBattle=function(...args){rounds++;return resolve.apply(this,args);};
      OD.computePlan=(job,...args)=>{jobs.push(job.options.width);return plan(job,...args);};
      const frame=window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame=f=>frame(t=>f(window.match?.state==='WEGO_PLAYING'?t*8:t));
    });
    await click('#study');await click('[data-lesson="11"]');await click('#studyCheck');
    for(const tutorial of [true,false]){
      if(!tutorial){
        await click('#solo');await click('[data-level=Commander]');await click('[data-side=red]');
      }
      const mark=await page.evaluate(()=>[rounds,jobs.length]);
      const u=await page.evaluate(()=>parseFloat(document.body.style.getPropertyValue('--half'))/5);
      const cell=(x,y)=>page.mouse.click(640+(x-4.5)*u,400+(y-4.5)*u);
      let i=0;
      for(const [type,n] of Object.entries({corvette:8,frigate:2,cruiser:2,battlecruiser:2,battleship:1,carrier:1})){
        await click('[data-type='+type+']');
        for(let j=0;j<n;j++,i++)await cell(Number(i>=8),i%8);
      }
      await click('#advance');
      let remaining=32;
      for(let r=1;;r++){
        assert(r<=100,'Trial limit reached without an outcome');
        await page.waitForFunction(()=>match.commander==='red');
        assert(await page.evaluate(()=>match.initiatives===0&&!match.result&&!match.battleInput()));
        await page.waitForTimeout(390);
        if(r===1){
          // Choose a legal first move from public information, then hold position.
          await cell(1,4);await cell(2,4);await click('[data-action=MOVE]');
          assert.equal(await page.evaluate(()=>match.initiatives),1);
        }
        await click('#advance');
        await page.waitForSelector('#continue',{timeout:45000});
        const receipt=await page.evaluate(()=>{
          const g=match,b=g.result;
          return {r:g.round,rounds,jobs:jobs.length,width:jobs.at(-1),state:g.state,
            outcome:b.outcome,alive:b.board.length,losses:Object.values(b.lossesBySide).flat().length,
            ok:!g.diagnostic&&!g.computerError&&!g.visual&&g.ships.length===b.board.length&&
              g.ships.every(h=>b.board.some(s=>s.id===h.id&&s.cell===OD.board.label(h)))&&
              tracks.length===1&&!tracks[0].paused&&tracks[0].volume===.105&&activeWorkers.size===0};
        });
        console.log(tutorial?'training':'ordinary',JSON.stringify(receipt));
        assert(receipt.ok);
        assert.equal(receipt.r,r);assert.equal(receipt.rounds-mark[0],r);
        assert.equal(receipt.jobs-mark[1],r);
        assert.deepEqual(receipt.width,tutorial?[5,3]:[9,7]);
        remaining-=receipt.losses;assert.equal(remaining,receipt.alive);
        await page.waitForTimeout(390);
        if(receipt.state==='GAME_ENDED'){
          assert.equal(receipt.outcome.next,'END');
          if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+(tutorial?'training':'ordinary')+'-end.png'});
          if(tutorial){
            await click('#restartTraining');await page.waitForSelector('#red .row');
            assert(await page.evaluate(()=>!match.round&&!match.result&&!match.ships.length));
            await click('#quitTraining');await page.waitForSelector('#academy[open]');await click('#studyHome');
          }else{
            await click('#continue');await click('#hotseat');await page.waitForSelector('#red .row');
            assert(await page.evaluate(()=>!match.round&&!match.result&&!match.ships.length));
          }
          break;
        }
        assert.equal(receipt.state,'BATTLE_RESULT');
        await click('#continue');
      }
    }
    assert.deepEqual(errors,[]);
    console.log(browser.version(),'complete');
  }finally{host?.close();await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
