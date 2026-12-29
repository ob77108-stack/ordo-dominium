'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const hash=data=>require('node:crypto').createHash('sha256').update(data).digest('hex');
const read=name=>fs.readFileSync(name);
const bundle=vm.runInNewContext(read('precache.js')+'\nbundle');
test('LIBERTAS · exact scope, PNG dimensions, 48 runtime files and five additions',()=>{
  const manifest=JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.display,'standalone');
  assert.equal(manifest.start_url,'./');
  assert.equal(manifest.scope,'./');
  assert(!manifest.id);
  const icons=['assets/icons/apple-touch-icon.png',...new Set(manifest.icons.map(icon=>icon.src))];
  for(const [index,name] of icons.entries()){
    const data=read(name);
    assert.equal(data.readUInt32BE(),0x89504e47);
    assert.equal(data.readUInt32BE(16),[180,192,512][index]);
    assert.equal(data.readUInt32BE(20),data.readUInt32BE(16));
  }
  const game=['index.html','css/main.css','assets/music/arrival-loop.wav'];
  for(const dir of ['js','assets/red','assets/blue'])
    for(const file of fs.readdirSync(dir)) if(file!=='offline.js') game.push(dir+'/'+file);
  assert.equal(game.length,48);
  assert.deepEqual(Object.keys(bundle.entries).sort(),[...game,...icons,'js/offline.js','manifest.webmanifest'].sort());
  require('node:child_process').execFileSync(process.execPath,['tools/build-precache.cjs','--check']);
});
test('LIBERTAS · immutable P18, ROBUST I, fleets and WAV',()=>{
  const files=read('docs/libertas-baseline.sha256').toString().trim().split('\n');
  assert.equal(files.length,24);
  for(const line of files){
    const [sha,name]=line.split('  ');
    assert.equal(hash(read(name)),sha,name);
  }
});
test('LIBERTAS · independent portable HTML, including offline audio',()=>{
  const html=require('../tools/build-offline.cjs')();
  assert.doesNotMatch(html,/<link |<script[^>]+src=|manifest\.webmanifest|sw\.js/);
  const assets=[...html.matchAll(/<script type="[^"]+" id="([^"]+)">([a-z0-9+/=]+)<\/script>/gi)];
  assert.equal(assets.length,15);
  for(const [,name,data] of assets) assert.equal(hash(Buffer.from(data,'base64')),hash(read(name)));
});
test('LIBERTAS · refuse damaged chunks and incorrect lengths',async()=>{
  const context={importScripts(){},bundle,URL,Response,crypto,
    self:{registration:{scope:'https://example.invalid/ordo-dominium/'},addEventListener(){}}};
  const verified=vm.runInNewContext(read('sw.js')+'\nverified',context);
  const name='js/battle.js',bytes=read(name);
  assert(await verified(new Blob([bytes]),bundle.entries[name]));
  bytes[bytes.length-1]^=1;
  assert(!await verified(new Blob([bytes]),bundle.entries[name]));
  assert(!await verified(new Blob([bytes.subarray(1)]),bundle.entries[name]));
});
