'use strict';
OD.computePlan=(()=>{
  function workerMain(factory) {
    const core=factory();
    self.onmessage=({data:{id,view,options}})=>{
      const received=performance.timeOrigin+performance.now();
      const search=core.search(core.freeze(view),options);
      let pulse=performance.now(),step=search.next();
      while(!step.done) {
        if(performance.now()-pulse>1000) {
          self.postMessage({id,alive:true});
          pulse=performance.now();
        }
        step=search.next();
      }
      self.postMessage({id,result:step.value,received,sent:performance.timeOrigin+performance.now()});
    };
    self.postMessage({ready:true});
  }
  const source='('+workerMain+')('+OD.primusCore+')';
  function background(job,signal,stats) {
    return new Promise((resolve,reject)=>{
      let worker,url,timer,started=false;
      const start=performance.now();
      function settle(error,result) {
        clearTimeout(timer);
        signal.removeEventListener('abort',cancel);
        worker?.terminate();
        if(url) URL.revokeObjectURL(url);
        if(error) reject(error);
        else resolve(result);
      }
      const cancel=()=>settle(signal.reason);
      try {
        signal.throwIfAborted();
        url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
        worker=new Worker(url);
        signal.addEventListener('abort',cancel,{once:true});
        worker.onerror=e=>{e.preventDefault();settle(Error('Worker failure'));};
        worker.onmessageerror=()=>settle(Error('Worker serialization'));
        // A silent exit has no browser event. Recover with a fresh, full search.
        function watch() {
          clearTimeout(timer);
          timer=setTimeout(()=>{
            if(globalThis.document?.hidden) watch();
            else settle(Error('Worker unresponsive'));
          },60000);
        }
        watch();
        worker.onmessage=({data})=>{
          try {
            if(data?.ready&&!started) {
              started=true;
              stats.startup=performance.now()-start;
              stats.sent=performance.timeOrigin+performance.now();
              worker.postMessage(job);
              return;
            }
            if(!started||!Object.keys(job.id).every(k=>job.id[k]===data.id[k]))
              throw Error('Stale reply');
            if(data.alive) return watch();
            stats.transfer=data.received-stats.sent+performance.timeOrigin+performance.now()-data.sent;
            settle(null,data.result);
          } catch(error) {settle(error);}
        };
      } catch(error) {settle(error);}
    });
  }
  return async function computePlan(job,signal,stats={}) {
    function verified(r) {
      const [n,m]=job.options.width;
      if(!r?.complete||!Number.isInteger(r.completed)||r.completed<1||r.completed>n||
         !Number.isInteger(r.simulations)||r.simulations%r.completed||
         r.simulations<r.completed||r.simulations>m*r.completed) throw Error('Incomplete search');
      const plan=OD.intelligence.validate(job.view,r.plan);
      Object.assign(stats,{simulations:r.simulations,ms:r.ms});
      return plan;
    }
    try {
      stats.mode='worker';
      const result=await background(job,signal,stats);
      signal.throwIfAborted();
      return verified(result);
    } catch(error) {
      signal.throwIfAborted();
      stats.fault=String(error);
      stats.mode='cooperative';
      const result=await OD.intelligence.cooperate(job.view,{...job.options,signal,sliceMs:6});
      signal.throwIfAborted();
      return verified(result);
    }
  };
})();
