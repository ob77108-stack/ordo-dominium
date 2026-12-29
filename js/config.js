'use strict';
// Classic deferred scripts also work when index.html is opened via file://.
const OD = {
  size: 10, maxZoom: 12, previewOpacity: 0.4, sides: ['red','blue'],
  names: {red:'Флот Красных', blue:'Флот Синих'},
  orderColors:{MOVE:'#D4B87B',ATTACK:'#E5A8BA',SUPPORT:'#83C99A',AIR_WING:'#ffe8b9'},
  background: {
    palette:['#0B1828','#102338','#142B42'],
    density:1/1100, // stars per CSS pixel squared
    brightness:0.31
  },
  engineIntensity:0.82,
  settleMs:600,
  // Shared visual class multipliers. Never used for gameplay resolution.
  demoDuration: {
    corvette:1, frigate:1.3, cruiser:1.6, battlecruiser:2, battleship:2.5, carrier:3
  },
  // Battle presentation only. Times in milliseconds, distances in cells.
  battleVisual:{
    travelScale:1, turnMs:800, settleTurnMs:520, layerGapMs:240,
    volleyMs:3700, contactMs:2950, pulseMs:445, salvos:4, supportMs:1600,
    blastMs:1050, debris:19, approachRadius:.43, firingDistance:1.46, impactMs:520,
    launchMs:480, flightMs:1160, wingMsPerCell:230, wingEntryMs:620,
    wingHoldMs:700, wingFadeMs:850, wingWidth:.58,
    maxFrameMs:125
  },
  // Visual timing (ms), lateral arc (cells) and settling sway (degrees).
  classes: {
    corvette:      {name:'Корвет', scale:0.5, travel:3800, arc:.14, sway:1.6},
    frigate:       {name:'Фрегат', scale:0.7, travel:4300, arc:.12, sway:1.4},
    cruiser:       {name:'Крейсер', scale:1, travel:4900, arc:.10, sway:1.2},
    battlecruiser: {name:'Линейный крейсер', scale:1.3, travel:5500, arc:.09, sway:1},
    battleship:    {name:'Линкор', scale:1.7, travel:6200, arc:.07, sway:.8},
    carrier:       {name:'Авианосец', scale:1.9, travel:6800, arc:.06, sway:.6}
  },
  // Visible bounds in original pixels (left, top, right, bottom).
  bounds: {
    red: {
      airwing:[57,18,974,704], carrier:[6,21,1536,494], battleship:[8,9,1536,503],
      battlecruiser:[18,26,1516,482], cruiser:[50,12,1482,495],
      frigate:[179,27,1339,487], corvette:[305,13,1108,496]
    },
    blue: {
      airwing:[44,15,1476,1001], carrier:[13,9,1525,502], battleship:[20,12,1518,500],
      battlecruiser:[20,29,1536,481], cruiser:[23,13,1518,496],
      frigate:[126,9,1414,493], corvette:[293,18,1244,480]
    }
  }
};
