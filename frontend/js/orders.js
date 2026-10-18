(function(){
  const money = n => `₹${Number(n).toFixed(2)}`;
  const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  async function api(url, options={}){
    const r=await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});
    const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.error||`Request failed (${r.status})`); return d;
  }
  async function initTables(){
    const grid=document.querySelector('.tables-grid'); if(!grid) return;
    const tables=await api('/api/tables');
    grid.innerHTML=tables.map(t=>`<div class="${t.status}"><a ${t.status==='available'?'href="stafforder.html?table='+t.id+'"':''} class="table-card" data-table-id="${t.id}"><span class="table-icon">🪑</span><span class="table-name">Table ${t.table_number}</span><span class="table-cap">Capacity: ${t.capacity} People</span><span class="status-badge">${t.status}</span></a></div>`).join('');
    grid.querySelectorAll('[data-table-id]').forEach(a=>a.addEventListener('click',e=>{if(!a.getAttribute('href')){e.preventDefault();alert('This table is not currently available.');}}));
    if(window.TridentSocket && !initTables._socketBound){initTables._socketBound=true;TridentSocket.on('table:updated',()=>initTables());TridentSocket.on('order:created',()=>initTables());TridentSocket.on('order:paid',()=>initTables());TridentSocket.on('order:updated',()=>initTables());}
  }
  async function initOrder(){
    const grid=document.querySelector('#menuGrid'); if(!grid) return;
    const tableId=new URLSearchParams(location.search).get('table');
    if(!tableId){ alert('No table selected.'); location.href='stafftables.html'; return; }
    const [tables,menu]=await Promise.all([api('/api/tables'),api('/api/menu')]);
    const table=tables.find(t=>String(t.id)===String(tableId));
    if(!table){ alert('Table not found.'); location.href='stafftables.html'; return; }
    document.querySelectorAll('[data-table-number]').forEach(e=>e.textContent=table.table_number);
    const cart=new Map(); let category='All';
    const categories=['All',...new Set(menu.map(m=>m.category).filter(Boolean))];
    const tabs=document.querySelector('#categoryTabs');
    tabs.innerHTML=categories.map(c=>`<button class="cat-btn ${c==='All'?'active':''}" data-category="${esc(c)}">${esc(c)}</button>`).join('');
    function renderMenu(){
      grid.innerHTML=menu.filter(m=>m.status !== 'inactive' && (category==='All'||m.category===category)).map(m=>`<button type="button" class="menu-item" data-id="${m.id}"><img src="${esc(m.image||'01.jpg')}" alt="${esc(m.name)}"><h4>${esc(m.name)}</h4><div class="price">${money(m.price)}</div>${m.status!=='active'?`<div style="font-size:11px;color:#ef6c00;margin-top:4px">Out of Stock</div>`:''}${cart.has(m.id)?`<div class="qty-badge">${cart.get(m.id).quantity}</div>`:''}</button>`).join('');
      grid.querySelectorAll('.menu-item').forEach(b=>b.onclick=()=>{const id=Number(b.dataset.id),m=menu.find(x=>x.id===id);if(m.status!=='active'){alert(`${m.name} is currently unavailable.`);return;}const old=cart.get(id)||{...m,quantity:0};cart.set(id,{...old,quantity:old.quantity+1});renderMenu();renderCart();});
    }
    function renderCart(){
      const body=document.querySelector('#cartBody'); const entries=[...cart.values()];
      body.innerHTML=entries.length?entries.map(i=>`<div class="order-item"><span>${esc(i.name)} ${i.status!=='active'?'<small style="color:#c62828">(now unavailable)</small>':''} <b style="color:var(--accent)">x${i.quantity}</b><button data-minus="${i.id}" style="margin-left:8px;border:0;background:#eee;border-radius:4px;padding:2px 7px;cursor:pointer">−</button></span><span>${money(i.price*i.quantity)}</span></div>`).join(''):'<p style="color:#888;text-align:center;padding:30px 0">No items added yet.</p>';
      const subtotal=entries.reduce((s,i)=>s+Number(i.price)*i.quantity,0),tax=subtotal*.05,total=subtotal+tax;
      document.querySelector('#subtotal').textContent=money(subtotal); document.querySelector('#tax').textContent=money(tax); document.querySelector('#total').textContent=money(total); document.querySelector('#itemCount').textContent=entries.reduce((s,i)=>s+i.quantity,0);
      body.querySelectorAll('[data-minus]').forEach(b=>b.onclick=()=>{const id=Number(b.dataset.minus),i=cart.get(id);if(i.quantity<=1)cart.delete(id);else i.quantity--;renderMenu();renderCart();});
    }
    tabs.onclick=e=>{const b=e.target.closest('[data-category]');if(!b)return;category=b.dataset.category;tabs.querySelectorAll('.cat-btn').forEach(x=>x.classList.toggle('active',x===b));renderMenu();};
    document.querySelector('#sendOrder').onclick=async()=>{const entries=[...cart.values()];if(!entries.length)return alert('Add at least one item.');const btn=document.querySelector('#sendOrder');btn.disabled=true;try{const order=await api('/api/orders',{method:'POST',body:JSON.stringify({table_id:Number(tableId),items:entries.map(i=>({menu_item_id:i.id,quantity:i.quantity}))})});alert(`Order #${order.id} sent to kitchen.`);location.href='stafflive_orders.html';}catch(e){alert(e.message);btn.disabled=false;}};
    renderMenu();renderCart();
    if(window.TridentSocket){TridentSocket.on('menu:updated',ev=>{const incoming=ev?.item;if(!incoming)return;const idx=menu.findIndex(m=>String(m.id)===String(incoming.id));if(idx>=0)menu[idx]=incoming;else menu.push(incoming);renderMenu();renderCart();});TridentSocket.on('table:updated',()=>{});}
  }
  async function initLive(){
    const list=document.querySelector('#ordersGrid');if(!list)return;
    function closePaymentModal(){document.querySelector('#tridentPaymentModal')?.remove()}
    function openPaymentModal(orderId,total){closePaymentModal();const overlay=document.createElement('div');overlay.id='tridentPaymentModal';overlay.style.cssText='position:fixed;inset:0;z-index:9999;background:rgba(25,18,15,.55);display:flex;align-items:center;justify-content:center;padding:20px';overlay.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="paymentTitle" style="width:min(430px,100%);background:#fff;border-radius:18px;padding:26px;box-shadow:0 20px 60px #0003;font-family:Poppins,Arial,sans-serif"><h2 id="paymentTitle" style="color:#4e342e;margin:0 0 6px">Complete Payment</h2><p style="margin:0 0 18px;color:#777;font-size:14px">Order #${orderId} · Confirm after receiving payment.</p><div style="font-size:13px;color:#777">Order total</div><div style="font-size:28px;font-weight:700;color:#4e342e;margin-bottom:20px">${money(total)}</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><button type="button" data-method="cash" style="padding:17px 10px;border:2px solid #e6dfda;border-radius:12px;background:#fff;color:#4e342e;font-size:15px;font-weight:700;cursor:pointer">💵 Cash</button><button type="button" data-method="upi" style="padding:17px 10px;border:2px solid #e6dfda;border-radius:12px;background:#fff;color:#4e342e;font-size:15px;font-weight:700;cursor:pointer">📱 UPI</button></div><p style="font-size:12px;color:#777;margin:13px 0 18px">UPI payments must be verified in your payment app before confirming.</p><div style="display:flex;justify-content:flex-end;gap:10px"><button type="button" data-cancel style="padding:10px 15px;border:0;border-radius:8px;background:#eee;cursor:pointer">Cancel</button><button type="button" data-confirm disabled style="padding:10px 16px;border:0;border-radius:8px;background:#4e342e;color:#fff;font-weight:700;cursor:pointer;opacity:.55">Confirm Payment</button></div><div data-error style="color:#b91c1c;font-size:13px;margin-top:10px"></div></section>`;document.body.appendChild(overlay);let method='';const confirm=overlay.querySelector('[data-confirm]');overlay.querySelectorAll('[data-method]').forEach(btn=>btn.onclick=()=>{method=btn.dataset.method;overlay.querySelectorAll('[data-method]').forEach(x=>{x.style.borderColor=x===btn?'#4e342e':'#e6dfda';x.style.background=x===btn?'#f6f0ec':'#fff'});confirm.disabled=false;confirm.style.opacity='1'});overlay.querySelector('[data-cancel]').onclick=closePaymentModal;overlay.onclick=e=>{if(e.target===overlay)closePaymentModal()};confirm.onclick=async()=>{if(!method)return;confirm.disabled=true;confirm.textContent='Processing…';overlay.querySelector('[data-error]').textContent='';try{await api(`/api/orders/${orderId}/payment`,{method:'POST',body:JSON.stringify({method})});closePaymentModal();await render()}catch(e){overlay.querySelector('[data-error]').textContent=e.message;confirm.disabled=false;confirm.textContent='Confirm Payment'}}}
    async function render(){const orders=await api('/api/orders?mine=true');const active=orders.filter(o=>['pending','preparing','ready','served'].includes(o.status));list.innerHTML=active.length?active.map(o=>`<div class="order-card status-${o.status==='preparing'?'cooking':o.status}"><div class="card-header"><strong>Table ${o.table_number}</strong><span>#${o.id}</span></div><div class="card-body"><ul class="item-list">${o.items.map(i=>`<li><span>${esc(i.name)}</span><b>x${i.quantity}</b></li>`).join('')}</ul><div style="text-align:right;font-weight:bold;margin-top:10px">Total: ${money(o.total)}</div></div>${o.status==='ready'||o.status==='served'?`<button class="btn-complete" data-pay="${o.id}" data-total="${o.total}">💳 Mark Paid & Complete</button>`:`<div class="status-tag tag-${o.status==='preparing'?'cooking':o.status}">${o.status==='pending'?'🕒 Pending':o.status==='preparing'?'👨‍🍳 Preparing':'✅ Ready'}</div>`}</div>`).join(''):'<p style="color:#777">No active orders.</p>';
      list.querySelectorAll('[data-pay]').forEach(b=>b.onclick=()=>openPaymentModal(b.dataset.pay,Number(b.dataset.total)));
    }
    render(); if(window.TridentSocket && !initLive._socketBound){initLive._socketBound=true;TridentSocket.on('order:created',render);TridentSocket.on('order:updated',render);TridentSocket.on('order:paid',render);}
  }
  window.TridentOrders={initTables,initOrder,initLive};
  document.addEventListener('DOMContentLoaded',()=>{initTables().catch(console.error);initOrder().catch(e=>{if(document.querySelector('#menuGrid'))alert(e.message)});initLive().catch(console.error);});
})();
