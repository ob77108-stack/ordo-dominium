'use strict';
// Shared Hot-seat and single-player session. Only the editable orders are passed to the renderer.
OD.Game = class extends OD.Deployment {
  plans=new OD.Plans();
  #locked={};
  #sequence=0;
  #wings={};
  #pending=null;
  #receipt=null;
  #boundary=null;
  #round=0;
  get round() {return this.#round;}
  get humanSide() {return this.#computer?.human??null;}
  get dominium() {return this.#boundary?.dominium??null;}
  // During playback only the input boundary is public.
  get visibleDominium() {
    if(this.handingOver) return null;
    const pending=this.state==='WEGO_CALCULATED'||this.state==='WEGO_PLAYING';
    const d=pending?this.#receipt.snapshot.dominium:this.dominium;
    return d?.active?d:null;
  }
  #resolving=false;
  #player=null;
  get visual() {return this.#player?.frame??null;}
  startVisual() {
    if(this.state!=='WEGO_CALCULATED') return null;
    this.#player=new OD.BattlePlayer(this.#receipt.snapshot,this.result);
    this.state='WEGO_PLAYING';
    return this.#player;
  }
  finishVisual(error=null,player=this.#player) {
    if(player!==this.#player||(!error&&!player?.finished)) return;
    if(!['WEGO_CALCULATED','WEGO_PLAYING'].includes(this.state)) return;
    if(error) this.diagnostic={error,stage:'presentation'};
    this.#player=null;
    this.state=this.result.outcome.next==='END'?'GAME_ENDED':'BATTLE_RESULT';
    if(this.state==='GAME_ENDED') this.#computer?.cancel();
    return this.dominium.active&&!this.#receipt.snapshot.dominium.active;
  }
  diagnostic=null;
  rejection=null;

  get initiatives() {return this.plans.orders.size+Number(!!this.plans.wing);}
  get result() {return this.#receipt?.result??null;}
  get fleet() {return this.#boundary?.fleet??this.confirmed;}

  #computer;
  #opponentPlan=null;
  computerError=null;
  onComputerChange=null;
  constructor({spentWings=[],computer=null}={}) {
    super();
    this.#computer=computer;
    if(computer) this.state='DEPLOYMENT_'+computer.human.toUpperCase();
    for(const side of OD.sides) {
      this.#wings[side]=Object.freeze({
        side,carrierId:side+':carrier',
        status:spentWings.includes(side)?'spent':'available',order:null
      });
    }
  }
  get activeWing() {
    return this.#wings[this.commander] || null;
  }
  canPlanWing(ship) {
    return this.activeWing?.status==='available' && ship?.type==='carrier' &&
      ship.side===this.commander && !ship.lost && this.confirmed.includes(ship);
  }
  previewWing(ship,to) {
    if(!this.canPlanWing(ship)) return {error:'AIR_RESOURCE'};
    if(!to||!Number.isInteger(to.x)||!Number.isInteger(to.y)||!OD.board.cell(to.x,to.y))
      return {error:'TARGET'};
    const prior=this.plans.wing;
    const after=this.initiatives+Number(!prior);
    if(after>3) return {error:'L2'};
    return {kind:'AIR_WING',prior,after,drops:[],same:prior?.to.x===to.x&&prior.to.y===to.y};
  }
  orderWing(ship,to) {
    const preview=this.previewWing(ship,to);
    this.rejection=preview.error??null;
    if(preview.error) return false;
    if(preview.same) return true;
    const {side,x,y}=ship;
    this.plans.wing=Object.freeze({
      kind:'AIR_WING',sequence:++this.#sequence,
      side,carrierId:this.activeWing.carrierId,x,y,to:Object.freeze({x:to.x,y:to.y})
    });
    return true;
  }
  cancelWing() {
    if(this.commander) this.plans.wing=null;
  }

  get commander() {
    if(this.state==='PLANNING_RED') return 'red';
    if(this.state==='PLANNING_BLUE') return 'blue';
    return null;
  }
  get handingOver() {
    return this.state==='HANDOVER' || this.state==='COMMAND_HANDOVER';
  }
  get phase() {
    if(this.state==='WAITING') return 'Противник завершает планирование…';
    if(this.commander) return 'Планирование';
    if(this.state==='WEGO_PLAYING'||this.state==='WEGO_CALCULATED') return 'WEGO';
    if(this.result) {
      const {winner,reason}=this.result.outcome;
      if(!winner) return 'Боевой раунд завершён';
      if(winner==='draw') return reason==='threefold'?'Ничья · Троекратное повторение позиции':'Ничья · Взаимное уничтожение флотов';
      return (winner==='red'?'Победа Красных':'Победа Синих')+
        (reason==='DOMINIUM'?' · DOMINIUM':' · Флот противника уничтожен');
    }
    if(this.diagnostic) return 'Расчёт остановлен · Приказы сохранены';
    if(this.state==='WEGO_READY') return 'Флоты готовы к бою';
    return super.phase;
  }
  get ships() {
    return this.commander || this.result || this.state==='WAITING' || this.state==='WEGO_READY' ? this.confirmed : super.ships;
  }
  get ready() {
    return !!this.commander || super.ready;
  }
  #trial(ship,target,support) {
    const kind=support?'SUPPORT':target.attack?'ATTACK':'MOVE';
    const candidate={shipId:ship.id,kind};
    if(support) candidate.targetId=target.targetId;
    const drops=[],retained=[];
    for(const [key,o] of this.plans.orders) {
      if(o.shipId===ship.id) continue;
      if(!support&&o.kind==='SUPPORT'&&o.targetId===ship.id) drops.push(key);
      else retained.push(o);
    }
    const error=OD.command.planError([...retained,candidate],this.plans.wing);
    return {error,candidate,drops};
  }
  targetsFor(ship,support=false) {
    if(!this.commander || ship?.side!==this.commander || !this.confirmed.includes(ship)) return [];
    return OD.movement.targets(this.confirmed,ship,support).filter(t=>!this.#trial(ship,t,support).error);
  }
  // The menu and the final write share the editor's geometry and DAG checks.
  previewOrder(ship,to,support=false) {
    if(!this.commander||ship?.side!==this.commander||!this.confirmed.includes(ship)||!to)
      return {error:'TARGET'};
    const prior=this.plans.orders.get(OD.board.label(ship));
    if(!support&&ship.x===to.x&&ship.y===to.y)
      return {kind:'CANCEL',prior,drops:[],after:this.initiatives-Number(!!prior)};
    const target=OD.movement.targets(this.confirmed,ship,support).find(t=>t.x===to.x&&t.y===to.y);
    if(!target) return {error:'TARGET'};
    const {candidate,drops,error}=this.#trial(ship,target,support);
    if(error) return {error};
    const same=prior?.kind===candidate.kind&&prior.to.x===to.x&&prior.to.y===to.y;
    return {kind:candidate.kind,candidate,target,prior,same,drops,
      after:this.initiatives+Number(!prior)-drops.length};
  }
  order(ship,to,support=false) {
    const preview=this.previewOrder(ship,to,support);
    this.rejection=preview.error??null;
    if(preview.error) return false;
    if(preview.kind==='CANCEL') {
      this.plans.orders.delete(OD.board.label(ship));
      return true;
    }
    if(preview.same) return true;
    for(const source of preview.drops) this.plans.orders.delete(source);
    this.plans.target(ship,preview.target,{...preview.candidate,sequence:++this.#sequence});
    return true;
  }
  #openPlanning(boundary) {
    this.state='PLANNING_'+this.#computer.human.toUpperCase();
    this.#computer.open(boundary);
    this.#compute();
  }
  #compute() {
    const round=this.round;
    const valid=()=>this.round===round&&(this.commander||this.state==='WAITING');
    this.computerError=null;
    this.#computer.run(round,plans=>{
      if(!valid()) return;
      this.#opponentPlan=plans;
      if(this.state==='WAITING') {
        this.#join();
        this.onComputerChange?.();
      }
    },error=>{
      if(!valid()) return;
      this.computerError=error;
      this.onComputerChange?.();
    });
  }
  retryComputer() {
    if(this.computerError) this.#compute();
  }
  dispose() {
    this.#computer?.cancel();
    this.#opponentPlan=this.onComputerChange=this.computerError=null;
  }
  #lock(side,plans) {
    this.#locked[side]=Object.freeze(Array.from(plans.orders.values(),order=>
      Object.freeze({...order,to:Object.freeze({...order.to})})).sort((a,b)=>a.sequence-b.sequence));
    if(plans.wing) {
      this.#wings[side]=Object.freeze({...this.#wings[side],status:'reserved',order:plans.wing});
    }
  }
  #join() {
    if(this.#computer) {
      if(!this.#opponentPlan) {
        this.state='WAITING';
        return;
      }
      this.#lock(this.#computer.side,this.#opponentPlan);
      this.#opponentPlan=null;
    }
    Object.freeze(this.#locked);
    Object.freeze(this.#wings);
    this.#pending=Object.freeze({ships:this.confirmed,orders:this.#locked,wings:this.#wings});
    this.state='WEGO_READY';
  }
  confirm() {
    if(this.side) {
      if(this.#computer) {
        if(!this.ready) return;
        const boundary=this.#computer.reveal(this.draft);
        this.confirmed=freezeBattleData(OD.intelligence.live(boundary).map(({id,side,type,x,y})=>({id,side,type,x,y})));
        for(const h of this.confirmed) if(h.type==='carrier')
          this.#wings[h.side]=Object.freeze({...this.#wings[h.side],carrierId:h.id});
        this.draft=[];
        this.#round=1;
        this.#openPlanning(boundary);
        return;
      }
      super.confirm();
      if(this.commander) this.#round=1;
      return;
    }
    const side=this.commander;
    if(!side||this.computerError) return;
    this.#lock(side,this.plans);
    this.plans.clear();
    this.rejection=null;
    this.#sequence=0;
    if(!this.#computer&&side==='red') this.state='COMMAND_HANDOVER';
    else this.#join();
  }
  accept() {
    if(this.state==='COMMAND_HANDOVER') this.state='PLANNING_BLUE';
    else super.accept();
  }
  battleInput() {
    return this.state==='WEGO_READY'?this.#pending:null;
  }

  newGame(result=this.result) {
    if(this.state!=='GAME_ENDED'||result!==this.result) return null;
    return new OD.Game();
  }

  nextRound(result=this.result) {
    if(this.state!=='BATTLE_RESULT'||result!==this.result||result.outcome.next!=='COMMAND') return false;
    this.#pending=null;
    this.#receipt=null;
    this.#locked={};
    this.#wings={...this.#wings};
    this.#sequence=0;
    this.plans.clear();
    this.rejection=this.diagnostic=null;
    this.#round++;
    if(this.#computer) this.#openPlanning(OD.intelligence.advance(result));
    else this.state='PLANNING_RED';
    return true;
  }

  #snapshot(token) {
    // COMMAND serializes expenditure only. A dead, unused carrier still has
    // spent=false. Its absence from the live board rules out a sortie.
    const wings=OD.command.bySide(side=>{
      const w=token.wings[side];
      return w.status==='unavailable'?{...w,status:'available'}:w;
    });
    const snapshot=OD.command.snapshot({...token,wings},String(this.round));
    if(this.#boundary) {
      const {hulls,dominium,history}=this.#boundary;
      Object.assign(snapshot,{hulls,dominium,history});
    }
    return freezeBattleData(snapshot);
  }

  // Token identity binds both confirmations to this session and round.
  resolveBattle(token=this.#pending) {
    if(!token||token!==this.#pending) return null;
    if(this.#receipt) return this.result;
    if(this.#resolving||this.state!=='WEGO_READY'||token.ships!==this.confirmed) return null;
    this.#resolving=true;
    let snapshot;
    try {
      snapshot=this.#snapshot(token);
      const response=OD.battle.resolveWego(snapshot);
      if(!response.ok) throw Error(JSON.stringify(response.errors));
      const {result}=response;
      const sites=new Map(result.board.map(b=>[b.id,b.cell]));
      const lost=new Set(Object.values(result.lossesBySide).flat());
      const fleet=this.fleet.map(h=>{
        if(h.lost) return h;
        if(lost.has(h.id)===sites.has(h.id)) throw Error('Missing or duplicated hull');
        return lost.has(h.id)?{...h,lost:true}:{...h,...OD.command.point(sites.get(h.id))};
      });
      const alive=fleet.filter(h=>!h.lost);
      if(this.state!=='WEGO_READY'||this.#pending!==token||token.ships!==this.confirmed||
        result.wegoId!==snapshot.wegoId||alive.length!==sites.size||new Set(sites.values()).size!==alive.length)
        throw Error('Invalid battle receipt');
      const receipt=freezeBattleData({snapshot,result,alive});
      const {hulls,history,dominium}=result;
      const boundary=freezeBattleData({hulls,history,dominium,fleet});
      const resources=freezeBattleData(OD.command.bySide(side=>{
        const w=result.wings[side];
        return {side,carrierId:w.carrierId,status:w.spent?'spent':w.availableNext?'available':'unavailable',order:null};
      }));
      this.#receipt=receipt;
      this.#boundary=boundary;
      this.confirmed=receipt.alive;
      this.#wings=resources;
      this.diagnostic=null;
      this.state='WEGO_CALCULATED';
      return result;
    } catch(error) {
      this.diagnostic={snapshot,token,error};
      return null;
    } finally {this.#resolving=false;}
  }
};

function freezeBattleData(value) {
  if(value&&typeof value==='object'&&!Object.isFrozen(value)) {
    for(const child of Object.values(value)) freezeBattleData(child);
    Object.freeze(value);
  }
  return value;
}
