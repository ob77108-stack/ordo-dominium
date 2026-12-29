'use strict';
importScripts('./precache.js');
const root=self.registration.scope;
const prefix='ordo-dominium:'+new URL(root).pathname+':';
const release=prefix+bundle.version;
const paths=Object.keys(bundle.entries);
const shell=paths.filter(name=>name!==bundle.audio);
const url=name=>new URL(name,root).href;
const requests=new Map(paths.map(name=>[url(name),name]));
requests.set(root,'index.html');
const offlinePage='<!doctype html><html lang="ru"><meta charset="utf-8">'+
  '<meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>ORDO DOMINIUM</title><body style="background:#0b1828;color:#ffe1a3;font:18px system-ui;padding:8vw">'+
  '<h1>ORDO DOMINIUM</h1><p>Автономная копия неполна. Подключитесь к сети и повторите загрузку.</p>'+
  '<a style="color:inherit" href="./">Повторить</a></body></html>';

async function announce(message){
  for(const client of await self.clients.matchAll({includeUncontrolled:true,type:'window'}))
    if(client.url.startsWith(root)) client.postMessage(message);
}

// Verify independent 1 MiB blocks. Never expand the entire WAV into an ArrayBuffer.
async function verified(blob,entry){
  if(blob.size!==entry.size) return false;
  for(let i=0;i<entry.chunks.length;i++){
    const block=blob.slice(i*bundle.step,(i+1)*bundle.step);
    const digest=await crypto.subtle.digest('SHA-256',await block.arrayBuffer());
    const hex=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    if(hex!==entry.chunks[i]) return false;
  }
  return true;
}
let arrivalBlob;
async function ensure(cache,name,repair){
  const entry=bundle.entries[name],key=url(name);
  const saved=await cache.match(key);
  if(saved?.status===200 && saved.headers.get('X-Ordo-Version')===bundle.version &&
      await verified(await saved.blob(),entry)) return;
  if(name===bundle.audio) arrivalBlob=null;
  if(!repair) throw Error(name);
  const response=await fetch(key,{cache:'no-store',redirect:'error'});
  if(response.status!==200) throw Error(name);
  const blob=await response.blob();
  if(!await verified(blob,entry)) throw Error(name);
  await cache.put(key,new Response(blob,{headers:{
    'Content-Type':blob.type,'Content-Length':String(blob.size),
    'X-Ordo-Version':bundle.version
  }}));
}
let pending;
async function prepare(){
  const cache=await caches.open(release);
  for(const name of shell) await ensure(cache,name,true);
  await announce({type:'shell'});
  await ensure(cache,bundle.audio,true);
  await check(cache);
}
function repair(){
  return pending??=prepare().finally(()=>{pending=null;});
}
async function check(cache){
  for(const name of paths) await ensure(cache,name,false);
}
self.addEventListener('install',event=>{
  // A failed installation cannot replace the worker currently serving a battle.
  event.waitUntil((async()=>{
    const existed=await caches.has(release);
    try{await repair();}
    catch(error){
      if(!existed) await caches.delete(release);
      await announce({type:'failed'});
      throw error;
    }
  })());
});
self.addEventListener('activate',event=>{
  // Natural activation only. No skipWaiting, claim or forced reload.
  event.waitUntil((async()=>{
    for(const key of await caches.keys())
      if(key.startsWith(prefix)&&key!==release) await caches.delete(key);
    await announce({type:'active'});
  })());
});
self.addEventListener('message',event=>{
  const action=event.data?.type,port=event.ports[0];
  if(!port||!['check','repair'].includes(action)) return;
  event.waitUntil((async()=>{
    try{
      if(action==='repair') await repair();
      else await check(await caches.open(release));
      port.postMessage({ok:true,version:bundle.version});
    }catch{port.postMessage({ok:false});}
  })());
});

// Single byte ranges, including suffix and open-ended intervals. Ignore a
// malformed or multipart field and serve the full representation (RFC 9110).
function rangeResponse(blob,field){
  const total=blob.size;
  const headers={'Accept-Ranges':'bytes','Content-Type':'audio/wav'};
  const match=/^bytes=(\d*)-(\d*)$/i.exec(field.trim());
  if(!match||(!match[1]&&!match[2])) return new Response(blob,{headers:{...headers,'Content-Length':String(total)}});
  const first=match[1]?Number(match[1]):Math.max(0,total-Number(match[2]));
  const last=match[1]&&match[2]?Math.min(Number(match[2]),total-1):total-1;
  if(first>last||first>=total)
    return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+total}});
  return new Response(blob.slice(first,last+1),{status:206,headers:{...headers,
    'Content-Range':'bytes '+first+'-'+last+'/'+total,'Content-Length':String(last-first+1)}});
}
async function serve(event,name){
  const cache=await caches.open(release);
  const key=url(name);
  try{
    if(name==='index.html'){
      // Missing entries after storage eviction must not yield a broken shell.
      const existing=new Set((await cache.keys()).map(request=>request.url));
      if(shell.some(file=>!existing.has(url(file)))) {
        for(const file of shell) if(!existing.has(url(file))) await ensure(cache,file,true);
      }
    }
    let saved=await cache.match(key);
    if(!saved){
      await ensure(cache,name,true);
      saved=await cache.match(key);
    }
    if(!saved || saved.headers.get('X-Ordo-Version')!==bundle.version) throw Error(name);
    if(name===bundle.audio){
      const field=event.request.headers.get('Range');
      if(field){
        // Share one immutable backing Blob across concurrent and repeated seeks.
        arrivalBlob??=saved.blob().catch(error=>{arrivalBlob=null;throw error;});
        return rangeResponse(await arrivalBlob,field);
      }
    }
    return saved;
  }catch{
    if(name==='index.html') return new Response(offlinePage,{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});
    return new Response(null,{status:503});
  }
}
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET') return;
  const target=new URL(event.request.url);
  target.search=''; target.hash='';
  const name=requests.get(target.href);
  if(name) event.respondWith(serve(event,name));
});
