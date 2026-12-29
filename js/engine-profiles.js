'use strict';
// Survey measurements are in original image pixels. Store positions as fractions
// of OD.fleet's visible rectangle. All distances use its width as the unit.
OD.engines=(()=>{
  function profile(side,type,length,core,halo,spread,amplitude,hz,rims) {
    const [left,top,right,bottom]=OD.bounds[side][type],w=right-left;
    const jets=rims.map(([x,y,diameter,power=1,angle=0])=>({
      x:(x-left)/w,y:(y-top)/(bottom-top),width:diameter/w,power,angle
    }));
    return {side,type,aspect:(bottom-top)/w,length,core,halo,spread,amplitude,hz,jets};
  }
  const profiles={
    red:{
      corvette:profile('red','corvette',.418,1,.54,.88,.054,2.4,[[1105,203,62],[1105,311,61]]),
      frigate:profile('red','frigate',.555,1,.67,.95,.059,2.1,[[1334,183,58],[1335,336,59]]),
      cruiser:profile('red','cruiser',.485,1,.72,1,.033,1.53,[[1478,200,64],[1478,332,63]]),
      battlecruiser:profile('red','battlecruiser',.563,1,.78,1.02,.04,1.41,[[1513,220,57],[1513,325,57]]),
      battleship:profile('red','battleship',.53,1.1,.78,1.08,.021,1.08,[[1532,187,45,.86],[1532,263,51],[1532,336,45,.86]]),
      carrier:profile('red','carrier',.428,1.08,.9,1.16,.018,.82,[[1532,180,51,.93],[1532,258,54],[1532,337,51,.93]]),
      airwing:profile('red','airwing',.208,1,.48,.8,.053,2.82,[
        [727,147,29],[727,258,29],[481,463,27,.73],[482,574,27,.73],[971,466,28],[972,578,28]])
    },
    blue:{
      corvette:profile('blue','corvette',.413,1,.55,.92,.05,2.32,[[1240,185,59],[1240,313,60]]),
      frigate:profile('blue','frigate',.548,1,.66,.97,.057,2.08,[[1410,188,57],[1410,321,58]]),
      cruiser:profile('blue','cruiser',.492,1,.72,1,.031,1.5,[[1513,193,58],[1514,321,60]]),
      battlecruiser:profile('blue','battlecruiser',.565,1.06,.73,1,.037,1.36,[[1517,151,47,.82],[1532,251,54],[1519,353,48,.82]]),
      battleship:profile('blue','battleship',.519,1.1,.82,1.09,.022,1,[[1514,154,53,.92],[1515,253,55],[1515,353,53,.92]]),
      carrier:profile('blue','carrier',.409,1.08,.85,1.14,.017,.78,[[1522,146,47,.88],[1521,230,49],[1522,322,49],[1522,399,42,.86]]),
      airwing:profile('blue','airwing',.221,1.08,.59,.9,.049,2.75,[[995,293,33],[611,739,32,.87],[1392,739,33]])
    }
  };
  const styles={
    SUBTLE:{length:.74,width:.86,light:.81,halo:.45},
    BALANCED:{length:1,width:1,light:1,halo:1},
    CINEMATIC:{length:1.26,width:1.16,light:1.12,halo:1.52}
  };
  function power(pose) {
    if(pose.lost||pose.alpha===0||!(pose.thrust>0)) return 0;
    return Math.min(1,pose.thrust/(OD.engineIntensity*(pose.type==='airwing'?.6:1)));
  }
  // Caller owns the translation, heading and opacity, exactly as in OD.render.
  function local(ctx,p,width) {
    ctx.scale(p.side==='red'?-width:width,width);
    ctx.translate(-.5,-p.aspect/2);
  }
  return {profiles,styles,power,local};
})();
