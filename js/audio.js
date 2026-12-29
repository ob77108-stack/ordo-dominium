'use strict';
// Presentation only. No game state, order queue or combat calculation enters here.
OD.audio=(()=>{
  const key='ordo-dominium.audio.v1';
  let saved={};
  try {saved=JSON.parse(localStorage.getItem(key))||{};} catch {}
  const builtIn='assets/music/arrival-loop.wav';
  const state={enabled:saved.enabled??true,musicEnabled:saved.musicEnabled??true,musicVolume:saved.musicVolume??10.5,
    effectsVolume:saved.effectsVolume??31.5,playing:false,source:'Arrival'};
  const music=new Audio();
  // Only expose playback progress on the built-in track, never a user's file.
  let offlineStart=false;
  music.addEventListener('loadstart',()=>{
    offlineStart=location.protocol!=='file:' && !navigator.onLine && !!navigator.serviceWorker?.controller;
  });
  music.addEventListener('timeupdate',()=>{
    if(offlineStart && !url && !music.paused && music.currentTime>0 && !navigator.onLine &&
        music.currentSrc===new URL(builtIn,document.baseURI).href){
      offlineStart=false;
      document.dispatchEvent(new Event('arrival-progress'));
    }
  });
  music.loop=true;
  music.preload='none';
  // The portable WAV is decoded only on demand, within the play gesture.
  let arrival,pending=false,attempt=0;
  function defaultSource() { return arrival??=OD.resource(builtIn); }
  let url=null,context=null,last=new Map(),voices=0,fade=0;
  const limit={ui:65,select:90,order:140,confirm:250,wego:900,move:450,
    engine:550,fire:110,hit:160,blast:300,wing:350,dominium:1200,win:1800,lose:1800};
  function persist() {
    try {localStorage.setItem(key,JSON.stringify({enabled:state.enabled,
      musicEnabled:state.musicEnabled,musicVolume:state.musicVolume,effectsVolume:state.effectsVolume}));} catch {}
  }
  function ramp(to,ms=650,done=()=>{}) {
    const token=++fade,from=music.volume,start=performance.now();
    function step(now) {
      if(token!==fade) return;
      const t=Math.max(0,Math.min(1,(now-start)/ms));
      music.volume=Math.max(0,Math.min(1,from+(to-from)*t));
      if(t<1) requestAnimationFrame(step);
      else done();
    }
    requestAnimationFrame(step);
  }
  function level() {
    // Slider changes during fade-out must not cancel the pending pause.
    if(state.enabled&&state.playing) ramp(state.musicVolume/100,220);
  }
  function unlock() {
    if(!state.enabled) return;
    try {
      context??=new (window.AudioContext||window.webkitAudioContext)();
      if(context.state==='suspended') context.resume().catch(()=>{});
    } catch {context=null;}
  }
  function setEnabled(value) {
    state.enabled=!!value;persist();
    if(!state.enabled) pause();
    else level();
    if(state.enabled) unlock();
  }
  function setVolume(kind,value) {
    const k=kind==='music'?'musicVolume':'effectsVolume';
    state[k]=Math.max(0,Math.min(100,Number(value)||0));persist();
    if(k==='musicVolume') level();
  }
  function load(file) {
    if(!file||!(/\.(mp3|wav|ogg)$/i.test(file.name)) ||
      file.size>120*1024*1024) throw Error('Выберите MP3, WAV или OGG размером до 120 МБ');
    music.pause();++fade;++attempt;pending=false;
    if(url) URL.revokeObjectURL(url);
    url=URL.createObjectURL(file);
    music.src=url;music.load();
    state.source=file.name;state.playing=false;
  }
  function useDefault() {
    music.pause();++fade;++attempt;pending=false;
    if(url) URL.revokeObjectURL(url);
    url=null;music.src=defaultSource();music.load();
    state.source='Arrival';state.playing=false;
  }
  async function play() {
    if(state.playing||pending) return;
    state.musicEnabled=true;
    setEnabled(true);
    const id=++attempt;
    pending=true;
    try {
      if(!music.src) music.src=defaultSource();
      music.volume=0;
      await music.play();
      if(id!==attempt) return;
      state.playing=true;
      ramp(state.musicVolume/100,1100);
    } catch {
      if(id===attempt) throw Error('Браузер не смог воспроизвести этот файл');
    } finally {if(id===attempt) pending=false;}
  }
  function pause() {
    ++attempt;
    if(pending) {pending=false;music.pause();}
    if(!state.playing) return;
    state.playing=false;
    ramp(0,750,()=>music.pause());
  }
  function stop() {
    state.musicEnabled=false;persist();pause();
  }
  function cue(kind,at=performance.now()) {
    if(!state.enabled||!state.effectsVolume||!Object.hasOwn(limit,kind)) return false;
    if(at-(last.get(kind)??-Infinity)<limit[kind]||voices>=7) return false;
    unlock();
    if(!context||context.state!=='running') return false;
    last.set(kind,at);voices++;
    const now=context.currentTime,gain=context.createGain(),filter=context.createBiquadFilter();
    const spec={ui:[360,470,.07],select:[290,510,.09],order:[390,710,.18],
      confirm:[230,390,.26],wego:[95,55,.7],move:[88,120,.25],engine:[52,68,.34],
      fire:[780,180,.21],hit:[160,65,.27],blast:[90,27,.56],wing:[630,1100,.29],
      dominium:[220,350,.65],win:[330,495,.72],lose:[245,145,.65]}[kind];
    const [from,to,duration]=spec,osc=context.createOscillator();
    osc.type=['fire','wing','ui','select'].includes(kind)?'triangle':'sine';
    osc.frequency.setValueAtTime(from,now);
    osc.frequency.exponentialRampToValueAtTime(to,now+duration);
    filter.type='lowpass';filter.frequency.value=kind==='blast'?340:kind==='engine'?180:1700;
    gain.gain.setValueAtTime(.0001,now);
    gain.gain.exponentialRampToValueAtTime(Math.max(.001,state.effectsVolume/100*.11),now+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
    osc.connect(filter).connect(gain).connect(context.destination);
    osc.onended=()=>{voices--;osc.disconnect();filter.disconnect();gain.disconnect();};
    osc.start(now);osc.stop(now+duration+.01);
    return true;
  }
  function battleStep(player,before) {
    if(player.elapsed>before) {
      // Include launch/engine cues at t=0 on the first advancing frame only.
      const started=t=>(t>before||before===0&&t===0)&&t<=player.elapsed;
      for(const effect of player.timeline.effects) if(started(effect.start))
        cue(({fire:'fire',blast:'blast',launch:'wing',support:'dominium',commit:'hit'})[effect.kind]||'hit');
      for(const track of player.timeline.tracks) for(const clip of track.clips)
        if(started(clip.start)&&['move','flight'].includes(clip.kind))
          cue(clip.kind==='flight'?'wing':'engine');
    }
  }
  function bind() {
    const toggle=document.getElementById('audioToggle'),panel=document.getElementById('audioPanel');
    const check=document.getElementById('soundEnabled'),mv=document.getElementById('musicVolume');
    const ev=document.getElementById('effectsVolume'),file=document.getElementById('musicFile');
    const status=document.getElementById('musicStatus');
    check.checked=state.enabled;
    function bindVolume(kind,input) {
      const label=document.getElementById(kind+'Value');
      function display() {
        const value=String(state[kind+'Volume']).replace('.',',')+'%';
        label.textContent=value;
        input.setAttribute('aria-valuetext',value);
      }
      input.value=state[kind+'Volume'];
      input.oninput=()=>{setVolume(kind,input.value);display();};
      display();
    }
    bindVolume('music',mv);
    bindVolume('effects',ev);
    toggle.onclick=()=>{panel.hidden=!panel.hidden;toggle.setAttribute('aria-expanded',String(!panel.hidden));};
    function autoStart(event) {
      if(event&&(!event.isTrusted||event.repeat||event.ctrlKey||event.metaKey||
        event.target.closest?.('#musicPlay,#musicStop,#musicFile,#musicDefault,#soundEnabled'))) return;
      if(!state.enabled||!state.musicEnabled||state.playing||pending||url) return;
      play().then(()=>{
        if(state.playing) status.textContent=state.source+' · воспроизведение';
      }).catch(()=>{status.textContent='Нажмите «Включить музыку» для запуска';});
    }
    // A denied gesture may be followed by a permitted one (notably on touch).
    for(const name of ['pointerdown','pointerup','click','keydown'])
      document.addEventListener(name,autoStart,true);
    check.onchange=()=>{
      setEnabled(check.checked);
      if(check.checked) autoStart();
      else status.textContent='Звук выключен';
    };
    file.onchange=()=>{
      try {load(file.files[0]);status.textContent=state.source;} catch(error) {status.textContent=error.message;}
    };
    document.getElementById('musicDefault').onclick=()=>{
      useDefault();file.value='';status.textContent='Arrival · штатная тема';
    };
    document.getElementById('musicPlay').onclick=async()=>{
      try {await play();if(!state.playing) return;check.checked=true;status.textContent=state.source+' · воспроизведение';}
      catch(error) {status.textContent=error.message;}
    };
    document.getElementById('musicStop').onclick=()=>{stop();status.textContent=state.source+' · остановлена';};
    music.onerror=()=>{state.playing=false;status.textContent='Не удалось прочитать музыкальный файл';};
    document.addEventListener('pointerdown',unlock,{passive:true});
    document.addEventListener('click',e=>{
      if(e.target.closest('#audioPanel,#audioToggle')) return;
      if(e.target.closest('button')) cue('ui');
    });
    music.volume=0;
  }
  return Object.freeze({state,bind,cue,battleStep,load,useDefault,play,stop,setEnabled,setVolume});
})();
