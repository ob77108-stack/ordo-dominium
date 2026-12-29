'use strict';
OD.board = {
  cell(x,y) {
    if (Math.min(x,y)<0 || Math.max(x,y)>=OD.size) return null;
    return {x:Math.floor(x),y:Math.floor(y)};
  },
  label({x,y}) { return String.fromCharCode(65+x)+(y+1); },
  shipAt(ships, cell) {
    return ships.find(s=>!s.lost && s.x===cell.x && s.y===cell.y);
  }
};
