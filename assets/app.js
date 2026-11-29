/* ขายคล่อง POS — แกนหลักของแอป: helper, login, layout, หน้าขาย, ชำระเงิน, ใบเสร็จ
   หน้าจออื่น ๆ (บิล, กะ, โต๊ะ, คิว, สินค้า, รายงาน, ตั้งค่า, log) อยู่ใน assets/views.js */
'use strict';

/* =============== helpers =============== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** ปัดเศษ 2 ตำแหน่งแบบเดียวกับ PHP round() (pre-round 15 หลัก, half away from zero) */
const money = n => { const v = Number((+n * 100).toPrecision(15)); return Math.sign(v) * Math.round(Math.abs(v)) / 100 || 0; };
const baht = n => (+n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyFmt = n => (+n % 1 ? (+n).toFixed(2) : String(+n));
const PAY_LABEL = { cash: 'เงินสด', promptpay: 'PromptPay', transfer: 'โอน', card: 'บัตร', mixed: 'เงินสด+โอน' };
const ROLE_LV = { cashier: 1, manager: 2, owner: 3 };
const ROLE_TH = { cashier: 'แคชเชียร์', manager: 'ผู้จัดการ', owner: 'เจ้าของ' };

/** เวลาไทยรูปแบบ Y-m-d H:i:s (ตรงกับที่ server เก็บ) */
function bkkNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
const today = () => bkkNow().slice(0, 10);
const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00+07:00'); d.setDate(d.getDate() + n); return bkkNow(d).slice(0, 10); };
function thDate(s, withTime = true) {
  if (!s) return '';
  const [d, t] = String(s).split(/[ T]/);
  const [y, m, dd] = d.split('-');
  return `${dd}/${m}/${+y + 543}` + (withTime && t ? ' ' + t.slice(0, 5) : '');
}

/** คำนวณยอด — ต้องตรงกับ calc_totals() ใน api/bootstrap.php */
function calcTotals(subtotal, discount, vatMode, rate) {
  const net = money(Math.max(0, subtotal - discount));
  if (vatMode === 'include') { const vat = money(net * rate / (100 + rate)); return { before_vat: money(net - vat), vat_amount: vat, total: net }; }
  if (vatMode === 'exclude') { const vat = money(net * rate / 100); return { before_vat: net, vat_amount: vat, total: money(net + vat) }; }
  return { before_vat: net, vat_amount: 0, total: net };
}
function orderTotals(items, discount) {
  const S = App.settings;
  const subtotal = money(items.reduce((a, it) => a + money(it.price * it.qty), 0));
  const vatMode = S.vat_registered === '1' ? (S.vat_mode || 'include') : 'none';
  const rate = vatMode === 'none' ? 0 : +S.vat_rate || 7;
  discount = Math.min(money(discount || 0), subtotal);
  return { subtotal, discount, vat_mode: vatMode, vat_rate: rate, ...calcTotals(subtotal, discount, vatMode, rate) };
}

function toast(msg, type = '') {
  const box = $('#toast'), d = document.createElement('div');
  d.className = type; d.textContent = msg; box.append(d);
  setTimeout(() => d.remove(), type === 'err' ? 4500 : 2500);
}
function modal(html, opts = {}) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''}" role="dialog">${html}</div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); opts.onClose?.(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', e => { if (e.target === bg && !opts.sticky) close(); });
  bg.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(bg);
  const el = bg.firstElementChild;
  setTimeout(() => $('[autofocus]', el)?.focus(), 50);
  return { el, close };
}
const mhead = title => `<div class="mhead"><h2>${esc(title)}</h2><button class="btn ghost sm" data-close aria-label="ปิด">${icon('x')}</button></div>`;
function formData(el) {
  const o = {};
  $$('[name]', el).forEach(i => {
    if (i.type === 'checkbox') o[i.name] = i.checked ? 1 : 0;
    else if (i.type === 'radio') { if (i.checked) o[i.name] = i.value; }
    else o[i.name] = i.value.trim();
  });
  return o;
}
function confirmBox(msg, okText = 'ตกลง', danger = false) {
  return new Promise(res => {
    const m = modal(`<p style="font-size:1.05rem">${esc(msg)}</p><div class="grid2"><button class="btn" data-close>ยกเลิก</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cb-ok">${esc(okText)}</button></div>`, { onClose: () => res(false) });
    $('#cb-ok', m.el).onclick = () => { res(true); m.close(); };
  });
}
async function call(route, body, opts) {
  try { return await Store.api(route, body, opts); }
  catch (e) { toast(e.message, 'err'); throw e; }
}
const isOnline = () => navigator.onLine && App.online !== false;
function needOnline(what) {
  if (isOnline()) return true;
  toast(`${what} ต้องเชื่อมต่ออินเทอร์เน็ต — ตอนนี้ออฟไลน์อยู่`, 'err');
  return false;
}
const offlineBox = what => `<div class="alert warn">📴 ออฟไลน์อยู่ — ${esc(what)} ต้องเชื่อมต่ออินเทอร์เน็ต ระหว่างนี้ยังขายหน้าร้านได้ตามปกติ</div>`;
const can = role => ROLE_LV[App.user?.role] >= ROLE_LV[role];
function debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/* =============== app state =============== */
const App = {
  user: null, settings: {}, products: [], categories: [], staff: [], shift: null, online: true,
  cart: { items: [], discount: 0 }, cat: 'all', q: '',
};
const Views = {};   // filled by views.js

/* ไอคอนเส้น (stroke) ขนาด 24 — ใช้ผ่าน icon('ชื่อ') */
const ICONS = {
  sell: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  tables: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  queue: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/>',
  bills: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  shift: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  products: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  reports: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  audit: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8M10 8v8M14 8v8M17 8v8"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
};
const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* =============== boot / login =============== */
async function start() {
  $('#app').innerHTML = '<div class="empty">กำลังโหลด…</div>';
  if (!Store.ls.get('token')) return showLogin();
  try {
    const b = await Store.boot();
    Object.assign(App, { user: b.user, settings: b.settings, products: b.products, categories: b.categories, staff: b.staff, shift: b.shift, online: !b.offline });
    App.cart = Store.ls.get('cart') || { items: [], discount: 0 };
    layout();
    route();
  } catch (e) {
    if (e.code === 'not_installed') { location.href = 'install.php'; return; }
    if (e.status === 401) return showLogin();
    $('#app').innerHTML = `<div class="login card"><div class="alert err">${esc(e.message)}</div><button class="btn primary block" onclick="start()">ลองใหม่</button></div>`;
  }
}

