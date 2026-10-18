(()=>{
 const money=n=>`₹${Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
 async function load(){try{const r=await fetch('/api/staff/dashboard',{credentials:'same-origin'});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');const c=document.querySelectorAll('.stats-grid .card h3');if(c[0])c[0].textContent=d.activeOrders;if(c[1])c[1].textContent=d.servedToday;if(c[2])c[2].textContent=money(d.salesToday);if(c[3])c[3].textContent=d.occupiedTables}catch(e){console.error(e)}}
 document.addEventListener('DOMContentLoaded',load);
 if(window.TridentSocket){['order:created','order:updated','order:paid','table:updated'].forEach(x=>TridentSocket.on(x,load));}
})();
