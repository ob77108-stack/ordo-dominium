'use strict';
// The portable build stores the original media as inert base64 blocks.
// Resolve lazily. Blob URLs are local to the document and live until unload.
OD.resource=path=>{
  const block=document.getElementById(path);
  if(!block) return path;
  const encoded=block.textContent,parts=[];
  const chunk=65536; // aligned to complete base64 groups
  for(let i=0;i<encoded.length;i+=chunk) {
    const raw=atob(encoded.slice(i,i+chunk)),bytes=new Uint8Array(raw.length);
    for(let j=0;j<raw.length;j++) bytes[j]=raw.charCodeAt(j);
    parts.push(bytes);
  }
  const url=URL.createObjectURL(new Blob(parts,{type:block.type}));
  block.remove();
  return url;
};