function showLogin(msg) {
  const last = Store.ls.get('last_user') || '';
  $('#app').innerHTML = `
  <div class="login-wrap"><div class="login">
    <div class="card">
      <img src="assets/icons/icon-192.png" class="logo" alt="">
      <h1>ขายคล่อง POS</h1>
      <p class="sub">เข้าสู่ระบบด้วยชื่อผู้ใช้และ PIN</p>
      ${msg ? `<div class="alert err">${esc(msg)}</div>` : ''}
      ${navigator.onLine ? '' : '<div class="alert warn">ออฟไลน์อยู่ — ต้องเชื่อมต่ออินเทอร์เน็ตเพื่อเข้าสู่ระบบครั้งแรก</div>'}
      <form id="lf">
        <label>ชื่อผู้ใช้<input name="username" autocomplete="username" autocapitalize="off" value="${esc(last)}" required ${last ? '' : 'autofocus'}></label>
        <input type="password" name="pin" id="pin" class="pin-input" inputmode="numeric" autocomplete="current-password" maxlength="8" placeholder="• • • •" aria-label="PIN" ${last ? 'autofocus' : ''}>
        <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" class="btn" data-k="${n}">${n}</button>`).join('')}
          <button type="button" class="btn ghost" data-k="c">ลบ</button><button type="button" class="btn" data-k="0">0</button><button class="btn primary" id="lbtn">เข้า</button></div>
      </form>
    </div>
    <p class="center mute small" style="margin-top:16px">ระบบขายหน้าร้าน · ใช้งานออฟไลน์ได้</p>
  </div></div>`;
  const f = $('#lf'), pin = $('#pin');
  $$('[data-k]', f).forEach(b => b.onclick = () => { pin.value = b.dataset.k === 'c' ? pin.value.slice(0, -1) : (pin.value + b.dataset.k).slice(0, 8); });
  f.onsubmit = async e => {
    e.preventDefault();
    const d = formData(f);
    $('#lbtn').disabled = true;
    try {
      await Store.login(d.username, pin.value);
      Store.ls.set('last_user', d.username);
      start();
    } catch (err) { showLogin(err.message); }
  };
}

async function logout() {
  const n = await Store.pendingCount();
  if (n && !(await confirmBox(`ยังมี ${n} บิลที่ยังไม่ได้ส่งขึ้น server ถ้าออกจากระบบตอนนี้ บิลจะยังอยู่ในเครื่องและส่งเมื่อเข้าสู่ระบบอีกครั้ง ต้องการออกหรือไม่?`, 'ออกจากระบบ', true))) return;
  await Store.logout();
  App.user = null;
  showLogin();
}

/* =============== layout / router =============== */
function navItems() {
  const S = App.settings, L = [['sell', 'ขาย']];
  if (S.mod_tables === '1') L.push(['tables', 'โต๊ะ']);
  if (S.mod_appointments === '1') L.push(['queue', 'คิว']);
  L.push(['bills', 'บิล'], ['shift', 'กะ']);
  if (can('manager')) L.push(['products', 'สินค้า'], ['reports', 'รายงาน'], ['settings', 'ตั้งค่า']);
  if (can('owner')) L.push(['audit', 'Log']);
  return L;
}
const TAB_MAIN = ['sell', 'tables', 'queue', 'bills', 'shift'];
function layout() {
  const u = App.user;
  $('#app').innerHTML = `
  <div class="shell">
    <aside class="side" id="side">
      <div class="logo-row"><img src="assets/icons/icon-192.png" alt=""><div><b>ขายคล่อง</b><small>${esc(App.settings.shop_name)}</small></div></div>
      <nav class="nav" id="nav"></nav>
      <div class="me"><div class="avatar">${esc((u.name || '?').trim().replace(/^[เแโใไ]/, '').charAt(0))}</div>
        <div class="who"><b>${esc(u.name)}</b><span>${ROLE_TH[u.role]}</span></div>
        <button class="btn ghost sm" id="logout" title="ออกจากระบบ" aria-label="ออกจากระบบ">${icon('logout')}</button></div>
    </aside>
    <div class="scrim" id="scrim" hidden></div>
    <header class="top">
      <button class="btn ghost menu-btn" id="menu" aria-label="เมนู">${icon('menu')}</button>
      <div class="brand">${esc(App.settings.shop_name)}<small>${esc(u.name)} · ${ROLE_TH[u.role]}</small></div>
      <span class="net" id="net" title="กดเพื่อ sync ตอนนี้">ออนไลน์</span>
    </header>
    <main id="main"></main>
    <nav class="tabbar" id="tabbar"></nav>
  </div>`;
  const side = $('#side'), scrim = $('#scrim');
  const toggle = open => { side.classList.toggle('open', open); scrim.hidden = !open; };
  $('#menu').onclick = () => toggle(true);
  scrim.onclick = () => toggle(false);
  $('#nav').addEventListener('click', e => { if (e.target.closest('a')) toggle(false); });
  App.openMenu = () => toggle(true);
  $('#logout').onclick = logout;
  $('#net').onclick = async () => { const r = await Store.sync(); if (r.error) toast(r.error.message, 'err'); else toast(r.sent ? `ส่งบิลขึ้น server แล้ว ${r.sent} บิล` : 'ไม่มีบิลค้างส่ง', 'ok'); };
  renderNav();
  updateNet();
  startOrderWatch();
}

/* ---------- แจ้งเตือนออเดอร์ใหม่จากลูกค้า (QR โต๊ะ) ทุกหน้า: เสียง + ข้อความ + ตัวเลขบนเมนูโต๊ะ ---------- */
function beep() {
  try {
    const ac = App._ac ||= new (window.AudioContext || window.webkitAudioContext)();
    [0, .18].forEach((t, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = i ? 1320 : 880; o.type = 'sine';
      g.gain.setValueAtTime(.0001, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(.3, ac.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t + .16);
      o.connect(g).connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + .18);
    });
  } catch { }
}
/** เทียบจำนวนรายการ "ใหม่" ของแต่ละโต๊ะกับครั้งก่อน ถ้าเพิ่มขึ้นแจ้งเตือน */
function watchOrders(list) {
  const prev = App._seenNew;
  const now = Object.fromEntries(list.map(t => [t.id, +t.new_items || 0]));
  App._seenNew = now;
  App.newOrders = Object.values(now).reduce((a, b) => a + b, 0);
  renderNav();
  if (!prev) return;
  const more = list.filter(t => now[t.id] > (prev[t.id] || 0));
  if (!more.length) return;
  beep();
  navigator.vibrate?.([120, 60, 120]);
  toast(`🔔 ออเดอร์ใหม่จากโต๊ะ ${more.map(t => t.name).join(', ')}`, 'ok');
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification('ออเดอร์ใหม่', { body: 'โต๊ะ ' + more.map(t => t.name).join(', '), icon: 'assets/icons/icon-192.png' }); } catch { }
  }
}
function startOrderWatch() {
  clearInterval(App._orderTimer);
  if (App.settings.mod_tables !== '1') return;
  if ('Notification' in window && Notification.permission === 'default') {
    document.addEventListener('click', () => Notification.requestPermission().catch(() => { }), { once: true });
  }
  const poll = async () => {
    if (!App.user || !isOnline() || App.view === 'tables') return;   // หน้าผังโต๊ะรีเฟรชเองอยู่แล้ว
    try { watchOrders(await Store.api('tables')); } catch { }
  };
  poll();
  App._orderTimer = setInterval(poll, 15000);
}
function renderNav() {
  const cur = (location.hash.slice(2) || 'sell').split('?')[0];
  const items = navItems();
  const dot = k => k === 'tables' && App.newOrders ? `<span class="dot">${App.newOrders}</span>` : '';
  $('#nav').innerHTML = items.map(([k, t]) => `<a href="#/${k}" class="${k === cur ? 'on' : ''}" data-k="${k}">${icon(k)}<span>${t}</span>${dot(k)}</a>`).join('');
  const tabs = items.filter(([k]) => TAB_MAIN.includes(k)).slice(0, 4);
  const tb = $('#tabbar');
  if (tb) {
    tb.innerHTML = tabs.map(([k, t]) => `<a href="#/${k}" class="${k === cur ? 'on' : ''}">${icon(k)}<span>${t}</span>${dot(k)}</a>`).join('')
      + `<button type="button" id="tbmore">${icon('more')}<span>เมนู</span></button>`;
    $('#tbmore').onclick = () => App.openMenu?.();
  }
}
async function updateNet() {
  const el = $('#net');
  if (!el) return;
  const n = await Store.pendingCount();
  const on = isOnline();
  el.classList.toggle('off', !on);
  el.classList.toggle('pending', on && n > 0);
  el.textContent = (on ? 'ออนไลน์' : 'ออฟไลน์') + (n ? ` · รอส่ง ${n} บิล` : '');
}
function route() {
  if (!App.user) return;
  const [name, qs] = (location.hash.slice(2) || 'sell').split('?');
  const allowed = navItems().map(x => x[0]);
  const v = allowed.includes(name) ? name : 'sell';
  renderNav();
  App.view = v;
  const fn = v === 'sell' ? viewSell : Views[v];
  fn ? fn($('#main'), new URLSearchParams(qs || '')) : ($('#main').innerHTML = '<div class="empty">ไม่พบหน้านี้</div>');
}
window.addEventListener('hashchange', route);
window.addEventListener('online', () => { App.online = true; updateNet(); refreshBoot(); });
window.addEventListener('offline', () => { App.online = false; updateNet(); });
document.addEventListener('kk:sync', updateNet);

/** โหลดข้อมูลสินค้า/ตั้งค่าใหม่เงียบ ๆ (หลังกลับมาออนไลน์ หรือแก้สินค้า) */
async function refreshBoot() {
  if (!App.user) return;
  try {
    const b = await Store.boot();
    Object.assign(App, { settings: b.settings, products: b.products, categories: b.categories, staff: b.staff, shift: b.shift, online: !b.offline });
    if (App.view === 'sell') renderProducts();
    updateNet();
  } catch { }
}

/* =============== SELL =============== */
function saveCart() { Store.ls.set('cart', App.cart); }

function viewSell(main) {
  const shiftWarn = !App.shift
    ? `<div class="alert warn row"><span class="grow">ยังไม่ได้เปิดกะ — เปิดกะก่อนเพื่อให้นับเงินสดตอนปิดกะได้ถูกต้อง</span><a class="btn sm primary" href="#/shift">เปิดกะ</a></div>` : '';
  main.innerHTML = `
  ${shiftWarn}
  <div class="sell" id="sell">
    <section>
      <div class="searchbar">
        <div class="field">${icon('search')}<input id="q" type="search" placeholder="ค้นหาสินค้า หรือยิงบาร์โค้ด" autocomplete="off" value="${esc(App.q)}"></div>
        <button class="btn" id="cam" title="สแกนบาร์โค้ดด้วยกล้อง" aria-label="สแกนบาร์โค้ดด้วยกล้อง">${icon('scan')}</button>
      </div>
      <div class="chips" id="cats"></div>
      <div class="products" id="prods"></div>
    </section>
    <aside class="cart" id="cart"></aside>
  </div>
  <button class="btn primary lg cart-fab" id="fab"></button>`;
  const q = $('#q');
  q.oninput = debounce(() => { App.q = q.value.trim(); renderProducts(); }, 120);
  q.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = q.value.trim();
    if (addByBarcode(code)) { q.value = ''; App.q = ''; renderProducts(); return; }
    const list = filteredProducts();
    if (list.length === 1) { addToCart(list[0]); q.value = ''; App.q = ''; renderProducts(); }
  };
  $('#cam').onclick = () => scanCamera(code => { if (!addByBarcode(code)) toast('ไม่พบสินค้าบาร์โค้ด ' + code, 'err'); });
  $('#fab').onclick = () => $('#sell').classList.add('show-cart');
  renderProducts();
  renderCart();
}

function filteredProducts() {
  const q = App.q.toLowerCase();
  return App.products.filter(p => +p.active !== 0
    && (App.cat === 'all' || String(p.category_id) === String(App.cat))
    && (!q || p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q)));
}
function renderProducts() {
  const cats = $('#cats'), box = $('#prods');
  if (!box) return;
  cats.innerHTML = [['all', 'ทั้งหมด'], ...App.categories.map(c => [c.id, c.name])]
    .map(([id, n]) => `<button class="chip ${String(App.cat) === String(id) ? 'on' : ''}" data-c="${esc(id)}">${esc(n)}</button>`).join('');
  if (can('manager')) cats.insertAdjacentHTML('beforeend', `<button class="chip" id="addcat" title="จัดการหมวดหมู่">${icon('plus')} หมวด</button>`);
  $$('.chip[data-c]', cats).forEach(b => b.onclick = () => { App.cat = b.dataset.c; renderProducts(); });
  $('#addcat', cats)?.addEventListener('click', () => categoryModal(App.categories, () => { }));
  const list = filteredProducts();
  box.innerHTML = list.length ? list.map(p => {
    const track = +p.track_stock, st = +p.stock;
    const badge = track ? `<span class="badge s ${st <= 0 ? 'r' : st <= +p.low_stock ? 'a' : ''}">${qtyFmt(st)}</span>` : (p.kind === 'service' ? '<span class="badge s b">บริการ</span>' : '');
    return `<button class="prod ${track && st <= 0 ? 'out' : ''}" data-id="${p.id}" style="--c:${esc(p.color || '#3b82f6')}">${badge}<span class="n">${esc(p.name)}</span><span class="p">฿${baht(p.price)}</span></button>`;
  }).join('') : `<div class="empty" style="grid-column:1/-1">${icon('search')}ไม่พบสินค้า</div>`;
  $$('.prod', box).forEach(b => b.onclick = () => addToCart(App.products.find(p => String(p.id) === b.dataset.id)));
}

function addToCart(p, qty = 1) {
  if (!p) return;
  if (+p.track_stock && +p.stock - cartQty(p.id) <= 0) toast(`${p.name} สต็อกหมดแล้ว (ขายต่อได้ แต่สต็อกจะติดลบ)`, 'err');
  const it = App.cart.items.find(i => String(i.product_id) === String(p.id) && !i.staff_id);
  if (it && p.kind !== 'service') it.qty += qty;
  else App.cart.items.push({ product_id: p.id, name: p.name, price: +p.price, qty, kind: p.kind, staff_id: p.kind === 'service' && !can('manager') ? App.user.id : '' });
  saveCart();
  renderCart();
  navigator.vibrate?.(15);
}
const cartQty = id => App.cart.items.filter(i => String(i.product_id) === String(id)).reduce((a, i) => a + i.qty, 0);
function addByBarcode(code) {
  if (!code) return false;
  const p = App.products.find(x => x.barcode && x.barcode === code && +x.active !== 0);
  if (p) { addToCart(p); toast('เพิ่ม ' + p.name); return true; }
  return false;
}

function renderCart() {
  const el = $('#cart');
  if (!el) return;
  const c = App.cart, t = orderTotals(c.items, c.discount);
  const services = App.staff;
  el.innerHTML = `
    <div class="head"><h3>ตะกร้า (${c.items.reduce((a, i) => a + i.qty, 0)})</h3>
      ${c.items.length ? '<button class="btn sm ghost red" id="clr">ล้าง</button>' : ''}
      <button class="btn sm ghost" id="hide-cart" style="display:none" aria-label="ปิด">${icon('x')}</button></div>
    <div class="lines">${c.items.length ? c.items.map((it, i) => `
      <div class="ln">
        <div class="row"><span class="nm">${esc(it.name)}</span><span class="num">${baht(money(it.price * it.qty))}</span></div>
        <div class="row" style="margin-top:4px">
          <span class="qty"><button data-m="${i}">−</button><span>${qtyFmt(it.qty)}</span><button data-p="${i}">+</button></span>
          <span class="mute small grow">@ ${baht(it.price)}</span>
          ${it.kind === 'service' ? `<select data-staff="${i}"><option value="">— พนักงาน —</option>${services.map(s => `<option value="${s.id}" ${String(s.id) === String(it.staff_id) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}
        </div>
      </div>`).join('') : `<div class="empty">${icon('cart')}ยังไม่มีสินค้าในตะกร้า<br><span class="small">แตะสินค้าหรือยิงบาร์โค้ดเพื่อเพิ่ม</span></div>`}
    </div>
    <div class="foot">
      <div class="sum"><span>รวม</span><span class="num">${baht(t.subtotal)}</span></div>
      <div class="sum"><span>ส่วนลด <button class="btn sm soft" id="disc">แก้</button></span><span class="num red">${t.discount ? '−' + baht(t.discount) : '0.00'}</span></div>
      ${t.vat_mode !== 'none' ? `<div class="sum small mute"><span>${t.vat_mode === 'include' ? 'รวม' : 'บวก'} VAT ${t.vat_rate}%</span><span class="num">${baht(t.vat_amount)}</span></div>` : ''}
      <div class="sum big"><span>สุทธิ</span><span class="num">฿${baht(t.total)}</span></div>
      <button class="btn primary lg block" id="pay" ${c.items.length ? '' : 'disabled'} style="margin-top:8px">ชำระเงิน</button>
    </div>`;
  const fab = $('#fab');
  if (fab) { fab.hidden = !c.items.length; fab.innerHTML = `<span class="row">${icon('cart')} ตะกร้า ${qtyFmt(c.items.reduce((a, i) => a + i.qty, 0))} ชิ้น</span><span>฿${baht(t.total)}</span>`; }
  if (matchMedia('(max-width: 899px)').matches) $('#hide-cart', el).style.display = '';
  $('#hide-cart', el).onclick = () => $('#sell').classList.remove('show-cart');
  $$('[data-m]', el).forEach(b => b.onclick = () => { const it = c.items[b.dataset.m]; it.qty -= 1; if (it.qty <= 0) c.items.splice(b.dataset.m, 1); saveCart(); renderCart(); });
  $$('[data-p]', el).forEach(b => b.onclick = () => { c.items[b.dataset.p].qty += 1; saveCart(); renderCart(); });
  $$('[data-staff]', el).forEach(s => s.onchange = () => { c.items[s.dataset.staff].staff_id = s.value; saveCart(); });
  $('#clr', el)?.addEventListener('click', async () => { if (await confirmBox('ล้างตะกร้าทั้งหมด?', 'ล้าง', true)) { App.cart = { items: [], discount: 0 }; saveCart(); renderCart(); } });
  $('#disc', el).onclick = () => discountModal();
  $('#pay', el).onclick = () => openPay({ items: c.items, discount: c.discount }, () => { App.cart = { items: [], discount: 0 }; saveCart(); $('#sell')?.classList.remove('show-cart'); renderCart(); renderProducts(); });
}

function discountModal() {
  const t = orderTotals(App.cart.items, 0);
  const m = modal(`${mhead('ส่วนลดท้ายบิล')}
    <div class="tabs"><button class="on" data-t="baht">บาท</button><button data-t="pct">%</button></div>
    <input id="dv" type="number" inputmode="decimal" min="0" step="0.01" value="${App.cart.discount || ''}" autofocus placeholder="0">
    <p class="mute small">ยอดก่อนส่วนลด ฿${baht(t.subtotal)}</p>
    <div class="grid2"><button class="btn" id="d0">ไม่มีส่วนลด</button><button class="btn primary" id="dok">ใช้ส่วนลด</button></div>`);
  let mode = 'baht';
  $$('.tabs button', m.el).forEach(b => b.onclick = () => { mode = b.dataset.t; $$('.tabs button', m.el).forEach(x => x.classList.toggle('on', x === b)); });
  const apply = v => { App.cart.discount = Math.min(t.subtotal, Math.max(0, money(v))); saveCart(); renderCart(); m.close(); };
  $('#d0', m.el).onclick = () => apply(0);
  $('#dok', m.el).onclick = () => { const v = +$('#dv', m.el).value || 0; apply(mode === 'pct' ? t.subtotal * Math.min(v, 100) / 100 : v); };
}

/* ---------- USB barcode scanner (พิมพ์เร็วมาก ๆ แล้วตามด้วย Enter) ---------- */
(() => {
  let buf = '', last = 0;
  document.addEventListener('keydown', e => {
    if (App.view !== 'sell' || !App.user || document.querySelector('.modal-bg')) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' && document.activeElement.id === 'q') return;   // ช่องค้นหาจัดการเอง
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const now = Date.now();
    if (now - last > 60) buf = '';
    last = now;
    if (e.key === 'Enter') { if (buf.length >= 4) { if (!addByBarcode(buf)) toast('ไม่พบสินค้าบาร์โค้ด ' + buf, 'err'); e.preventDefault(); } buf = ''; }
    else if (e.key.length === 1) buf += e.key;
  });
})();

/* ---------- camera barcode / QR scanner (BarcodeDetector) ---------- */
async function scanCamera(onCode, formats) {
  if (!('BarcodeDetector' in window)) { toast('เบราว์เซอร์นี้ไม่รองรับการสแกนด้วยกล้อง (ใช้ Chrome บน Android หรือหัวสแกน USB แทน)', 'err'); return; }
  let stream;
  const m = modal(`${mhead('สแกนบาร์โค้ด')}<div class="scanner"><video playsinline muted></video></div><p class="mute small center">เล็งบาร์โค้ดให้อยู่กลางกรอบ</p>`, { onClose: () => stream?.getTracks().forEach(t => t.stop()) });
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('video', m.el);
    v.srcObject = stream; await v.play();
    const supported = await BarcodeDetector.getSupportedFormats();
    const det = new BarcodeDetector({ formats: (formats || ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code']).filter(f => supported.includes(f)) });
    const tick = async () => {
      if (!document.body.contains(v)) return;
      try { const r = await det.detect(v); if (r.length) { navigator.vibrate?.(60); m.close(); onCode(r[0].rawValue); return; } } catch { }
      requestAnimationFrame(tick);
    };
    tick();
  } catch (e) { m.close(); toast('เปิดกล้องไม่ได้: ' + e.message, 'err'); }
}

/* =============== PAYMENT =============== */
/**
 * order = { items:[{product_id,name,price,qty,staff_id}], discount, table_id?, table_item_ids?, appointment_id? }
 * onDone(sale) ถูกเรียกเมื่อบันทึกบิลแล้ว
 */
function openPay(order, onDone) {
  const S = App.settings;
  const t = orderTotals(order.items, order.discount);
  const uuid = Store.uuid();
  const st = { method: 'cash', received: 0, cash: 0, slip: null, slipChecked: false };
  const methods = ['cash', 'promptpay', 'transfer', 'card', 'mixed'];
  const m = modal(`${mhead('ชำระเงิน')}
    <div class="amount-big">฿${baht(t.total)}</div>
    ${t.vat_mode !== 'none' ? `<p class="center mute small">มูลค่าก่อน VAT ${baht(t.before_vat)} · VAT ${baht(t.vat_amount)}</p>` : ''}
    <div class="tabs" id="pm">${methods.map(k => `<button data-m="${k}" class="${k === 'cash' ? 'on' : ''}">${PAY_LABEL[k]}</button>`).join('')}</div>
    <div id="pbody"></div>
    <button class="btn primary lg block" id="pok" style="margin-top:12px">รับเงิน</button>`, { sticky: true });

  const body = $('#pbody', m.el), ok = $('#pok', m.el);
  const transferAmt = () => st.method === 'mixed' ? money(t.total - Math.min(st.cash, t.total)) : t.total;

  function slipSection(amount) {
    const enabled = S.slip_enabled === '1';
    return `<div class="card tint" style="margin-top:12px">
      <h3>ตรวจสลิป (${baht(amount)} บาท)</h3>
      ${!enabled ? '<div class="alert info small">ยังไม่ได้ตั้งค่าระบบตรวจสลิปอัตโนมัติ — ให้ตรวจยอดและชื่อผู้รับด้วยตา</div>'
        : !isOnline() ? '<div class="alert warn small">ออฟไลน์อยู่ ตรวจสลิปอัตโนมัติไม่ได้ — ให้ตรวจด้วยตา</div>'
        : `<div class="row"><label class="upload grow">${icon('upload')} เลือก/ถ่ายรูปสลิป<input type="file" accept="image/*" id="slipf" hidden></label>
             <button class="btn" id="slipcam">${icon('scan')} สแกน QR</button></div>`}
      <div id="slipres"></div>
      <button class="btn block" id="eyeok" style="margin-top:8px">ยืนยันรับเงิน (ตรวจด้วยตา)</button>
    </div>`;
  }
  function renderBody() {
    $$('#pm button', m.el).forEach(b => b.classList.toggle('on', b.dataset.m === st.method));
    st.slip = null; st.slipChecked = false;
    const ppId = S.promptpay_id;
    const ppQR = amt => ppId
      ? `<div class="qrbox"><div class="pp-head">PromptPay</div>${QR.svg(PromptPay.payload(ppId, amt), 5)}<div><b>${esc(S.promptpay_name || S.shop_name)}</b></div><div class="mute small">ยอด ${baht(amt)} บาท</div></div>`
      : '<div class="alert warn">ยังไม่ได้ตั้งค่าเบอร์/เลข PromptPay ในหน้าตั้งค่า</div>';
    if (st.method === 'cash') {
      body.innerHTML = `<label>รับเงินมา<input id="recv" type="number" inputmode="decimal" step="0.01" min="0" value="${st.received || ''}" placeholder="${t.total}"></label>
        <div class="notes">${['พอดี', 20, 50, 100, 500, 1000].map(n => `<button class="btn" data-n="${n}">${n === 'พอดี' ? n : '฿' + n}</button>`).join('')}</div>
        <button class="btn sm ghost" id="rclr">ล้างยอดรับ</button>
        <div class="change" id="chg"></div>`;
      const recv = $('#recv', m.el), chg = $('#chg', m.el);
      const upd = () => {
        st.received = money(+recv.value || 0);
        const c = money((st.received || t.total) - t.total);
        chg.className = 'change' + (c < 0 ? ' neg' : '');
        chg.textContent = c < 0 ? `ขาดอีก ${baht(-c)}` : `เงินทอน ${baht(c)}`;
        ok.disabled = st.received > 0 && st.received < t.total;
      };
      recv.oninput = upd;
      $$('[data-n]', m.el).forEach(b => b.onclick = () => { recv.value = b.dataset.n === 'พอดี' ? t.total : money((+recv.value || 0) + +b.dataset.n); upd(); });
      $('#rclr', m.el).onclick = () => { recv.value = ''; upd(); };
      upd();
      setTimeout(() => recv.focus(), 50);
    } else if (st.method === 'promptpay') {
      body.innerHTML = ppQR(t.total) + slipSection(t.total);
    } else if (st.method === 'transfer') {
      body.innerHTML = slipSection(t.total);
    } else if (st.method === 'card') {
      body.innerHTML = '<div class="alert info">รูดบัตรที่เครื่อง EDC ให้เรียบร้อย แล้วกด "รับเงิน"</div>';
    } else {
      body.innerHTML = `<label>ส่วนที่จ่ายเงินสด<input id="mcash" type="number" inputmode="decimal" step="0.01" min="0" max="${t.total}" value="${st.cash || ''}"></label>
        <label>รับเงินสดมา (ไว้คิดเงินทอน)<input id="mrecv" type="number" inputmode="decimal" step="0.01" min="0" value=""></label>
        <div class="sum"><span>ส่วนที่โอน</span><b id="mtr" class="num"></b></div><div class="sum"><span>เงินทอน</span><b id="mchg" class="num"></b></div>
        <div id="mqr"></div>`;
      const mc = $('#mcash', m.el), mr = $('#mrecv', m.el);
      const upd = () => {
        st.cash = Math.min(t.total, money(+mc.value || 0));
        st.received = money(+mr.value || st.cash);
        $('#mtr', m.el).textContent = baht(transferAmt());
        $('#mchg', m.el).textContent = baht(Math.max(0, st.received - st.cash));
        $('#mqr', m.el).innerHTML = transferAmt() > 0 ? ppQR(transferAmt()) + slipSection(transferAmt()) : '';
        bindSlip();
        ok.disabled = !(st.cash > 0 && transferAmt() > 0) || st.received < st.cash;
      };
      mc.onchange = upd; mr.oninput = debounce(upd, 300);
      upd();
      return;
    }
    bindSlip();
    ok.disabled = false;
  }

  function bindSlip() {
    const f = $('#slipf', m.el), cam = $('#slipcam', m.el), eye = $('#eyeok', m.el);
    if (f) f.onchange = async () => { if (f.files[0]) await verifySlipFile(f.files[0]); f.value = ''; };
    if (cam) cam.onclick = () => scanCamera(code => verifySlip({ payload: code }), ['qr_code']);
    if (eye) eye.onclick = async () => {
      if (st.slip && !st.slip.ok && ['duplicate', 'amount_mismatch', 'SLIP_NOT_FOUND', 'wrong_account'].includes(st.slip.code)
        && !(await confirmBox(`ระบบตรวจพบปัญหา: ${st.slip.message}\nยืนยันว่าได้รับเงินจริงหรือไม่?`, 'ยืนยันรับเงิน', true))) return;
      st.slipChecked = 'eye';
      finish();
    };
  }
  async function verifySlipFile(file) {
    // อ่าน QR บนรูปสลิปก่อน (เร็วกว่าและไม่ต้องอัปโหลดรูป) ถ้าอ่านไม่ได้ค่อยส่งรูปแบบ base64
    let payload = null;
    if ('BarcodeDetector' in window) {
      try { const bmp = await createImageBitmap(file); const r = await new BarcodeDetector({ formats: ['qr_code'] }).detect(bmp); payload = r[0]?.rawValue || null; } catch { }
    }
    if (payload) return verifySlip({ payload });
    return verifySlip({ base64: await imageToBase64(file, 1400) });
  }
  async function verifySlip(src) {
    const res = $('#slipres', m.el);
    res.innerHTML = '<div class="slip-result mute">กำลังตรวจสลิป…</div>';
    try {
      const r = await Store.api('slip/verify', { ...src, amount: transferAmt(), sale_uuid: uuid });
      st.slip = r;
      if (r.ok) {
        res.innerHTML = `<div class="slip-result alert ok">✅ สลิปถูกต้อง ${baht(r.slip.amount)} บาท<br><span class="small">จาก ${esc(r.slip.sender)} → ${esc(r.slip.receiver)} ${esc(r.slip.receiver_bank)}<br>เลขอ้างอิง ${esc(r.slip.trans_ref)}</span></div>`;
        st.slipChecked = 'api';
        setTimeout(finish, 700);
      } else {
        res.innerHTML = `<div class="slip-result alert err">❌ ${esc(r.message)}${r.slip ? `<br><span class="small">ยอดในสลิป ${baht(r.slip.amount)} · อ้างอิง ${esc(r.slip.trans_ref)}</span>` : ''}</div>`;
      }
    } catch (e) {
      res.innerHTML = `<div class="slip-result alert warn">ตรวจสลิปไม่ได้: ${esc(e.message)} — ตรวจด้วยตาแทนได้</div>`;
    }
  }

  let done = false;
  async function finish() {
    if (done) return;
    const mth = st.method;
    if ((mth === 'promptpay' || mth === 'transfer' || (mth === 'mixed' && transferAmt() > 0)) && !st.slipChecked) {
      toast('กรุณาตรวจสลิป หรือกด "ยืนยันรับเงิน (ตรวจด้วยตา)"', 'err'); return;
    }
    done = true;
    ok.disabled = true;
    const { seq, doc_no } = Store.nextDocNo(S.doc_prefix);
    const cash = mth === 'cash' ? t.total : mth === 'mixed' ? Math.min(st.cash, t.total) : 0;
    const received = mth === 'cash' ? (st.received || t.total) : mth === 'mixed' ? Math.max(st.received, cash) : t.total;
    const sale = {
      uuid, seq, doc_no, created_at: bkkNow(),
      items: order.items.map(i => ({ product_id: i.product_id || null, name: i.name, price: money(i.price), qty: +i.qty, staff_id: i.staff_id || null })),
      ...t,
      pay_method: mth, cash_amount: cash, transfer_amount: money(t.total - cash), received,
      change_amount: mth === 'cash' || mth === 'mixed' ? Math.max(0, money(received - (mth === 'mixed' ? cash : t.total))) : 0,
      slip_ref: st.slipChecked === 'api' ? st.slip?.slip?.trans_ref : null, slip_verified: st.slipChecked === 'api' ? 1 : 0,
      shift_id: App.shift?.id || null,
      table_id: order.table_id || null, table_item_ids: order.table_item_ids || null, appointment_id: order.appointment_id || null,
      cashier: App.user.name, _offline: !isOnline(),
    };
    await Store.saveSale(sale);
    // ปรับสต็อกในหน่วยความจำให้ตรงกับที่ Store เก็บ
    sale.items.forEach(it => { const p = App.products.find(x => String(x.id) === String(it.product_id)); if (p && +p.track_stock) p.stock = +p.stock - it.qty; });
    m.close();
    onDone?.(sale);
    showReceipt(sale);
    updateNet();
  }

  $$('#pm button', m.el).forEach(b => b.onclick = () => { st.method = b.dataset.m; renderBody(); });
  ok.onclick = finish;
  renderBody();
}

function imageToBase64(file, max) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = rej;
    img.src = URL.createObjectURL(file);
  });
}

/* =============== RECEIPT =============== */
const receiptUrl = uuid => new URL('receipt.php?u=' + encodeURIComponent(uuid), location.href).href;

function receiptHTML(s, opts = {}) {
  const S = App.settings, vat = S.vat_registered === '1';
  const w = S.receipt_width === '80' ? 'w80' : '';
  const items = s.items.map(i => `<tr><td>${esc(i.name)}<br><span>${qtyFmt(i.qty)} × ${baht(i.price)}</span>${i.staff_name ? ` <span>(${esc(i.staff_name)})</span>` : ''}</td><td class="n">${baht(i.total ?? money(i.price * i.qty))}</td></tr>`).join('');
  return `<div class="receipt ${w}">
    <div class="c b" style="font-size:1.15em">${esc(S.shop_name)}</div>
    ${S.shop_address ? `<div class="c">${esc(S.shop_address)}</div>` : ''}
    ${S.shop_phone ? `<div class="c">โทร ${esc(S.shop_phone)}</div>` : ''}
    ${vat ? `<div class="c">เลขประจำตัวผู้เสียภาษี ${esc(S.tax_id)}</div><div class="c">สาขา ${esc(S.branch)}</div>${S.pos_reg_no ? `<div class="c">POS# ${esc(S.pos_reg_no)}</div>` : ''}` : ''}
    <hr><div class="c b">${vat ? 'ใบกำกับภาษีอย่างย่อ / ใบเสร็จรับเงิน' : 'ใบเสร็จรับเงิน'}</div>
    ${s.status === 'void' ? `<div class="void">ยกเลิกแล้ว</div>` : ''}
    <div>เลขที่ ${esc(s.doc_no)}</div><div>วันที่ ${thDate(s.created_at)}</div><div>พนักงาน ${esc(s.cashier || '')}</div>
    <hr><table>${items}</table><hr>
    <table>
      <tr><td>รวม</td><td class="n">${baht(s.subtotal)}</td></tr>
      ${+s.discount ? `<tr><td>ส่วนลด</td><td class="n">-${baht(s.discount)}</td></tr>` : ''}
      ${s.vat_mode !== 'none' ? `<tr><td>มูลค่าสินค้า</td><td class="n">${baht(s.before_vat)}</td></tr><tr><td>VAT ${+s.vat_rate}%</td><td class="n">${baht(s.vat_amount)}</td></tr>` : ''}
      <tr class="b"><td>สุทธิ</td><td class="n">${baht(s.total)}</td></tr>
      <tr><td>${PAY_LABEL[s.pay_method] || esc(s.pay_method)}</td><td class="n">${baht(s.pay_method === 'mixed' ? s.cash_amount : s.received)}</td></tr>
      ${s.pay_method === 'mixed' ? `<tr><td>โอน</td><td class="n">${baht(s.transfer_amount)}</td></tr>` : ''}
      ${+s.change_amount ? `<tr><td>เงินทอน</td><td class="n">${baht(s.change_amount)}</td></tr>` : ''}
    </table>
    ${s.vat_mode !== 'none' ? `<div class="c small">(${s.vat_mode === 'include' ? 'ราคารวมภาษีมูลค่าเพิ่มแล้ว' : 'ราคาไม่รวมภาษีมูลค่าเพิ่ม'})</div>` : ''}
    ${s.tax_invoice_no ? `<div class="c">ออกใบกำกับภาษีเต็มรูปแล้ว เลขที่ ${esc(s.tax_invoice_no)}</div>` : ''}
    <hr><div class="c">${esc(S.receipt_footer || '')}</div>
    ${opts.qr !== false ? `<div class="c qr">${QR.svg(receiptUrl(s.uuid), 2, 2)}<div>สแกนดูใบเสร็จออนไลน์</div></div>` : ''}
  </div>`;
}

function taxInvoiceHTML(s) {
  const S = App.settings, b = s.buyer || {};
  return `<div class="invoice">
    <table style="border:0"><tr><td style="border:0"><b style="font-size:1.3em">${esc(S.shop_name)}</b><br>${esc(S.shop_address)}<br>เลขประจำตัวผู้เสียภาษี ${esc(S.tax_id)} สาขา ${esc(S.branch)}</td>
    <td style="border:0;text-align:right"><b style="font-size:1.3em">ใบกำกับภาษี / ใบเสร็จรับเงิน</b><br>เลขที่ ${esc(s.tax_invoice_no)}<br>วันที่ ${thDate(s.created_at, false)}<br>อ้างอิงบิล ${esc(s.doc_no)}</td></tr></table>
    <p><b>ผู้ซื้อ</b> ${esc(b.name)}<br>ที่อยู่ ${esc(b.address)}<br>เลขประจำตัวผู้เสียภาษี ${esc(b.tax_id || '-')} สาขา ${esc(b.branch || '')}</p>
    <table><thead><tr><th>#</th><th>รายการ</th><th>จำนวน</th><th>ราคา/หน่วย</th><th>จำนวนเงิน</th></tr></thead><tbody>
    ${s.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.name)}</td><td style="text-align:right">${qtyFmt(i.qty)}</td><td style="text-align:right">${baht(i.price)}</td><td style="text-align:right">${baht(i.total)}</td></tr>`).join('')}
    </tbody><tfoot>
      <tr><td colspan="4" style="text-align:right">รวมเงิน</td><td style="text-align:right">${baht(s.subtotal)}</td></tr>
      ${+s.discount ? `<tr><td colspan="4" style="text-align:right">ส่วนลด</td><td style="text-align:right">${baht(s.discount)}</td></tr>` : ''}
      <tr><td colspan="4" style="text-align:right">มูลค่าสินค้า/บริการ</td><td style="text-align:right">${baht(s.before_vat)}</td></tr>
      <tr><td colspan="4" style="text-align:right">ภาษีมูลค่าเพิ่ม ${+s.vat_rate}%</td><td style="text-align:right">${baht(s.vat_amount)}</td></tr>
      <tr><td colspan="4" style="text-align:right"><b>จำนวนเงินรวมทั้งสิ้น</b></td><td style="text-align:right"><b>${baht(s.total)}</b></td></tr>
    </tfoot></table>
    <p style="margin-top:40px;text-align:right">ผู้รับเงิน ............................................</p>
  </div>`;
}

function printHTML(html, size) {
  const area = $('#print-area');
  area.className = size === 'a4' ? 'a4' : '';
  area.innerHTML = html;
  let st = $('#page-size');
  if (!st) { st = document.createElement('style'); st.id = 'page-size'; document.head.append(st); }
  st.textContent = size === 'a4' ? '@page { size: A4; margin: 12mm; }' : `@page { size: ${size || 58}mm auto; margin: 0; }`;
  setTimeout(() => window.print(), 50);
}

/** แสดงใบเสร็จหลังขาย หรือจากหน้าบิล (s จาก server หรือจากเครื่อง) */
function showReceipt(s, opts = {}) {
  const S = App.settings;
  const m = modal(`${mhead(s.status === 'void' ? 'บิลที่ยกเลิก' : 'ใบเสร็จ')}
    ${s.synced === false || (!s.id && !opts.fromServer) ? '<div class="alert warn small">บิลนี้ยังไม่ได้ส่งขึ้น server (จะ sync อัตโนมัติ)</div>' : ''}
    ${s.status === 'paid' && s.pay_method !== 'cash' && s.pay_method !== 'card' && !+s.slip_verified ? '<div class="alert info small">ชำระด้วยการโอน — ยังไม่ได้ตรวจสลิปด้วยระบบ (ตรวจด้วยตา)</div>' : ''}
    <div class="receipt-wrap">${receiptHTML(s)}</div>
    <div class="grid2" style="margin-top:10px">
      <button class="btn primary" id="rp">${icon('printer')} พิมพ์ใบเสร็จ</button>
      ${opts.fromServer ? '' : '<button class="btn" data-close>ขายต่อ</button>'}
      ${opts.actions || ''}
    </div>`, { wide: false });
  $('#rp', m.el).onclick = () => printHTML(receiptHTML(s), S.receipt_width === '80' ? 80 : 58);
  return m;
}

/* =============== start =============== */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
document.addEventListener('DOMContentLoaded', start);
