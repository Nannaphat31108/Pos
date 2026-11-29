/* หน้าลูกค้าสั่งอาหารเองผ่าน QR โต๊ะ (order.html?t=TOKEN)
   ราคาไม่ได้ส่งไปที่ server — server ใช้ราคาจากฐานข้อมูลเสมอ และพนักงานต้องกดรับรายการก่อน */
'use strict';
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baht = n => (+n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const token = new URLSearchParams(location.search).get('t') || '';
  const ST = { new: 'รอพนักงานรับ', sent: 'กำลังทำ', served: 'เสิร์ฟแล้ว' };
  let menu = null, cat = 'all';
  const cart = {};   // product_id -> {qty, note}

  function toast(msg, type = '') {
    const d = document.createElement('div'); d.className = type; d.textContent = msg;
    $('#toast').append(d); setTimeout(() => d.remove(), 3000);
  }
  async function load() {
    try {
      const r = await fetch('api/?r=public/menu&t=' + encodeURIComponent(token));
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || 'โหลดเมนูไม่ได้');
      menu = j;
      document.title = 'สั่งอาหาร · ' + j.shop;
      $('#shop').textContent = j.shop;
      $('#tbl').textContent = 'โต๊ะ ' + j.table.name;
      render();
    } catch (e) {
      $('#main').innerHTML = `<div class="alert err">${esc(navigator.onLine ? e.message : 'ไม่มีอินเทอร์เน็ต')}</div><button class="btn block" onclick="location.reload()">ลองใหม่</button>`;
    }
  }
  function render() {
    const prods = menu.products.filter(p => cat === 'all' || String(p.category_id) === String(cat));
    const cats = menu.categories.filter(c => menu.products.some(p => String(p.category_id) === String(c.id)));
    $('#main').innerHTML = `
      <div class="hero"><b>โต๊ะ ${esc(menu.table.name)}</b><span>เลือกเมนูแล้วกดสั่ง พนักงานจะยืนยันรายการให้ค่ะ</span></div>
      ${menu.ordered.length ? `<details class="card" style="margin-bottom:10px"><summary><b>รายการที่สั่งแล้ว (${menu.ordered.length})</b></summary>
        ${menu.ordered.map(o => `<div class="sum small"><span>${esc(o.name)} × ${+o.qty}${o.note ? ` <span class="mute">(${esc(o.note)})</span>` : ''}</span><span class="badge ${o.status === 'served' ? 'g' : o.status === 'sent' ? 'a' : ''}">${ST[o.status] || ''}</span></div>`).join('')}
        <div class="sum"><b>ยอดรวม</b><b>฿${baht(menu.ordered.reduce((a, o) => a + o.price * o.qty, 0))}</b></div></details>` : ''}
      <div class="chips">${[['all', 'ทั้งหมด'], ...cats.map(c => [c.id, c.name])].map(([id, n]) => `<button class="chip ${String(cat) === String(id) ? 'on' : ''}" data-c="${esc(id)}">${esc(n)}</button>`).join('')}</div>
      ${prods.map(p => {
        const out = +p.track_stock && +p.stock <= 0, q = cart[p.id]?.qty || 0;
        return `<div class="item" style="${out ? 'opacity:.5' : ''}"><div class="grow"><b>${esc(p.name)}</b><div class="price">฿${baht(p.price)}</div>
          ${q ? `<input data-note="${p.id}" placeholder="หมายเหตุ เช่น ไม่เผ็ด" value="${esc(cart[p.id].note)}" style="margin-top:8px;min-height:36px;font-size:14px">` : ''}</div>
          ${out ? '<span class="badge r">หมด</span>' : `<span class="qty"><button data-m="${p.id}">−</button><span>${q}</span><button data-p="${p.id}">+</button></span>`}</div>`;
      }).join('') || '<div class="empty">ไม่มีเมนู</div>'}`;
    document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { cat = b.dataset.c; render(); });
    document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; cart[id] = { qty: (cart[id]?.qty || 0) + 1, note: cart[id]?.note || '' }; render(); });
    document.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { const id = b.dataset.m; if (!cart[id]) return; if (--cart[id].qty <= 0) delete cart[id]; render(); });
    document.querySelectorAll('[data-note]').forEach(i => i.oninput = () => { cart[i.dataset.note].note = i.value; });
    const n = Object.values(cart).reduce((a, c) => a + c.qty, 0);
    const total = Object.entries(cart).reduce((a, [id, c]) => a + (menu.products.find(p => String(p.id) === id)?.price || 0) * c.qty, 0);
    $('#bar').hidden = !n;
    $('#send').textContent = `สั่ง ${n} รายการ · ฿${baht(total)}`;
  }
  $('#send').onclick = async () => {
    const items = Object.entries(cart).map(([product_id, c]) => ({ product_id: +product_id, qty: c.qty, note: c.note }));
    $('#send').disabled = true;
    try {
      const r = await fetch('api/?r=public/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, items }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message);
      Object.keys(cart).forEach(k => delete cart[k]);
      toast('ส่งรายการแล้ว รอพนักงานยืนยันสักครู่', 'ok');
      await load();
    } catch (e) { toast(e.message || 'ส่งไม่สำเร็จ ลองใหม่อีกครั้ง', 'err'); }
    $('#send').disabled = false;
  };
  setInterval(() => { if (menu && !Object.keys(cart).length) load(); }, 30000);
  load();
})();
