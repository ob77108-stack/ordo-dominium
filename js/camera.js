'use strict';
OD.Camera = class {
  zoom=1;
  x=5;
  y=5;
  resize(w,h,paddingX,paddingY) {
    this.w=w; this.h=h;
    this.base=Math.min(w-2*paddingX,h-2*paddingY)/OD.size;
    this.limit();
  }
  get unit() { return this.base*this.zoom; }
  isOverview(wasOverview) {
    // Hysteresis in CSS pixels, relative to the fitted board.
    const tolerance=wasOverview?4:1;
    const edgeX=Math.max(this.x,OD.size-this.x)*this.unit;
    const edgeY=Math.max(this.y,OD.size-this.y)*this.unit;
    return edgeX<=this.w/2 && edgeY<=this.h/2 &&
      Math.abs(this.unit-this.base)*OD.size<=tolerance;
  }
  world({x,y}) {
    return {x:this.x+(x-this.w/2)/this.unit,y:this.y+(y-this.h/2)/this.unit};
  }
  limit() {
    // At overview the board is centred. At high zoom allow edge cells at centre.
    const margin=OD.size/(2*this.zoom);
    for (const axis of ['x','y'])
      this[axis]=Math.min(OD.size-margin,Math.max(margin,this[axis]));
  }
  transform(from,to,zoom) {
    const anchor=this.world(from);
    this.zoom=Math.min(OD.maxZoom,Math.max(1,zoom));
    const after=this.world(to);
    this.x+=anchor.x-after.x;
    this.y+=anchor.y-after.y;
    this.limit();
  }
  home() { this.zoom=1; this.limit(); }
};
