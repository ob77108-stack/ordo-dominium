'use strict';
OD.movement=(()=>{
  const size=OD.size,shipAt=OD.board.shipAt;
  const horizontal=[[1,0],[-1,0]];
  const straight=[...horizontal,[0,1],[0,-1]];
  const diagonal=[[1,1],[1,-1],[-1,1],[-1,-1]];
  const all=[...straight,...diagonal];
  const adjacent={steps:all,limit:1};
  const geometry={
    corvette:{steps:[...horizontal,...diagonal],limit:1},
    frigate:{steps:diagonal.flatMap(([x,y])=>[[x*2,y],[x,y*2]]),limit:1},
    cruiser:{steps:diagonal,limit:size-1},
    battlecruiser:{steps:straight,limit:size-1},
    battleship:{steps:all,limit:size-1},
    carrier:adjacent
  };

  // Geometry and obstruction are independent of target allegiance.
  function targets(ships,ship,support=false) {
    const {steps,limit}=geometry[ship.type];
    const result=[];
    for(const [dx,dy] of steps) {
      for(let distance=1;distance<=limit;distance++) {
        const cell={x:ship.x+dx*distance,y:ship.y+dy*distance};
        if(cell.x<0||cell.y<0||cell.x>=size||cell.y>=size) break;
        const occupant=shipAt(ships,cell);
        const diagonalStep=dx!==0 && dy!==0;
        const reachable=ship.type!=='corvette' || diagonalStep===!!occupant;
        if(reachable && support && occupant?.side===ship.side) {
          result.push({...cell,support:true,targetId:occupant.id});
        } else if(reachable && !support && occupant?.side!==ship.side) {
          result.push({...cell,attack:!!occupant});
        }
        if(occupant) break;
      }
    }
    return result;
  }

  function allows(targets,cell) {
    return targets.some(t=>t.x===cell.x && t.y===cell.y);
  }
  return {targets,allows};
})();
