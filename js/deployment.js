'use strict';
OD.Deployment = class {
  state='DEPLOYMENT_RED';
  draft=[];
  confirmed=[];
  roster={corvette:8,frigate:2,cruiser:2,battlecruiser:2,battleship:1,carrier:1};

  get side() {
    if(this.state==='DEPLOYMENT_RED') return 'red';
    if(this.state==='DEPLOYMENT_BLUE') return 'blue';
    return null;
  }
  get phase() {
    if(this.side) return 'Развёртывание';
    return this.state==='PLANNING_RED'?'Планирование':'Передача управления';
  }
  get ships() {
    return this.state==='PLANNING_RED'?this.confirmed:this.draft;
  }
  remaining(type) {
    return this.roster[type]-this.draft.filter(s=>s.type===type).length;
  }
  inZone({x,y}) {
    return Number.isInteger(x) && Number.isInteger(y) && y>=0 && y<OD.size &&
      (this.side==='red' ? x===0 || x===1 : this.side==='blue' && (x===8 || x===9));
  }
  place(type,cell,source=null) {
    if(!this.side || !cell || !this.inZone(cell) || OD.board.shipAt(this.draft,cell)) return false;
    if(source) {
      if(!this.draft.includes(source) || source.type!==type) return false;
      source.x=cell.x;
      source.y=cell.y;
    } else {
      if(!(this.remaining(type)>0)) return false;
      this.draft.push({side:this.side,type,x:cell.x,y:cell.y});
    }
    return true;
  }
  remove(ship) {
    const index=this.draft.indexOf(ship);
    if(!this.side || index<0) return false;
    this.draft.splice(index,1);
    return true;
  }
  get ready() {
    return !!this.side && this.draft.length===16 &&
      Object.keys(this.roster).every(type=>this.remaining(type)===0) &&
      this.draft.every(s=>s.side===this.side && this.inZone(s)) &&
      new Set(this.draft.map(OD.board.label)).size===16;
  }
  confirm() {
    if(!this.ready) return;
    this.confirmed=Object.freeze([...this.confirmed,...this.draft.map((s,index)=>{
      const id=s.side+':'+(s.type==='carrier'?'carrier':index+1);
      return Object.freeze({...s,id});
    })]);
    this.draft=[];
    this.state=this.side==='red'?'HANDOVER':'PLANNING_RED';
  }
  accept() {
    if(this.state==='HANDOVER') this.state='DEPLOYMENT_BLUE';
  }
};
