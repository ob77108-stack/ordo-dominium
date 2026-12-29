'use strict';
OD.modes=(start,study)=>{
  const dialog=document.getElementById('modes');
  const audioToggle=document.getElementById('audioToggle');
  const audioPanel=document.getElementById('audioPanel');
  const pages=[...dialog.querySelectorAll('section')];
  let level='Commander';
  function show(index=0) {
    dialog.append(audioToggle,audioPanel);
    pages.forEach((p,i)=>p.hidden=index!==i);
    if(!dialog.open) dialog.showModal();
    pages[index].querySelector(index===1?'[data-level="'+level+'"]':'button').focus({preventScroll:true});
  }
  dialog.oncancel=e=>{e.preventDefault();show();};
  dialog.onclick=e=>{
    if(e.target.closest('#audioPanel,#audioToggle')) return;
    const button=e.target.closest('button');
    if(!button) return;
    if(button.id==='study') {
      audioPanel.hidden=true;
      audioToggle.setAttribute('aria-expanded','false');
      dialog.close();
      return study();
    }
    const {page,side,level:choice}=button.dataset;
    if(page) return show(Number(page));
    if(choice) {
      level=choice;
      return show(2);
    }
    let next;
    try {
      next=new OD.Game({computer:side?new OD.Computer(side,level):null});
    } catch(error) {
      console.error('Deployment failed',error);
      dialog.querySelector('output').hidden=false;
      return;
    }
    dialog.querySelector('output').hidden=true;
    audioPanel.hidden=true;
    audioToggle.setAttribute('aria-expanded','false');
    dialog.close();
    document.body.append(audioToggle,audioPanel);
    start(next);
  };
  return show;
};
