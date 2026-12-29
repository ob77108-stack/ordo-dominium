'use strict';
// macOS Safari only. Remote Automation must be enabled by the operator.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
  const host=await require('./libertas-server.cjs')();
  const driver=spawn('safaridriver',['-p','49328'],{stdio:'inherit'});
  let id;
  async function request(path,data,method='POST'){
    const response=await fetch('http://127.0.0.1:49328/session'+path,{
      method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(30000)});
    const {value}=await response.json();
    if(value?.error) throw Error(value.message);
    return value;
  }
  try{
    await wait(1300);
    const session=await request('',{capabilities:{alwaysMatch:{browserName:'safari'}}});
    id='/'+session.sessionId;
    console.log('Safari',session.capabilities.browserVersion);
    const js=script=>request(id+'/execute/sync',{script,args:[]});
    const until=async expression=>{
      for(let i=0;i<60;i++){
        if(await js('return !!('+expression+')')) return;
        await wait(500);
      }
      throw Error('Timed out: '+expression+' '+await js('return document.body.innerText.slice(-280)'));
    };
    await request(id+'/url',{url:host.url});
    await until("document.querySelector('#libertas summary')?.textContent.includes('сохранено')");
    host.offline=true;
    await request(id+'/refresh',{});
    await until("navigator.serviceWorker.controller && document.querySelector('#modes[open]')");
    const el=await request(id+'/element',{using:'css selector',value:'#study'});
    await request(id+'/element/'+Object.values(el)[0]+'/click',{});
    await until("OD.audio.state.playing && document.querySelector('#academy[open]')");
    assert(await js("return OD.audio.state.source==='Arrival'"));
    console.log('Server disconnected, controlled reload, academy, Arrival play OK');
  }finally{
    host.close();
    if(id) await request(id,undefined,'DELETE').catch(()=>{});
    driver.kill();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
