(function(){
  if(!window.io) return;
  const token = window.TridentAuth?.getToken?.() || sessionStorage.getItem('trident_auth_token') || '';
  if(!token) return;
  const socket=window.TridentSocket=io({
    transports:['websocket','polling'],
    auth:{token}
  });
  socket.on('connect',()=>{
    const role=document.body?.dataset?.authRole;
    if(role) socket.emit('join-role',role);
  });
  // Staff receive an in-app alert anywhere in the app when their order becomes Ready.
  if (document.body?.dataset?.authRole === 'staff') {
    let toastRoot;
    function ensureToastRoot(){
      if(toastRoot?.isConnected) return toastRoot;
      toastRoot=document.createElement('div');
      toastRoot.id='trident-notification-root';
      toastRoot.setAttribute('aria-live','polite');
      toastRoot.style.cssText='position:fixed;right:20px;top:20px;z-index:100000;display:grid;gap:10px;width:min(390px,calc(100vw - 32px));';
      document.body.appendChild(toastRoot); return toastRoot;
    }
    function showReadyNotice(payload){
      const root=ensureToastRoot();
      const card=document.createElement('div');
      card.style.cssText='background:#fffdf9;border:1px solid #d9c4b2;border-left:5px solid #2f7d58;border-radius:14px;padding:16px 18px;box-shadow:0 16px 38px rgba(35,23,18,.2);font:14px Poppins,system-ui,sans-serif;color:#30221d;';
      const title=document.createElement('strong'); title.textContent=`Order #${payload.order_id} is ready`;
      title.style.cssText='display:block;font-size:15px;margin-bottom:5px;';
      const detail=document.createElement('div'); detail.textContent=`Table ${payload.table_number}${payload.chef_name ? ' · Prepared by '+payload.chef_name : ''}`;
      detail.style.cssText='color:#71645a;margin-bottom:12px;';
      const actions=document.createElement('div'); actions.style.cssText='display:flex;gap:8px;flex-wrap:wrap;';
      const open=document.createElement('button'); open.type='button'; open.textContent='View orders'; open.style.cssText='border:0;border-radius:8px;padding:8px 12px;background:#3d2920;color:#fff;font-weight:600;cursor:pointer;';
      open.onclick=()=>{location.href='stafflive_orders.html';};
      actions.appendChild(open);
      if('Notification' in window && Notification.permission==='default'){
        const enable=document.createElement('button'); enable.type='button'; enable.textContent='Enable desktop alerts'; enable.style.cssText='border:1px solid #ded5cc;border-radius:8px;padding:8px 10px;background:#fff;color:#51453d;cursor:pointer;';
        enable.onclick=async()=>{try{await Notification.requestPermission();enable.textContent=Notification.permission==='granted'?'Desktop alerts enabled':'Permission not granted';}catch(_){enable.textContent='Use browser site settings';}};
        actions.appendChild(enable);
      }
      const close=document.createElement('button'); close.type='button'; close.textContent='Dismiss'; close.style.cssText='margin-left:auto;border:0;background:transparent;color:#71645a;cursor:pointer;'; close.onclick=()=>card.remove(); actions.appendChild(close);
      card.append(title,detail,actions);root.appendChild(card);
      if('Notification' in window && Notification.permission==='granted'){
        try{new Notification('TridentCafe · Order Ready',{body:`Order #${payload.order_id}, Table ${payload.table_number}${payload.chef_name?' · '+payload.chef_name:''}`});}catch(_){}
      }
      try{const audio=new AudioContext();const oscillator=audio.createOscillator();const gain=audio.createGain();oscillator.connect(gain);gain.connect(audio.destination);oscillator.frequency.value=880;gain.gain.value=.035;oscillator.start();oscillator.stop(audio.currentTime+.16);oscillator.onended=()=>audio.close();}catch(_){}
      setTimeout(()=>{if(card.isConnected)card.remove();},20000);
    }
    socket.on('order:ready',showReadyNotice);
  }
  socket.on('connect_error', error => {
    if (error?.message === 'Authentication required' || error?.message === 'Authentication failed') {
      console.warn('Realtime authentication failed.');
    }
  });
})();
