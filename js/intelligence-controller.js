'use strict';
// Owns just the opponent's deployment and a single immutable public request.
// Only the transport receives the request. No editor or UI callbacks cross it.
OD.Computer=(()=>{
  let serial=0;
  const I=OD.intelligence;
  return class {
    #fleet;
    #job;
    #task;
    #version=0;
    #compute;
    #session=++serial;
    constructor(human,level,seed=crypto.getRandomValues(new Uint32Array(1))[0],compute=OD.computePlan) {
      if(!OD.sides.includes(human)||!Object.hasOwn(I.profiles,level)) throw Error('Invalid setup');
      this.human=human;
      this.side=I.other(human);
      this.level=level;
      this.seed=seed;
      this.#compute=compute;
      this.#fleet=I.deployment(this.side,seed);
    }
    reveal(draft) {
      const initial=I.reveal(draft,this.#fleet);
      this.#fleet=null;
      return initial;
    }
    open(boundary) {
      this.cancel();
      this.#job=I.request(boundary,this.side,this.#session,++this.#version,this.level,
        (this.seed+Math.imul(boundary.round,2654435761))>>>0);
    }
    async run(round,accept,fail) {
      const job=this.#job;
      if(!job||this.#task||round!==job.id.round) return;
      const task=this.#task=new AbortController();
      this.stats={...job.id,seed:job.options.seed,level:this.level};
      const current=()=>this.#task===task&&job===this.#job&&job.id.session===this.#session&&
        job.id.version===this.#version&&job.id.side===this.side&&job.id.round===round;
      const plans=new OD.Plans();
      try {
        const plan=await this.#compute(job,task.signal,this.stats);
        if(!current()) return;
        const ships=I.live(job.view);
        I.validate(job.view,plan).forEach(({shipId,to,kind,targetId},i)=>{
          const ship=ships.find(h=>h.id===shipId),sequence=i+1,cell=OD.command.point(to);
          if(kind==='AIR_WING') {
            plans.wing=Object.freeze({kind,sequence,side:this.side,carrierId:shipId,
              x:ship.x,y:ship.y,to:Object.freeze(cell)});
          } else plans.target(ship,cell,{kind,shipId,targetId,sequence});
        });
      } catch(error) {
        if(!current()) return;
        this.#task=null;
        this.stats.error=String(error);
        fail(error);
        return;
      }
      this.#job=this.#task=null;
      accept(plans);
    }
    cancel() {
      this.#task?.abort();
      this.#task=this.#job=null;
    }
  };
})();
