'use strict';
// Build the portable file from the same classic scripts, in document order.
// No server, npm dependencies, transpilation or re-encoding of media.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=(file,encoding='utf8')=>fs.readFileSync(path.join(root,file),encoding);
function build() {
  const scripts=[],media=[];
  const html=read('index.html')
    .replace(/<!-- web-only -->[\s\S]*?<!-- \/web-only -->/g,'')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,file)=>'<style>\n'+read(file)+'\n</style>')
    .replace(/<script defer src="([^"]+)"><\/script>\s*/g,(_,file)=>{
      const source=read(file);
      if(/<\/script/i.test(source)) throw Error('Unsafe inline script: '+file);
      scripts.push('<script>\n'+source+'\n</script>');
      return '';
    });
  if(!scripts.length||/<script[^>]+src=|<link[^>]+stylesheet|<\/style[^>]*>.*<\/style/i.test(html))
    throw Error('Unexpected resource markup in index.html');
  function embed(file,type) {
    const bytes=read(file,null);
    if(!type) {
      if(bytes.readUInt32BE(0)===0x89504e47) type='image/png';
      else if(bytes.readUInt16BE(0)===0xffd8) type='image/jpeg';
      else throw Error('Unknown image: '+file);
    }
    media.push('<script type="'+type+'" id="'+file+'">'+bytes.toString('base64')+'</script>');
  }
  for(const side of ['red','blue']) {
    const dir='assets/'+side+'/';
    for(const name of fs.readdirSync(path.join(root,dir)).sort())
      if(/^[a-z]+\.png$/.test(name)) embed(dir+name);
  }
  if(media.length!==14) throw Error('Expected 14 fleet textures');
  embed('assets/music/arrival-loop.wav','audio/wav');
  return html.replace('</body>',()=>[...media,...scripts,'</body>'].join('\n'));
}
if(require.main===module) {
  const file=path.join(root,'offline','ORDO-DOMINIUM.html');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,build());
  console.log(file);
}
module.exports=build;
