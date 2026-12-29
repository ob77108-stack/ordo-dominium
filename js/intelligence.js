'use strict';
OD.intelligence=(()=>{
  const core=OD.primusCore();
  const profiles=core.freeze({Cadet:[5,3],Commander:[9,7],Admiral:[14,10]});
  function deployment(side,seed) {
    const check=new OD.Deployment();
    check.state='DEPLOYMENT_'+side.toUpperCase();
    check.draft=core.deploy(core.briefing(side),seed);
    if(!check.ready) throw Error('Invalid computer deployment');
    return check.draft;
  }
  // Assign IDs only after both deployments. They stay public through P8 history.
  function reveal(human,opponent) {
    const both=human.concat(opponent);
    return core.observe(core.reveal(OD.command.bySide(s=>both.filter(h=>h.side===s))),'red');
  }
  function request(boundary,side,session,version,level,seed) {
    if(!Object.hasOwn(profiles,level)) throw Error('Unknown profile');
    const view=core.observe(boundary,side);
    const id={session,round:view.round,side,version};
    return core.freeze({id,view,options:{width:profiles[level],seed}});
  }
  function validate(view,plan) {
    if(!Array.isArray(plan)||plan.length>3||!core.compatible(plan)) throw Error('Invalid initiatives');
    const legal=core.actions(view,view.side);
    for(const a of plan) {
      if(!legal.some(b=>a.kind===b.kind&&a.shipId===b.shipId&&a.to===b.to&&
        (a.targetId??null)===(b.targetId??null))) throw Error('Invalid target');
    }
    OD.command.prepare(core.snapshot(view,{[view.side]:plan,[core.other(view.side)]:[]}));
    return core.freeze(plan);
  }
  return Object.freeze({profiles,deployment,reveal,request,validate,advance:core.advance,
    live:core.live,other:core.other,cooperate:core.cooperate});
})();
