'use strict';
(()=>{
  if(!/^https?:$/.test(location.protocol)) return;
  const panel=document.createElement('details');
  panel.id='libertas';
  panel.innerHTML='<summary>Автономная игра</summary><p></p><p role="status"></p><p></p><button hidden type="button">Повторить</button>';
  document.querySelector('#modes section').append(panel);
  const [summary,installation,status,note,retry]=panel.children;
  retry.onclick=event=>{event.stopPropagation();start(true);};
  function render(title,message,failed=false){
    summary.textContent='Автономная игра · '+title;
    status.textContent=message;
    retry.hidden=!failed;
    panel.toggleAttribute('data-error',failed);
  }
  function displayMode(){
    const standalone=navigator.standalone||matchMedia('(display-mode: standalone)').matches;
    installation.textContent=standalone?'Запущено с экрана «Домой»':
      'Браузер. На iPad откройте «Поделиться» → «На экран Домой». Затем запустите приложение с иконки при наличии сети.';
  }
  displayMode();
  window.addEventListener('appinstalled',()=>{installation.textContent='Установлено. Откройте приложение с иконки при наличии сети.';});
  if(!isSecureContext||!navigator.serviceWorker){
    render('недоступна','Для автономной установки откройте игру по HTTPS в поддерживаемом браузере.');
    return;
  }
  const sw=navigator.serviceWorker;
  let registration,revision=0,proof=false,failedUpdate=false;
  const seen=new WeakSet();
  function failure(){
    proof=false;
    render('копия неполна','Проверьте соединение и свободное место. Для загрузки нужно около 50 МиБ.',true);
  }
  function ask(worker,type){
    return new Promise((resolve,reject)=>{
      const channel=new MessageChannel();
      const timer=setTimeout(()=>{channel.port1.close();reject(Error('timeout'));},90000);
      channel.port1.onmessage=({data})=>{
        clearTimeout(timer);
        channel.port1.close();
        resolve(data.ok);
      };
      worker.postMessage({type},[channel.port2]);
    });
  }
  async function check(repair=false){
    const worker=sw.controller||registration?.active;
    if(!worker||worker.state!=='activated') return;
    const token=++revision;
    render('проверка','Проверяем содержимое локального хранилища…');
    try{
      const valid=await ask(worker,repair?'repair':'check');
      if(token!==revision) return;
      if(!valid){
        if(!repair && navigator.onLine) return check(true);
        return failure();
      }
      if(!sw.controller) render('сохранено','Игра и Arrival сохранены. Закройте игру и откройте снова для проверки без сети.');
      else if(proof) render('готово','Все файлы проверены. Arrival воспроизведена без сети.');
      else render('сохранено','Игра и Arrival сохранены. Отключите сеть, заново откройте игру и включите Arrival для проверки.');
      if(failedUpdate) retry.hidden=false;
    } catch {if(token===revision) failure();}
  }
  function watch(worker){
    if(!worker||seen.has(worker)) return;
    seen.add(worker);
    const changed=()=>{
      if(worker.state==='redundant' && worker!==sw.controller){
        if(!registration.active) failure();
        else if(worker!==registration.active){
          failedUpdate=true;
          note.textContent='Не удалось обновить игру. Сохранена предыдущая версия.';
          check();
        }
      }
      if(worker.state==='installed' && registration.active)
        note.textContent='Обновление сохранено. Завершите партию и закройте все окна игры.';
      if(worker.state==='activated') check();
    };
    worker.addEventListener('statechange',changed);
    changed();
  }
  async function start(retryRequested=false){
    failedUpdate=false;
    note.textContent='';
    render('загрузка','Сохраняем игру и оба флота…');
    try{
      registration=await sw.register('./sw.js',{scope:'./',updateViaCache:'none'});
      registration.onupdatefound=()=>watch(registration.installing);
      if(retryRequested && registration.active && navigator.onLine)
        await registration.update().catch(()=>{failedUpdate=true;note.textContent='Не удалось проверить обновление.';});
      watch(registration.installing);
      watch(registration.waiting);
      if(registration.active?.state==='activating') watch(registration.active);
      if(registration.active) await check(retryRequested);
      else if(!registration.installing&&!registration.waiting) failure();
    }catch{if(sw.controller) check();else failure();}
  }
  sw.addEventListener('message',({data,source})=>{
    if(data?.type==='shell' && !sw.controller)
      render('игра сохранена','Загружаем и проверяем Arrival…');
    if(data?.type==='failed' && !sw.controller) failure();
    if(data?.type==='active' && registration?.active===source) check();
  });
  document.addEventListener('arrival-progress',()=>{
    if(!proof && sw.controller && !navigator.onLine){
      proof=true;
      check();
    }
  });
  panel.addEventListener('toggle',()=>{
    if(!panel.open) return;
    if(navigator.standalone || matchMedia('(display-mode: standalone)').matches)
      navigator.storage?.persist?.().catch(()=>{});
    check();
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) check();});
  window.addEventListener('online',()=>{if(!retry.hidden) start(true);});
  window.addEventListener('offline',()=>check());
  start();
})();
