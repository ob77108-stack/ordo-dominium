'use strict';
// Preview-only state. Store cell snapshots, never references to moving ships.
OD.Plans = class {
  orders=new Map();
  wing=null;
  clear() { this.orders.clear(); this.wing=null; }
  has(cell) { return this.orders.has(OD.board.label(cell)); }
  target(ship,cell,metadata={}) {
    const {x,y,side,type}=ship;
    const key=OD.board.label(ship);
    if(!cell) return;
    if(cell.x===x && cell.y===y) {
      this.orders.delete(key);
      return;
    }
    this.orders.set(key,{...metadata,x,y,side,type,to:{...cell}});
  }
  drawNumbers(ctx,u) {
    const lines=[...this.orders.values()];
    if(this.wing) lines.push(this.wing);
    const used=[];
    ctx.save();
    ctx.font='bold 11px Arial, sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.lineWidth=1;
    for(const {x,y,to,kind,sequence,type} of lines) {
      if(!sequence) continue;
      const color=OD.orderColors[kind];
      const label=String(sequence);
      const radius=Math.max(8,ctx.measureText(label).width/2+3);
      // Try several points along intersecting or overlapping routes.
      const shortLeg=to.y===y && Math.abs(to.x-x)<=1;
      const offset=shortLeg && (this.wing?.sequence===sequence ||
        OD.classes[type].scale>=1.3) ? radius+Math.min(10,u*.16) : 0;
      let cx,cy;
      for(const t of [.43,.66,.28,.8,.54]) {
        cx=(x+.5+(to.x-x)*t)*u;
        cy=(y+.5+(to.y-y)*t)*u-offset;
        if(!used.some(p=>Math.hypot(cx-p.x,cy-p.y)<radius+p.r+2)) break;
      }
      if(offset) {
        ctx.beginPath();
        ctx.moveTo(cx,cy+radius);
        ctx.lineTo(cx,cy+offset);
        ctx.strokeStyle=color;
        ctx.stroke();
      }
      used.push({x:cx,y:cy,r:radius});
      ctx.beginPath();
      ctx.arc(cx,cy,radius,0,Math.PI*2);
      ctx.fillStyle='#0b1828';
      ctx.fill();
      ctx.strokeStyle=color;
      ctx.stroke();
      ctx.fillStyle=color;
      ctx.fillText(label,cx,cy+.5);
    }
    ctx.restore();
  }
  drawWing(ctx,textures,u) {
    if(!this.wing) return;
    const {x,y,to,side}=this.wing;
    const dx=to.x-x,dy=to.y-y;
    ctx.save();
    ctx.translate((to.x+.5)*u,(to.y+.5)*u);
    ctx.globalAlpha=OD.previewOpacity;
    if(dx || dy) ctx.rotate(Math.atan2(dy,dx)+(side==='blue'?Math.PI:0));
    OD.fleet.draw(ctx,textures,{side,type:'airwing'},0,0,.76*u);
    ctx.restore();
  }
  draw(ctx,textures,u) {
    ctx.save();
    ctx.strokeStyle='#efd08d';
    ctx.lineWidth=1.3;
    ctx.setLineDash([6,5]);
    for(const {x,y,to,kind,type} of this.orders.values()) {
      ctx.strokeStyle=OD.orderColors[kind]||'#efd08d';
      ctx.beginPath();
      ctx.moveTo((x+.5)*u,(y+.5)*u);
      ctx.lineTo((to.x+.5)*u,(to.y+.5)*u);
      ctx.stroke();
    }
    if(this.wing) {
      const {x,y,to}=this.wing;
      ctx.strokeStyle=OD.orderColors.AIR_WING;
      ctx.setLineDash([2,4,8,4]);
      ctx.beginPath();
      ctx.moveTo((x+.5)*u,(y+.5)*u);
      ctx.lineTo((to.x+.5)*u,(to.y+.5)*u);
      ctx.stroke();
    }
    ctx.globalAlpha=OD.previewOpacity;
    for(const order of this.orders.values()) {
      if(order.kind==='SUPPORT') continue;
      const {x,y,to,side,type}=order;
      ctx.save();
      ctx.translate((to.x+.5)*u,(to.y+.5)*u);
      const angle=Math.atan2(to.y-y,to.x-x);
      ctx.rotate(angle+(side==='blue'?Math.PI:0));
      OD.fleet.draw(ctx,textures,order,0,0,OD.fleet.width(type,u));
      ctx.restore();
    }
    ctx.restore();
  }
};
