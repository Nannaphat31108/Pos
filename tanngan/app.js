/* ทันงาน — จัดการงาน ลูกค้า และรายได้สำหรับฟรีแลนซ์/ครีเอเตอร์
   ข้อมูลทั้งหมดเก็บในเครื่อง (localStorage) ใช้งานออฟไลน์ได้ สำรองเป็นไฟล์ JSON ได้ในหน้า "ฉัน" */
'use strict';

/* ================= helpers ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const z = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const today = () => ymd(new Date());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);   // a - b
const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const MONF = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const thDate = s => { if (!s) return ''; const d = parse(s); return `${d.getDate()} ${MON[d.getMonth()]}`; };
const relDay = s => { const n = diffDays(s, today()); return n === 0 ? 'วันนี้' : n === 1 ? 'พรุ่งนี้' : n === -1 ? 'เมื่อวาน' : n < 0 ? `เลย ${-n} วัน` : n < 7 ? `อีก ${n} วัน` : thDate(s); };
const baht = n => '฿' + (+n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const COLORS = ['#2563eb', '#0ea5e9', '#7c3aed', '#10b981', '#f59e0b', '#ef4444', '#0b2a5b', '#db2777'];
const colorOf = s => COLORS[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

const ICONS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  jobs: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  leads: '<path d="M3 3h18l-7 9v6l-4 3v-9z"/>',
  money: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>',
  me: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  cal: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  film: '<rect x="2" y="4" width="20" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M2 9h5M2 15h5M17 9h5M17 15h5"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.7 0-3 .9-3 2s1.3 1.6 3 2 3 .9 3 2-1.3 2-3 2c-1 0-2-.5-2.5-1.5M12 6v2M12 16v2"/>',
  in: '<path d="M17 7 7 17M7 8v9h9"/>',
  out: '<path d="M7 17 17 7M8 7h9v9"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  later: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  sun: '<path d="M12 3v1M12 20v1M4.2 4.2l.7.7M19.1 19.1l.7.7M3 12h1M20 12h1M4.2 19.8l.7-.7M19.1 4.9l.7-.7"/><circle cx="12" cy="12" r="4.5"/>',
  dl: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  ul: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  spark: '<path d="M12 3l2.1 5.4L19.5 10l-5.4 2.1L12 17.5l-2.1-5.4L4.5 10l5.4-1.6z"/>',
};
const icon = n => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ประเภทงานย่อย (task) — สีและไอคอน */
const KIND = {
  shoot: { t: 'ถ่ายทำ', c: '#7c3aed', i: 'film' },
  edit: { t: 'ตัดต่อ', c: '#2563eb', i: 'edit' },
  deliver: { t: 'ส่งงาน', c: '#0ea5e9', i: 'send' },
  revise: { t: 'แก้ไข', c: '#f59e0b', i: 'chat' },
  review: { t: 'รอลูกค้าตรวจ', c: '#64748b', i: 'clock' },
  payment: { t: 'ตามเงิน', c: '#10b981', i: 'coin' },
  other: { t: 'อื่น ๆ', c: '#0b2a5b', i: 'check' },
};
const PSTATUS = { active: ['กำลังทำ', ''], review: ['รอลูกค้าตรวจ', 'gray'], revise: ['ลูกค้าขอแก้', 'warn'], done: ['ส่งครบแล้ว', 'ok'], paused: ['พักไว้', 'gray'] };
const STAGES = [['new', 'ติดต่อเข้ามา'], ['quoted', 'เสนอราคาแล้ว'], ['won', 'ได้งาน'], ['lost', 'ไม่ได้งาน']];
const CAT_IN = ['ค่าจ้างงาน', 'ค่าโฆษณา/รีวิว', 'Affiliate', 'ขายของ', 'อื่น ๆ'];
const CAT_OUT = ['อุปกรณ์', 'ซอฟต์แวร์/แอป', 'เดินทาง', 'ค่าโฆษณา', 'จ้างผู้ช่วย', 'อาหาร', 'อื่น ๆ'];

/* ================= state ================= */
const KEY = 'tanngan.v1';
const blank = () => ({ profile: { name: '', goal: 0, taxType: '40(2)', extraDeduct: 0 }, projects: [], tasks: [], money: [], leads: [], progress: [] });
let S;
try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch { S = blank(); }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('บันทึกไม่ได้: พื้นที่เก็บข้อมูลเต็ม'); } }
navigator.storage?.persist?.();

const UI = { tab: 'today', day: today(), projFilter: 'open', moneyTab: 'sum', month: today().slice(0, 7), taxYear: new Date().getFullYear() };
const proj = id => S.projects.find(p => p.id === id);
const projName = id => { const p = proj(id); return p ? p.client : ''; };

/* ================= derived data ================= */
const openTasks = () => S.tasks.filter(t => !t.done);
function dayStats(d = today()) {
  const ts = S.tasks;
  return {
    due: ts.filter(t => !t.done && t.due === d).length,
    soon: ts.filter(t => !t.done && diffDays(t.due, d) > 0 && diffDays(t.due, d) <= 3).length,
    late: ts.filter(t => !t.done && t.due < d).length,
    done: ts.filter(t => t.done && t.doneAt === d).length,
  };
}
/** ความเร็วการผลิต (คลิป/วัน) เฉลี่ย 14 วันล่าสุด จากประวัติการกดส่งคลิป */
function pace(projectId) {
  const since = addDays(today(), -13);
  const list = S.progress.filter(x => x.date >= since && (!projectId || x.projectId === projectId));
  const total = list.reduce((a, x) => a + x.n, 0);
  return total / 14;
}
/** โปรเจกต์ที่มีโอกาสส่งไม่ทัน: คลิปที่เหลือ ÷ วันที่เหลือ มากกว่าความเร็วจริง */
function risks() {
  const out = [];
  for (const p of S.projects) {
    if (!['active', 'revise'].includes(p.status) || !p.clips || !p.deadline) continue;
    const left = p.clips - (p.done || 0);
    if (left <= 0) continue;
    const days = Math.max(1, diffDays(p.deadline, today()) + 1);
    const need = left / days;
    const pc = pace(p.id) || pace() || 0;
    if (diffDays(p.deadline, today()) < 0 || need > pc + 0.01) out.push({ p, left, days, need, pace: pc, overdue: diffDays(p.deadline, today()) < 0 });
  }
  return out.sort((a, b) => b.need - a.need);
}
const paidIn = (from, to) => S.money.filter(m => m.type === 'in' && m.status === 'paid' && m.date >= from && m.date <= to);
const pendingIn = () => S.money.filter(m => m.type === 'in' && m.status === 'pending');
const outIn = (from, to) => S.money.filter(m => m.type === 'out' && m.date >= from && m.date <= to);
const sum = (l, k = 'amount') => l.reduce((a, x) => a + (+x[k] || 0), 0);
const monthRange = ym => { const [y, m] = ym.split('-').map(Number); return [`${ym}-01`, ymd(new Date(y, m, 0))]; };

/* ภาษีเงินได้บุคคลธรรมดา (ประมาณการ) */
const BRACKETS = [[150000, 0], [300000, .05], [500000, .10], [750000, .15], [1000000, .20], [2000000, .25], [5000000, .30], [Infinity, .35]];
function thaiTax(net) {
  let tax = 0, prev = 0;
  for (const [cap, r] of BRACKETS) { if (net > prev) tax += (Math.min(net, cap) - prev) * r; prev = cap; }
  return Math.max(0, Math.round(tax));
}

/* ================= UI primitives ================= */
function toast(msg) { const box = $('#toast'), d = document.createElement('div'); d.textContent = msg; box.append(d); while (box.children.length > 2) box.firstElementChild.remove(); setTimeout(() => d.remove(), 2600); }
function sheet(title, html, onClose) {
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog"><div class="sh-head"><h2>${esc(title)}</h2><button class="icon-btn" data-x aria-label="ปิด"><svg class="ico" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>${html}</div>`;
  const close = () => { bg.remove(); onClose?.(); };
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-x]')) close(); });
  document.body.append(bg);
  setTimeout(() => $('[autofocus]', bg)?.focus(), 60);
  return { el: bg.firstElementChild, close };
}
function form(el) {
  const o = {};
  $$('[name]', el).forEach(i => { o[i.name] = i.type === 'checkbox' ? i.checked : i.type === 'number' ? (i.value === '' ? '' : +i.value) : i.value.trim(); });
  return o;
}
const ringSVG = (pct, color = '#fff', track = 'rgba(255,255,255,.22)') => {
  const r = 32, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct));
  return `<svg viewBox="0 0 76 76"><circle cx="38" cy="38" r="${r}" fill="none" stroke="${track}" stroke-width="8"/><circle cx="38" cy="38" r="${r}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${c * p} ${c}"/></svg>`;
};
const projOptions = sel => `<option value="">— ไม่ระบุ —</option>` + S.projects.filter(p => p.status !== 'done' || p.id === sel).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.client)}${p.title ? ' · ' + esc(p.title) : ''}</option>`).join('');

/* ================= render shell ================= */
const TABS = [['today', 'วันนี้'], ['jobs', 'งาน'], ['leads', 'โอกาส'], ['money', 'การเงิน'], ['me', 'ฉัน']];
function render() {
  $('#dock').innerHTML = TABS.map(([k, t]) => `<button class="${UI.tab === k ? 'on' : ''}" data-tab="${k}">${icon(k)}<span>${t}</span></button>`).join('');
  $$('#dock [data-tab]').forEach(b => b.onclick = () => { UI.tab = b.dataset.tab; render(); scrollTo(0, 0); });
  ({ today: vToday, jobs: vJobs, leads: vLeads, money: vMoney, me: vMe })[UI.tab]($('#view'));
}

/* ================= TODAY ================= */
function vToday(v) {
  const hr = new Date().getHours();
  const greet = hr < 11 ? 'อรุณสวัสดิ์' : hr < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
  const st = dayStats(UI.day);
  const dayTasks = S.tasks.filter(t => t.due === UI.day);
  const pct = dayTasks.length ? dayTasks.filter(t => t.done).length / dayTasks.length : 0;
  const start = addDays(today(), -((new Date().getDay() + 6) % 7));   // จันทร์ของสัปดาห์นี้
  const week = [...Array(7)].map((_, i) => addDays(start, i));
  const rk = risks();
  const d = new Date();

  v.innerHTML = `
  <header class="topbar"><div class="grow"><div class="sub">${DOW[d.getDay()]}. ${d.getDate()} ${MONF[d.getMonth()]} ${d.getFullYear() + 543}</div><h1>${greet}${S.profile.name ? ', ' + esc(S.profile.name) : ''}</h1></div></header>
  <main class="page">
    <section class="hello">
      <div><h2>${UI.day === today() ? 'งานของวันนี้' : 'งานวันที่ ' + thDate(UI.day)}</h2><p>${dayTasks.length ? `เสร็จแล้ว ${dayTasks.filter(t => t.done).length} จาก ${dayTasks.length} งาน` : 'ยังไม่มีงานในวันนี้ — กด + เพื่อเพิ่ม'}</p></div>
      <div class="ring">${ringSVG(pct)}<b>${Math.round(pct * 100)}%<small>สำเร็จ</small></b></div>
    </section>
    <div class="week">${week.map(w => `<div class="day ${w === UI.day ? 'on' : ''} ${w === today() ? 'today' : ''} ${S.tasks.some(t => t.due === w && !t.done) ? 'has' : ''}" data-day="${w}"><small>${DOW[parse(w).getDay()]}</small><b>${parse(w).getDate()}</b></div>`).join('')}</div>
    <div class="kpis">
      <div class="kpi due"><b>${st.due}</b><span>ครบวันนี้</span></div>
      <div class="kpi soon"><b>${st.soon}</b><span>ใน 3 วัน</span></div>
      <div class="kpi late"><b>${st.late}</b><span>เลยกำหนด</span></div>
      <div class="kpi done"><b>${st.done}</b><span>ทำเสร็จ</span></div>
    </div>
    ${!S.projects.length && !S.tasks.length && !S.money.length ? `<div class="card" style="margin-top:12px;text-align:center">
      <b style="font-size:1.1rem">ยินดีต้อนรับสู่ทันงาน 👋</b><p class="mute small" style="margin:6px 0 14px">เริ่มจากสร้างโปรเจกต์แรก แล้วแอปจะช่วยเตือนเดดไลน์ งานเสี่ยงส่งไม่ทัน และเงินที่ต้องตาม</p>
      <div class="grid2"><button class="btn primary" id="w-proj">+ โปรเจกต์แรก</button><button class="btn soft" id="w-demo">ลองข้อมูลตัวอย่าง</button></div></div>` : ''}
    ${UI.day === today() ? brief() : ''}
    ${rk.map(r => `<div class="risk" data-proj="${r.p.id}">${icon('alert')}<div class="grow"><b>${esc(r.p.client)} ${r.overdue ? 'เลยกำหนดส่งแล้ว' : 'อาจส่งไม่ทัน'}</b>
      <span>ค้าง ${r.left} คลิป เหลือ ${r.days} วัน · ต้องทำวันละ ${r.need.toFixed(1)} คลิป แต่ 2 สัปดาห์ล่าสุดทำได้วันละ ${r.pace.toFixed(1)}</span></div>${icon('chev')}</div>`).join('')}
    <div class="section-title"><h2>รายการที่ต้องทำ</h2><span class="mute small">เรียงตามเร่งด่วน</span><button class="link" data-addtask>+ เพิ่มงาน</button></div>
    <div id="tlist"></div>
  </main>`;
  $$('[data-day]', v).forEach(e => e.onclick = () => { UI.day = e.dataset.day; render(); });
  $$('[data-proj]', v).forEach(e => e.onclick = () => projectSheet(proj(e.dataset.proj)));
  $('[data-addtask]', v).onclick = () => taskSheet({ due: UI.day });
  $('#w-proj', v)?.addEventListener('click', () => projectForm({}));
  $('#w-demo', v)?.addEventListener('click', () => { seedDemo(); toast('ใส่ข้อมูลตัวอย่างแล้ว ลองกดดูได้เลย'); render(); });
  drawTaskList($('#tlist', v));
}

function brief() {
  const td = today();
  const dueToday = S.tasks.filter(t => !t.done && t.due === td);
  const delivers = dueToday.filter(t => t.kind === 'deliver').reduce((a, t) => a + (+t.clips || 1), 0);
  const revise = S.tasks.filter(t => !t.done && t.kind === 'revise');
  const review = S.projects.filter(p => p.status === 'review');
  const chase = pendingIn().filter(m => !m.dueDate || m.dueDate <= td);
  const items = [];
  if (delivers) items.push(['send', `วันนี้ต้องส่งงาน ${delivers} คลิป`]);
  if (dueToday.length) items.push(['cal', `ครบกำหนดวันนี้ ${dueToday.length} งาน`]);
  if (revise.length) items.push(['chat', `ลูกค้าขอแก้ ${revise.length} งาน: ${[...new Set(revise.map(t => projName(t.projectId) || t.title))].slice(0, 3).map(esc).join(', ')}`]);
  if (review.length) items.push(['clock', `รอลูกค้าตรวจ: ${review.map(p => esc(p.client)).join(', ')}`]);
  if (chase.length) items.push(['coin', `ควรตามเงิน ${chase.length} รายการ รวม ${baht(sum(chase))}: ${chase.slice(0, 3).map(m => esc(projName(m.projectId) || m.note || 'ไม่ระบุ')).join(', ')}`]);
  if (!items.length) items.push(['spark', 'วันนี้ไม่มีงานด่วน ใช้เวลาวางแผนหรือหางานใหม่ได้เลย']);
  return `<div class="brief"><h3>${icon('sun')} สรุปเช้านี้</h3><ul>${items.map(([i, t]) => `<li><i>${icon(i)}</i><span>${t}</span></li>`).join('')}</ul></div>`;
}

function drawTaskList(box) {
  const td = today(), sel = UI.day;
  let groups;
  if (sel === td) {
    const open = openTasks();
    groups = [
      ['late', 'เลยกำหนด', open.filter(t => t.due < td)],
      ['', 'วันนี้', S.tasks.filter(t => t.due === td)],
      ['', 'กำลังจะถึง (7 วัน)', open.filter(t => t.due > td && diffDays(t.due, td) <= 7)],
    ];
  } else groups = [['', relDay(sel), S.tasks.filter(t => t.due === sel)]];
  const prio = t => (t.done ? 10 : 0) + (3 - (+t.priority || 2)) + (t.kind === 'deliver' ? -0.5 : 0);
  box.innerHTML = groups.filter(g => g[2].length).map(([cls, label, list]) => `<div class="group-label ${cls}">${label} · ${list.length}</div>` +
    list.sort((a, b) => prio(a) - prio(b) || a.due.localeCompare(b.due)).map(taskRow).join('')).join('')
    || `<div class="empty">${icon('check')}ไม่มีงานค้าง เยี่ยมมาก!</div>`;
  bindTaskRows(box, () => render());
}
function taskRow(t) {
  const k = KIND[t.kind] || KIND.other, p = proj(t.projectId);
  const late = !t.done && t.due < today();
  return `<div class="task ${t.done ? 'done' : ''}" data-t="${t.id}">
    <button class="check ${t.done ? 'on' : ''}" data-done aria-label="ทำเสร็จ">${icon('check')}</button>
    <span class="t-kind" style="background:${k.c}"></span>
    <div class="grow" data-open style="cursor:pointer"><div class="t-title ellipsis">${esc(t.title || k.t)}</div>
      <div class="t-meta ellipsis">${p ? esc(p.client) + ' · ' : ''}${k.t}${t.clips && t.kind === 'deliver' ? ` ${t.clips} คลิป` : ''} · <span style="color:${late ? 'var(--bad)' : 'inherit'}">${relDay(t.due)}</span>${+t.priority === 3 ? ' · 🔥 ด่วน' : ''}</div></div>
    ${t.done ? '' : `<div class="t-actions"><button class="icon-btn" data-later title="เลื่อนวัน" aria-label="เลื่อนวัน" style="width:36px;height:36px">${icon('later')}</button></div>`}
  </div>`;
}
function bindTaskRows(box, after) {
  $$('[data-t]', box).forEach(row => {
    const t = S.tasks.find(x => x.id === row.dataset.t);
    $('[data-done]', row).onclick = () => { toggleTask(t); after(); };
    $('[data-open]', row).onclick = () => taskSheet(t);
    $('[data-later]', row)?.addEventListener('click', () => laterSheet(t, after));
  });
}
function toggleTask(t) {
  t.done = !t.done;
  t.doneAt = t.done ? today() : null;
  const p = proj(t.projectId);
  // งาน "ส่งงาน" ที่ผูกกับโปรเจกต์: นับคลิปที่ส่งแล้วให้อัตโนมัติ
  if (p && t.kind === 'deliver' && +t.clips) {
    const n = +t.clips * (t.done ? 1 : -1);
    p.done = Math.max(0, (p.done || 0) + n);
    S.progress.push({ projectId: p.id, date: today(), n });
    if (p.clips && p.done >= p.clips && t.done) toast(`🎉 ${p.client} ส่งครบ ${p.clips} คลิปแล้ว`);
  }
  if (t.done) toast('เสร็จไปอีกหนึ่งงาน 👏');
  save();
}
function laterSheet(t, after) {
  const m = sheet('เลื่อนวันทำงาน', `<p class="mute" style="margin-top:0">${esc(t.title)} · กำหนดเดิม ${thDate(t.due)}</p>
    <div class="quick">${[['พรุ่งนี้', 1], ['อีก 2 วัน', 2], ['อีก 3 วัน', 3], ['สัปดาห์หน้า', 7]].map(([l, n]) => `<button data-n="${n}"><b>${l}</b><span>${thDate(addDays(today(), n))}</span></button>`).join('')}</div>
    <label style="margin-top:14px">หรือเลือกวัน<input type="date" id="ld" value="${t.due}"></label><button class="btn primary block" id="lok">เลื่อนไปวันที่เลือก</button>`);
  const go = d => { t.due = d; save(); m.close(); toast('เลื่อนไป ' + thDate(d)); after(); };
  $$('[data-n]', m.el).forEach(b => b.onclick = () => go(addDays(today(), +b.dataset.n)));
  $('#lok', m.el).onclick = () => go($('#ld', m.el).value || t.due);
}

function taskSheet(t = {}) {
  const isNew = !t.id;
  const m = sheet(isNew ? 'เพิ่มงาน' : 'แก้ไขงาน', `<form id="tf">
    <label>ทำอะไร<input name="title" value="${esc(t.title)}" placeholder="เช่น ตัดต่อคลิปรีวิวเซรั่ม #2" ${isNew ? 'autofocus' : ''}></label>
    <label>ประเภท<div class="pills" id="kinds">${Object.entries(KIND).map(([k, o]) => `<button type="button" data-k="${k}" class="${(t.kind || 'edit') === k ? 'on' : ''}">${o.t}</button>`).join('')}</div></label>
    <div class="grid2"><label>ลูกค้า/โปรเจกต์<select name="projectId">${projOptions(t.projectId)}</select></label>
      <label>กำหนดวัน<input type="date" name="due" value="${t.due || today()}" required></label></div>
    <div class="grid2"><label>จำนวนคลิป (ถ้าเป็นงานส่ง)<input type="number" name="clips" min="0" value="${t.clips ?? ''}" placeholder="1"></label>
      <label>ความเร่งด่วน<select name="priority">${[[1, 'ปกติ'], [2, 'สำคัญ'], [3, '🔥 ด่วนมาก']].map(([v, l]) => `<option value="${v}" ${(+t.priority || 2) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label>โน้ต<textarea name="note" rows="2">${esc(t.note)}</textarea></label>
    <button class="btn primary block">${isNew ? 'เพิ่มงาน' : 'บันทึก'}</button>
    ${isNew ? '' : '<button type="button" class="btn danger block" id="tdel" style="margin-top:8px">ลบงานนี้</button>'}
  </form>`);
  let kind = t.kind || 'edit';
  $$('#kinds button', m.el).forEach(b => b.onclick = () => { kind = b.dataset.k; $$('#kinds button', m.el).forEach(x => x.classList.toggle('on', x === b)); });
  $('#tf', m.el).onsubmit = e => {
    e.preventDefault();
    const f = form(e.target);
    const p = proj(f.projectId);
    const obj = { ...t, ...f, kind, title: f.title || (KIND[kind].t + (p ? ' ' + p.client : '')), clips: f.clips === '' ? (kind === 'deliver' ? 1 : 0) : f.clips, priority: +f.priority };
    if (isNew) S.tasks.push({ ...obj, id: uid(), done: false, created: today() });
    else Object.assign(t, obj);
    save(); m.close(); toast(isNew ? 'เพิ่มงานแล้ว' : 'บันทึกแล้ว'); render();
  };
  $('#tdel', m.el)?.addEventListener('click', () => { if (confirm('ลบงานนี้?')) { S.tasks = S.tasks.filter(x => x.id !== t.id); save(); m.close(); render(); } });
}

/* ================= JOBS (projects) ================= */
function vJobs(v) {
  const F = [['open', 'กำลังทำ'], ['review', 'รอตรวจ/แก้'], ['done', 'ส่งครบแล้ว'], ['all', 'ทั้งหมด']];
  const list = S.projects.filter(p => UI.projFilter === 'all' ? true : UI.projFilter === 'open' ? ['active', 'paused'].includes(p.status) : UI.projFilter === 'review' ? ['review', 'revise'].includes(p.status) : p.status === 'done')
    .sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));
  const owed = p => sum(S.money.filter(m => m.projectId === p.id && m.type === 'in' && m.status === 'pending'));
  v.innerHTML = `<header class="topbar"><div class="grow"><div class="sub">${S.projects.filter(p => p.status !== 'done').length} โปรเจกต์ที่ยังไม่ปิด</div><h1>งานของฉัน</h1></div>
    <button class="icon-btn" id="newp" aria-label="เพิ่มโปรเจกต์">${icon('plus')}</button></header>
  <main class="page">
    <div class="filters">${F.map(([k, l]) => `<button class="chip ${UI.projFilter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    ${list.map(p => {
      const pct = p.clips ? Math.min(1, (p.done || 0) / p.clips) : 0, [st, cls] = PSTATUS[p.status] || PSTATUS.active;
      const dl = p.deadline ? diffDays(p.deadline, today()) : null;
      return `<div class="proj" data-p="${p.id}"><div class="head"><div class="avatar" style="background:${colorOf(p.client)}">${esc(p.client.trim().replace(/^[เแโใไ]/, '').charAt(0) || '?')}</div>
        <div class="grow"><b class="ellipsis" style="display:block">${esc(p.client)}</b><div class="small mute ellipsis">${esc(p.title || p.type || '')}</div></div><span class="tag ${cls}">${st}</span></div>
        ${p.clips ? `<div class="stats"><span>ส่งแล้ว ${p.done || 0}/${p.clips} คลิป</span><span style="color:${dl !== null && dl < 0 && p.status !== 'done' ? 'var(--bad)' : dl !== null && dl <= 3 && p.status !== 'done' ? '#b45309' : 'inherit'}">${p.deadline ? 'ส่ง ' + relDay(p.deadline) : ''}</span></div><div class="bar"><i style="width:${pct * 100}%"></i></div>` : `<div class="stats"><span>${p.deadline ? 'กำหนดส่ง ' + thDate(p.deadline) : ''}</span></div>`}
        <div class="stats" style="margin:8px 0 0"><span>ค่าจ้าง ${baht(projectFee(p))}</span>${owed(p) ? `<span class="tag warn">ค้างรับ ${baht(owed(p))}</span>` : ''}</div></div>`;
    }).join('') || `<div class="empty">${icon('jobs')}ยังไม่มีโปรเจกต์ในหมวดนี้<br><button class="btn soft" id="newp2" style="margin-top:12px">+ เพิ่มโปรเจกต์แรก</button></div>`}
  </main>`;
  $$('[data-f]', v).forEach(b => b.onclick = () => { UI.projFilter = b.dataset.f; render(); });
  $$('[data-p]', v).forEach(c => c.onclick = () => projectSheet(proj(c.dataset.p)));
  $('#newp', v).onclick = () => projectForm({});
  $('#newp2', v)?.addEventListener('click', () => projectForm({}));
}
const projectFee = p => p.feeType === 'per' ? (+p.rate || 0) * (+p.clips || 0) : (+p.fee || 0);

function projectForm(p) {
  const isNew = !p.id;
  const m = sheet(isNew ? 'โปรเจกต์ใหม่' : 'แก้ไขโปรเจกต์', `<form id="pf">
    <label>ลูกค้า / แบรนด์<input name="client" value="${esc(p.client)}" required placeholder="เช่น Glowy Skin" ${isNew ? 'autofocus' : ''}></label>
    <div class="grid2"><label>ชื่องาน<input name="title" value="${esc(p.title)}" placeholder="รีวิวเซรั่ม 10 คลิป"></label>
      <label>ประเภท<input name="type" value="${esc(p.type)}" list="ptypes" placeholder="TikTok / Reels"></label></div>
    <datalist id="ptypes"><option>TikTok</option><option>Reels</option><option>YouTube</option><option>ถ่ายภาพ</option><option>กราฟิก</option><option>เขียนคอนเทนต์</option></datalist>
    <div class="grid2"><label>จำนวนคลิป/ชิ้นงาน<input type="number" name="clips" min="0" value="${p.clips ?? ''}"></label><label>กำหนดส่งทั้งหมด<input type="date" name="deadline" value="${p.deadline || ''}"></label></div>
    <div class="grid2"><label>คิดค่าจ้างแบบ<select name="feeType"><option value="total">เหมาทั้งงาน</option><option value="per" ${p.feeType === 'per' ? 'selected' : ''}>ต่อคลิป</option></select></label>
      <label>จำนวนเงิน (บาท)<input type="number" name="amount" min="0" value="${p.feeType === 'per' ? p.rate ?? '' : p.fee ?? ''}"></label></div>
    <div class="grid2"><label>สถานะ<select name="status">${Object.entries(PSTATUS).map(([k, [l]]) => `<option value="${k}" ${(p.status || 'active') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>ส่งแล้ว (คลิป)<input type="number" name="done" min="0" value="${p.done ?? 0}"></label></div>
    <label>ผู้ติดต่อ / โน้ต<textarea name="note" rows="2">${esc(p.note)}</textarea></label>
    ${isNew ? '<label class="row" style="font-weight:500"><input type="checkbox" name="mkPay" checked> สร้างรายการ "ค้างรับ" ตามค่าจ้างให้อัตโนมัติ</label>' : ''}
    <button class="btn primary block">${isNew ? 'สร้างโปรเจกต์' : 'บันทึก'}</button>
  </form>`);
  $('#pf', m.el).onsubmit = e => {
    e.preventDefault();
    const f = form(e.target);
    const o = { client: f.client, title: f.title, type: f.type, clips: +f.clips || 0, deadline: f.deadline, feeType: f.feeType, status: f.status, done: +f.done || 0, note: f.note };
    if (f.feeType === 'per') { o.rate = +f.amount || 0; o.fee = 0; } else { o.fee = +f.amount || 0; o.rate = 0; }
    if (isNew) {
      const np = { ...o, id: uid(), created: today() };
      S.projects.push(np);
      if (f.mkPay && projectFee(np) > 0) S.money.push({ id: uid(), type: 'in', status: 'pending', amount: projectFee(np), date: today(), dueDate: np.deadline || '', projectId: np.id, category: 'ค่าจ้างงาน', note: np.title || 'ค่าจ้าง', wht: 0 });
      if (np.deadline) S.tasks.push({ id: uid(), title: `ส่งงานทั้งหมด ${np.client}`, kind: 'deliver', projectId: np.id, due: np.deadline, clips: 0, priority: 3, done: false, created: today() });
    } else {
      const delta = o.done - (p.done || 0);
      if (delta) S.progress.push({ projectId: p.id, date: today(), n: delta });
      Object.assign(p, o);
    }
    save(); m.close(); toast(isNew ? 'สร้างโปรเจกต์แล้ว' : 'บันทึกแล้ว'); render();
  };
}

function projectSheet(p) {
  if (!p) return;
  const tasks = S.tasks.filter(t => t.projectId === p.id).sort((a, b) => (a.done - b.done) || a.due.localeCompare(b.due));
  const pays = S.money.filter(mm => mm.projectId === p.id);
  const got = sum(pays.filter(x => x.type === 'in' && x.status === 'paid')), owe = sum(pays.filter(x => x.type === 'in' && x.status === 'pending'));
  const r = risks().find(x => x.p.id === p.id);
  const m = sheet(p.client, `
    <div class="row" style="margin-top:-6px;margin-bottom:12px"><span class="tag ${(PSTATUS[p.status] || PSTATUS.active)[1]}">${(PSTATUS[p.status] || PSTATUS.active)[0]}</span><span class="mute small">${esc(p.title || '')}</span></div>
    ${p.clips ? `<div class="card" style="box-shadow:none"><div class="row"><b class="grow">ความคืบหน้า ${p.done || 0}/${p.clips} คลิป</b>
      <button class="btn sm soft" id="minus">−1</button><button class="btn sm primary" id="plus1">+1 ส่งแล้ว</button></div>
      <div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, (p.done || 0) / p.clips * 100)}%"></i></div>
      ${r ? `<p class="small" style="color:#b45309;margin:10px 0 0">⚠️ ต้องทำวันละ ${r.need.toFixed(1)} คลิป (ตอนนี้ทำได้วันละ ${r.pace.toFixed(1)})</p>` : p.deadline && p.status !== 'done' ? `<p class="small mute" style="margin:10px 0 0">กำหนดส่ง ${thDate(p.deadline)} (${relDay(p.deadline)})</p>` : ''}</div>` : ''}
    <div class="kv"><span>ค่าจ้างทั้งหมด</span><b>${baht(projectFee(p))}</b></div>
    <div class="kv"><span>รับแล้ว</span><b style="color:#047857">${baht(got)}</b></div>
    <div class="kv"><span>ค้างรับ</span><b style="color:${owe ? '#b45309' : 'inherit'}">${baht(owe)}</b></div>
    <div class="row" style="margin:6px 0 4px"><button class="btn sm soft" id="addpay">+ บันทึกรับเงิน</button><button class="btn sm" id="edit">แก้ไขโปรเจกต์</button><button class="btn sm" id="setst">เปลี่ยนสถานะ</button></div>
    <div class="section-title" style="margin-top:16px"><h2>งานย่อย</h2><button class="link" id="addt">+ เพิ่ม</button></div>
    <div id="ptasks">${tasks.map(taskRow).join('') || '<div class="empty small">ยังไม่มีงานย่อย</div>'}</div>
    ${p.note ? `<p class="small mute">📝 ${esc(p.note)}</p>` : ''}
    <button class="btn danger block" id="pdel" style="margin-top:12px">ลบโปรเจกต์</button>`, () => render());
  const reopen = () => { m.close(); projectSheet(proj(p.id)); };
  bindTaskRows($('#ptasks', m.el), reopen);
  const bump = n => { const nd = Math.max(0, (p.done || 0) + n); S.progress.push({ projectId: p.id, date: today(), n: nd - (p.done || 0) }); p.done = nd; if (p.clips && nd >= p.clips && n > 0) toast(`🎉 ส่งครบ ${p.clips} คลิปแล้ว`); save(); reopen(); };
  $('#plus1', m.el)?.addEventListener('click', () => bump(1));
  $('#minus', m.el)?.addEventListener('click', () => bump(-1));
  $('#addpay', m.el).onclick = () => { m.close(); moneySheet({ type: 'in', projectId: p.id, amount: owe || '', status: 'paid' }); };
  $('#edit', m.el).onclick = () => { m.close(); projectForm(p); };
  $('#addt', m.el).onclick = () => { m.close(); taskSheet({ projectId: p.id, due: today() }); };
  $('#setst', m.el).onclick = () => {
    const s2 = sheet('สถานะโปรเจกต์', `<div class="quick">${Object.entries(PSTATUS).map(([k, [l]]) => `<button data-s="${k}"><b>${l}</b><span>${k === p.status ? 'สถานะปัจจุบัน' : ''}</span></button>`).join('')}</div>`);
    $$('[data-s]', s2.el).forEach(b => b.onclick = () => {
      p.status = b.dataset.s;
      if (p.status === 'review' && !S.tasks.some(t => t.projectId === p.id && t.kind === 'review' && !t.done)) S.tasks.push({ id: uid(), title: `รอ ${p.client} ตรวจงาน`, kind: 'review', projectId: p.id, due: addDays(today(), 2), priority: 1, done: false, created: today() });
      if (p.status === 'revise') S.tasks.push({ id: uid(), title: `แก้งานตามที่ ${p.client} ขอ`, kind: 'revise', projectId: p.id, due: today(), priority: 3, done: false, created: today() });
      save(); s2.close(); reopen();
    });
  };
  $('#pdel', m.el).onclick = () => {
    if (!confirm(`ลบโปรเจกต์ ${p.client}? งานย่อยจะถูกลบด้วย (รายการเงินยังอยู่)`)) return;
    S.projects = S.projects.filter(x => x.id !== p.id); S.tasks = S.tasks.filter(t => t.projectId !== p.id);
    S.money.forEach(x => { if (x.projectId === p.id) x.projectId = ''; });
    save(); m.close();
  };
}

/* ================= LEADS ================= */
function vLeads(v) {
  const won = S.leads.filter(l => l.stage === 'won').length, closed = S.leads.filter(l => ['won', 'lost'].includes(l.stage)).length;
  v.innerHTML = `<header class="topbar"><div class="grow"><div class="sub">${closed ? `ปิดงานได้ ${Math.round(won / closed * 100)}% ของดีลที่จบแล้ว` : 'ติดตามลูกค้าที่ติดต่อเข้ามา'}</div><h1>โอกาสงาน</h1></div>
    <button class="icon-btn" id="newl" aria-label="เพิ่มโอกาสงาน">${icon('plus')}</button></header>
  <main class="page" style="max-width:1100px">
    <div class="board">${STAGES.map(([k, l]) => {
      const ls = S.leads.filter(x => x.stage === k);
      return `<div class="col"><h3><span>${l}</span><span class="mute">${ls.length}${ls.length ? ' · ' + baht(sum(ls, 'budget')) : ''}</span></h3>
        ${ls.map(x => `<div class="lead" data-l="${x.id}"><b>${esc(x.name)}</b><div class="small mute">${esc(x.detail || '')}</div>
          <div class="row small" style="margin-top:6px;justify-content:space-between"><span class="tag">${baht(x.budget)}</span>${x.follow && k !== 'won' && k !== 'lost' ? `<span class="${x.follow < today() ? 'tag bad' : 'tag gray'}">ตาม ${relDay(x.follow)}</span>` : ''}</div></div>`).join('') || '<div class="empty small">—</div>'}</div>`;
    }).join('')}</div>
  </main>`;
  $('#newl', v).onclick = () => leadSheet({ stage: 'new' });
  $$('[data-l]', v).forEach(c => c.onclick = () => leadSheet(S.leads.find(x => x.id === c.dataset.l)));
}
function leadSheet(l) {
  const isNew = !l.id;
  const m = sheet(isNew ? 'โอกาสงานใหม่' : l.name, `<form id="lf">
    <label>ลูกค้า / แบรนด์<input name="name" value="${esc(l.name)}" required ${isNew ? 'autofocus' : ''}></label>
    <label>รายละเอียดที่คุย<input name="detail" value="${esc(l.detail)}" placeholder="เช่น รีวิวครีม 5 คลิป TikTok"></label>
    <div class="grid2"><label>งบประมาณ (บาท)<input type="number" name="budget" min="0" value="${l.budget ?? ''}"></label><label>วันที่ต้องตามต่อ<input type="date" name="follow" value="${l.follow || ''}"></label></div>
    <label>ขั้นตอน<div class="pills" id="stg">${STAGES.map(([k, t]) => `<button type="button" data-s="${k}" class="${l.stage === k ? 'on' : ''}">${t}</button>`).join('')}</div></label>
    <label>ช่องทางติดต่อ<input name="contact" value="${esc(l.contact)}" placeholder="LINE / IG / เบอร์โทร"></label>
    <button class="btn primary block">${isNew ? 'เพิ่ม' : 'บันทึก'}</button>
    ${!isNew && l.stage === 'won' && !l.projectId ? '<button type="button" class="btn soft block" id="mkproj" style="margin-top:8px">สร้างเป็นโปรเจกต์</button>' : ''}
    ${isNew ? '' : '<button type="button" class="btn danger block" id="ldel" style="margin-top:8px">ลบ</button>'}
  </form>`);
  let stage = l.stage || 'new';
  $$('#stg button', m.el).forEach(b => b.onclick = () => { stage = b.dataset.s; $$('#stg button', m.el).forEach(x => x.classList.toggle('on', x === b)); });
  $('#lf', m.el).onsubmit = e => {
    e.preventDefault();
    const f = form(e.target);
    const wasWon = l.stage === 'won';
    if (isNew) S.leads.push({ ...f, budget: +f.budget || 0, stage, id: uid(), created: today() });
    else Object.assign(l, f, { budget: +f.budget || 0, stage });
    if (f.follow && stage !== 'won' && stage !== 'lost') {
      const lead = isNew ? S.leads[S.leads.length - 1] : l;
      if (!S.tasks.some(t => t.leadId === lead.id && !t.done)) S.tasks.push({ id: uid(), leadId: lead.id, title: `ตามลูกค้า ${f.name}`, kind: 'other', due: f.follow, priority: 2, done: false, created: today() });
    }
    save(); m.close(); render();
    if (stage === 'won' && !wasWon) { toast('ยินดีด้วย ได้งานแล้ว 🎉'); const lead = isNew ? S.leads[S.leads.length - 1] : l; convertLead(lead); }
  };
  $('#mkproj', m.el)?.addEventListener('click', () => { m.close(); convertLead(l); });
  $('#ldel', m.el)?.addEventListener('click', () => { if (confirm('ลบโอกาสงานนี้?')) { S.leads = S.leads.filter(x => x.id !== l.id); save(); m.close(); render(); } });
}
function convertLead(l) {
  const before = S.projects.length;
  projectForm({ client: l.name, title: l.detail, fee: l.budget, feeType: 'total', note: l.contact });
  const obs = new MutationObserver(() => { if (S.projects.length > before) { l.projectId = S.projects[S.projects.length - 1].id; save(); obs.disconnect(); } else if (!$('.sheet-bg')) obs.disconnect(); });
  obs.observe(document.body, { childList: true });
}

/* ================= MONEY ================= */
function vMoney(v) {
  const T = [['sum', 'สรุป'], ['list', 'รายการ'], ['owed', 'ค้างรับ'], ['tax', 'ภาษี']];
  v.innerHTML = `<header class="topbar"><div class="grow"><div class="sub">รายรับ รายจ่าย และภาษี</div><h1>การเงิน</h1></div></header>
  <main class="page"><div class="seg" style="margin-bottom:14px">${T.map(([k, l]) => `<button class="${UI.moneyTab === k ? 'on' : ''}" data-m="${k}">${l}</button>`).join('')}</div><div id="mv"></div></main>`;
  $$('[data-m]', v).forEach(b => b.onclick = () => { UI.moneyTab = b.dataset.m; render(); });
  ({ sum: mSummary, list: mList, owed: mOwed, tax: mTax })[UI.moneyTab]($('#mv', v));
}
function monthNav(box, cb) {
  const [y, mo] = UI.month.split('-').map(Number);
  box.insertAdjacentHTML('afterbegin', `<div class="month-nav"><button class="icon-btn" data-mv="-1" aria-label="เดือนก่อน">${icon('left')}</button><b>${MONF[mo - 1]} ${y + 543}</b><button class="icon-btn" data-mv="1" aria-label="เดือนถัดไป">${icon('chev')}</button></div>`);
  $$('[data-mv]', box).forEach(b => b.onclick = () => { const d = new Date(y, mo - 1 + +b.dataset.mv, 1); UI.month = `${d.getFullYear()}-${z(d.getMonth() + 1)}`; cb(); });
}
function mSummary(box) {
  const [f, t] = monthRange(UI.month);
  const inc = sum(paidIn(f, t)), exp = sum(outIn(f, t)), owed = sum(pendingIn());
  const [y, mo] = UI.month.split('-').map(Number);
  const prev = monthRange(`${new Date(y, mo - 2, 1).getFullYear()}-${z(new Date(y, mo - 2, 1).getMonth() + 1)}`);
  const pinc = sum(paidIn(...prev)), ch = pinc ? (inc - pinc) / pinc * 100 : null;
  const goal = +S.profile.goal || 0;
  const isCur = UI.month === today().slice(0, 7);
  const daysLeft = isCur ? diffDays(t, today()) + 1 : 0;
  // กราฟ 6 เดือน
  const months = [...Array(6)].map((_, i) => { const d = new Date(y, mo - 6 + i, 1); return `${d.getFullYear()}-${z(d.getMonth() + 1)}`; });
  const data = months.map(ym => { const r = monthRange(ym); return { ym, i: sum(paidIn(...r)), o: sum(outIn(...r)) }; });
  const max = Math.max(1, ...data.flatMap(d => [d.i, d.o]));
  const W = 320, H = 150, bw = 16, gap = W / 6;
  const bars = data.map((d, k) => { const x = k * gap + gap / 2; const hi = d.i / max * (H - 30), ho = d.o / max * (H - 30);
    return `<rect x="${x - bw - 1}" y="${H - 20 - hi}" width="${bw}" height="${hi}" rx="4" fill="url(#g1)"/><rect x="${x + 1}" y="${H - 20 - ho}" width="${bw}" height="${ho}" rx="4" fill="#cbd8ef"/>
      <text x="${x}" y="${H - 4}" text-anchor="middle" font-size="11" fill="${d.ym === UI.month ? '#2563eb' : '#7a87a6'}" font-weight="${d.ym === UI.month ? 700 : 500}">${MON[+d.ym.slice(5) - 1]}</text>`; }).join('');
  const cats = {}; outIn(f, t).forEach(x => cats[x.category || 'อื่น ๆ'] = (cats[x.category || 'อื่น ๆ'] || 0) + +x.amount);
  box.innerHTML = '';
  monthNav(box, () => mSummary(box));
  box.insertAdjacentHTML('beforeend', `
    <div class="hero"><div class="lbl">รายได้ที่รับแล้วเดือนนี้</div><div class="big num">${baht(inc)}</div>
      ${ch !== null ? `<span class="trend">${icon(ch >= 0 ? 'trend' : 'out')} ${ch >= 0 ? '+' : ''}${ch.toFixed(0)}% จากเดือนก่อน</span>` : '<span class="trend">เริ่มเก็บสถิติเดือนนี้</span>'}
      <div class="acts"><button class="in" data-add="in">${icon('in')} รับเงิน</button><button class="out" data-add="out">${icon('out')} จ่ายเงิน</button></div></div>
    <div class="tiles">
      <div class="tile"><div class="lab"><i style="background:var(--ok50);color:#047857">${icon('in')}</i>รับแล้ว</div><b class="num">${baht(inc)}</b></div>
      <div class="tile" data-go="owed" style="cursor:pointer"><div class="lab"><i style="background:var(--warn50);color:#b45309">${icon('clock')}</i>ค้างรับทั้งหมด</div><b class="num">${baht(owed)}</b></div>
      <div class="tile"><div class="lab"><i style="background:var(--b50);color:var(--blue)">${icon('out')}</i>รายจ่าย</div><b class="num">${baht(exp)}</b></div>
      <div class="tile"><div class="lab"><i style="background:var(--violet50);color:var(--violet)">${icon('trend')}</i>กำไรก่อนภาษี</div><b class="num" style="color:${inc - exp < 0 ? 'var(--bad)' : 'var(--navy)'}">${baht(inc - exp)}</b></div>
    </div>
    <div class="card goal">${goal ? `<div class="ring">${ringSVG(inc / goal, '#2563eb', '#e4ecfb')}<b>${Math.min(999, Math.round(inc / goal * 100))}%</b></div>
      <div class="grow"><b>เป้า ${baht(goal)} / เดือน</b><div class="small mute">${inc >= goal ? 'ถึงเป้าแล้ว เก่งมาก! 🎉' : `ขาดอีก ${baht(goal - inc)}${isCur && daysLeft > 0 ? ` · ต้องได้วันละ ${baht(Math.ceil((goal - inc) / daysLeft))}` : ''}`}</div></div>`
      : `<i style="width:46px;height:46px;border-radius:14px;display:grid;place-items:center;background:var(--b50);color:var(--blue)">${icon('target')}</i><div class="grow"><b>ตั้งเป้ารายได้ต่อเดือน</b><div class="small mute">ระบบจะคำนวณว่าต้องหาเพิ่มอีกเท่าไรและวันละเท่าไร</div></div>`}
      <button class="btn sm soft" id="setgoal">${goal ? 'แก้' : 'ตั้งเป้า'}</button></div>
    <div class="card" style="margin-top:12px"><div class="row" style="margin-bottom:6px"><b class="grow">6 เดือนล่าสุด</b><span class="small mute"><span style="color:#2563eb">■</span> รายรับ <span style="color:#cbd8ef">■</span> รายจ่าย</span></div>
      <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs>${bars}</svg></div>
    ${Object.keys(cats).length ? `<div class="card" style="margin-top:12px"><b>รายจ่ายแยกหมวด</b>${Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([c, a]) => `<div style="margin-top:10px"><div class="kv" style="padding:0 0 4px"><span>${esc(c)}</span><b>${baht(a)}</b></div><div class="bar"><i style="width:${a / exp * 100}%"></i></div></div>`).join('')}</div>` : ''}`);
  $$('[data-add]', box).forEach(b => b.onclick = () => moneySheet({ type: b.dataset.add, status: 'paid' }));
  $('[data-go]', box).onclick = () => { UI.moneyTab = 'owed'; render(); };
  $('#setgoal', box).onclick = () => goalSheet();
}
function goalSheet() {
  const m = sheet('เป้ารายได้ต่อเดือน', `<label>เป้าหมาย (บาท)<input type="number" id="gv" min="0" value="${S.profile.goal || ''}" autofocus placeholder="เช่น 30000"></label><button class="btn primary block" id="gok">บันทึก</button>`);
  $('#gok', m.el).onclick = () => { S.profile.goal = +$('#gv', m.el).value || 0; save(); m.close(); render(); };
}
function txRow(x) {
  const isIn = x.type === 'in', p = proj(x.projectId);
  return `<div class="tx" data-x="${x.id}" style="cursor:pointer"><div class="ic" style="background:${isIn ? 'var(--ok50)' : 'var(--b50)'};color:${isIn ? '#047857' : 'var(--blue)'}">${icon(isIn ? 'in' : 'out')}</div>
    <div class="grow"><b class="ellipsis" style="display:block">${esc(p ? p.client : x.note || x.category)}</b><div class="small mute ellipsis">${esc(x.category || '')}${x.note && p ? ' · ' + esc(x.note) : ''} · ${thDate(x.status === 'pending' ? x.dueDate || x.date : x.date)}${+x.wht ? ` · หัก ณ ที่จ่าย ${baht(x.wht)}` : ''}</div></div>
    <div class="amt ${isIn ? 'in' : 'out'} num">${isIn ? '+' : '−'}${baht(x.amount)}${x.status === 'pending' ? '<div><span class="tag warn">ค้างรับ</span></div>' : ''}</div></div>`;
}
function mList(box) {
  const [f, t] = monthRange(UI.month);
  const list = S.money.filter(x => x.status !== 'pending' && x.date >= f && x.date <= t).sort((a, b) => b.date.localeCompare(a.date));
  box.innerHTML = '';
  monthNav(box, () => mList(box));
  box.insertAdjacentHTML('beforeend', `<div class="card">${list.map(txRow).join('') || `<div class="empty">${icon('money')}ยังไม่มีรายการในเดือนนี้</div>`}</div>
    <div class="row" style="margin-top:12px"><button class="btn soft grow" data-add="in">+ รายรับ</button><button class="btn grow" data-add="out">+ รายจ่าย</button></div>`);
  $$('[data-x]', box).forEach(r => r.onclick = () => moneySheet(S.money.find(x => x.id === r.dataset.x)));
  $$('[data-add]', box).forEach(b => b.onclick = () => moneySheet({ type: b.dataset.add, status: 'paid' }));
}
function mOwed(box) {
  const list = pendingIn().sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  const late = list.filter(x => x.dueDate && x.dueDate < today());
  box.innerHTML = `<div class="hero" style="padding:18px"><div class="lbl">เงินที่ลูกค้ายังไม่จ่าย</div><div class="big num" style="margin-bottom:4px">${baht(sum(list))}</div>
      <span class="trend">${list.length} รายการ${late.length ? ` · เลยกำหนด ${late.length} รายการ (${baht(sum(late))})` : ''}</span></div>
    <div class="card" style="margin-top:12px">${list.map(x => txRow(x).replace('</div></div>', `</div><button class="btn sm primary" data-paid="${x.id}" style="margin-top:6px">รับแล้ว</button></div>`)).join('') || `<div class="empty">${icon('coin')}ไม่มีเงินค้างรับ</div>`}</div>
    <button class="btn soft block" style="margin-top:12px" id="addow">+ เพิ่มรายการค้างรับ</button>`;
  $$('[data-x]', box).forEach(r => r.onclick = e => { if (e.target.closest('[data-paid]')) return; moneySheet(S.money.find(x => x.id === r.dataset.x)); });
  $$('[data-paid]', box).forEach(b => b.onclick = () => { const x = S.money.find(y => y.id === b.dataset.paid); moneySheet({ ...x, status: 'paid', date: today(), _markPaid: true }); });
  $('#addow', box).onclick = () => moneySheet({ type: 'in', status: 'pending' });
}
function moneySheet(x) {
  const isNew = !x.id || x._markPaid;
  const isIn = x.type === 'in';
  const cats = isIn ? CAT_IN : CAT_OUT;
  const m = sheet(x._markPaid ? 'บันทึกรับเงิน' : !x.id ? (isIn ? 'รายรับ' : 'รายจ่าย') : 'แก้ไขรายการ', `<form id="mf">
    <label>จำนวนเงิน (บาท)<input type="number" name="amount" min="0" step="0.01" value="${x.amount ?? ''}" required autofocus style="font-size:1.4rem;font-weight:700"></label>
    ${isIn ? `<label>สถานะ<div class="pills" id="mst"><button type="button" data-s="paid" class="${x.status !== 'pending' ? 'on' : ''}">รับเงินแล้ว</button><button type="button" data-s="pending" class="${x.status === 'pending' ? 'on' : ''}">ยังไม่ได้รับ (ค้างรับ)</button></div></label>` : ''}
    <div class="grid2"><label>วันที่<input type="date" name="date" value="${x.date || today()}"></label>
      ${isIn ? `<label>นัดจ่ายวันที่<input type="date" name="dueDate" value="${x.dueDate || ''}"></label>` : `<label>หมวด<select name="category">${cats.map(c => `<option ${x.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`}</div>
    ${isIn ? `<div class="grid2"><label>หมวด<select name="category">${cats.map(c => `<option ${x.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label>ภาษีหัก ณ ที่จ่าย<select name="whtRate"><option value="0">ไม่มี</option><option value="3" ${+x.whtRate === 3 ? 'selected' : ''}>3%</option><option value="2" ${+x.whtRate === 2 ? 'selected' : ''}>2%</option><option value="1" ${+x.whtRate === 1 ? 'selected' : ''}>1%</option><option value="5" ${+x.whtRate === 5 ? 'selected' : ''}>5%</option></select></label></div>` : ''}
    <label>ลูกค้า/โปรเจกต์<select name="projectId">${projOptions(x.projectId)}</select></label>
    <label>โน้ต<input name="note" value="${esc(x.note)}" placeholder="${isIn ? 'เช่น งวดที่ 1' : 'เช่น ซื้อไมค์'}"></label>
    <button class="btn primary block">บันทึก</button>
    ${x.id && !x._markPaid ? '<button type="button" class="btn danger block" id="mdel" style="margin-top:8px">ลบรายการ</button>' : ''}
  </form>`);
  let status = x.status || 'paid';
  $$('#mst button', m.el).forEach(b => b.onclick = () => { status = b.dataset.s; $$('#mst button', m.el).forEach(y => y.classList.toggle('on', y === b)); });
  $('#mf', m.el).onsubmit = e => {
    e.preventDefault();
    const f = form(e.target);
    const amount = +f.amount || 0, whtRate = +f.whtRate || 0;
    const o = { type: x.type, amount, date: f.date || today(), dueDate: f.dueDate || '', category: f.category, projectId: f.projectId, note: f.note, status: isIn ? status : 'paid', whtRate, wht: Math.round(amount * whtRate) / 100 };
    if (x._markPaid) {
      // รับเงินจากรายการค้างรับ: รับบางส่วนได้ ส่วนที่เหลือยังค้างอยู่
      const orig = S.money.find(y => y.id === x.id);
      if (amount < orig.amount) { orig.amount = Math.round((orig.amount - amount) * 100) / 100; S.money.push({ ...o, id: uid(), status: 'paid' }); toast(`รับแล้ว ${baht(amount)} · ยังค้าง ${baht(orig.amount)}`); }
      else { Object.assign(orig, o, { status: 'paid' }); toast('บันทึกรับเงินแล้ว 💰'); }
      S.tasks.filter(t => t.kind === 'payment' && t.projectId === o.projectId && !t.done && !pendingIn().some(p => p.projectId === o.projectId)).forEach(t => { t.done = true; t.doneAt = today(); });
    } else if (!x.id) { S.money.push({ ...o, id: uid() }); toast('บันทึกแล้ว'); }
    else Object.assign(S.money.find(y => y.id === x.id), o);
    if (o.status === 'pending' && o.dueDate && !x.id) S.tasks.push({ id: uid(), title: `ตามเงิน ${projName(o.projectId) || o.note || ''} ${baht(amount)}`.trim(), kind: 'payment', projectId: o.projectId, due: o.dueDate, priority: 2, done: false, created: today() });
    save(); m.close(); render();
  };
  $('#mdel', m.el)?.addEventListener('click', () => { if (confirm('ลบรายการนี้?')) { S.money = S.money.filter(y => y.id !== x.id); save(); m.close(); render(); } });
}
function mTax(box) {
  const y = UI.taxYear, f = `${y}-01-01`, t = `${y}-12-31`;
  const inc = sum(paidIn(f, t)), wht = sum(paidIn(f, t), 'wht'), realExp = sum(outIn(f, t));
  const type = S.profile.taxType;
  const deduct = type === '40(2)' ? Math.min(inc * .5, 100000) : type === '40(8)' ? inc * .6 : realExp;
  const allowance = 60000 + (+S.profile.extraDeduct || 0);
  const net = Math.max(0, inc - deduct - allowance);
  const tax = thaiTax(net);
  const remain = tax - wht;
  box.innerHTML = `<div class="month-nav"><button class="icon-btn" data-y="-1">${icon('left')}</button><b>ปีภาษี ${y + 543}</b><button class="icon-btn" data-y="1">${icon('chev')}</button></div>
    <div class="hero"><div class="lbl">${remain >= 0 ? 'ประมาณการภาษีที่ต้องจ่ายเพิ่ม' : 'ประมาณการภาษีที่จะได้คืน'}</div><div class="big num">${baht(Math.abs(remain))}</div>
      <span class="trend">ภาษีทั้งปี ${baht(tax)} · ถูกหัก ณ ที่จ่ายแล้ว ${baht(wht)}</span></div>
    <div class="card" style="margin-top:12px"><label style="margin-bottom:6px">ประเภทเงินได้ / วิธีหักค่าใช้จ่าย<div class="pills" id="tt">
      ${[['40(2)', 'ฟรีแลนซ์รับจ้าง 40(2) หักเหมา 50%'], ['40(8)', 'ครีเอเตอร์/อินฟลู 40(8) หักเหมา 60%'], ['real', 'หักตามจริง']].map(([k, l]) => `<button type="button" data-t="${k}" class="${type === k ? 'on' : ''}">${l}</button>`).join('')}</div></label>
      <div class="taxrow"><span>เงินได้ทั้งปี (รับแล้ว)</span><b class="num">${baht(inc)}</b></div>
      <div class="taxrow"><span>หักค่าใช้จ่าย${type === '40(2)' ? ' (50% ไม่เกิน 100,000)' : type === '40(8)' ? ' (60%)' : ' (ตามจริงที่บันทึก)'}</span><b class="num">−${baht(deduct)}</b></div>
      <div class="taxrow"><span>ลดหย่อนส่วนตัว 60,000${+S.profile.extraDeduct ? ' + ลดหย่อนอื่น' : ''}</span><b class="num">−${baht(allowance)}</b></div>
      <div class="taxrow"><span>เงินได้สุทธิ</span><b class="num">${baht(net)}</b></div>
      <div class="taxrow"><span>ภาษีตามขั้นบันได</span><b class="num">${baht(tax)}</b></div>
      <div class="taxrow"><span>ภาษีหัก ณ ที่จ่ายที่ถูกหักไว้</span><b class="num">−${baht(wht)}</b></div>
      <div class="taxrow total"><span>${remain >= 0 ? 'ต้องจ่ายเพิ่ม' : 'ขอคืนได้'}</span><span class="num">${baht(Math.abs(remain))}</span></div>
      <label style="margin:12px 0 0">ลดหย่อนอื่น ๆ รวม (ประกันสังคม, ประกันชีวิต, กองทุน ฯลฯ)<input type="number" id="xd" min="0" value="${S.profile.extraDeduct || ''}" placeholder="0"></label></div>
    <p class="small mute" style="margin:12px 4px">เป็นการประมาณการเบื้องต้นจากรายการที่บันทึกในแอปเท่านั้น ยังไม่รวมเงินได้ประเภทอื่นและเงื่อนไขพิเศษ ควรตรวจสอบกับกรมสรรพากรหรือนักบัญชีก่อนยื่นภาษีจริง (ภ.ง.ด.90 ยื่นภายใน 31 มี.ค. ของปีถัดไป)</p>`;
  $$('[data-y]', box).forEach(b => b.onclick = () => { UI.taxYear += +b.dataset.y; mTax(box); });
  $$('#tt [data-t]', box).forEach(b => b.onclick = () => { S.profile.taxType = b.dataset.t; save(); mTax(box); });
  $('#xd', box).onchange = e => { S.profile.extraDeduct = +e.target.value || 0; save(); mTax(box); };
}

/* ================= ME ================= */
function vMe(v) {
  const n = { p: S.projects.length, t: S.tasks.length, m: S.money.length, l: S.leads.length };
  v.innerHTML = `<header class="topbar"><div class="grow"><div class="sub">ตั้งค่าและข้อมูล</div><h1>ฉัน</h1></div></header>
  <main class="page">
    <div class="card"><form id="mef">
      <label>ชื่อที่ให้แอปเรียก<input name="name" value="${esc(S.profile.name)}" placeholder="เช่น แบม"></label>
      <label>เป้ารายได้ต่อเดือน (บาท)<input type="number" name="goal" min="0" value="${S.profile.goal || ''}"></label>
      <button class="btn primary block">บันทึก</button></form></div>
    <div class="section-title"><h2>ข้อมูลในเครื่องนี้</h2></div>
    <div class="card"><div class="kv"><span>โปรเจกต์</span><b>${n.p}</b></div><div class="kv"><span>งานย่อย</span><b>${n.t}</b></div><div class="kv"><span>รายการเงิน</span><b>${n.m}</b></div><div class="kv"><span>โอกาสงาน</span><b>${n.l}</b></div>
      <p class="small mute">ข้อมูลเก็บในเบราว์เซอร์ของเครื่องนี้เท่านั้น ควรกด "สำรองข้อมูล" เก็บไว้เป็นระยะ และใช้ไฟล์นั้นย้ายไปเครื่องอื่นได้</p>
      <div class="grid2"><button class="btn soft" id="bk">${icon('dl')} สำรองข้อมูล</button><label class="btn" style="margin:0">${icon('ul')} นำเข้าไฟล์<input type="file" id="rs" accept="application/json,.json" hidden></label></div></div>
    <div class="section-title"><h2>อื่น ๆ</h2></div>
    <div class="card"><button class="btn block soft" id="demo">${icon('spark')} ใส่ข้อมูลตัวอย่าง (ลองเล่น)</button>
      <button class="btn block danger" id="wipe" style="margin-top:8px">${icon('trash')} ล้างข้อมูลทั้งหมด</button>
      <p class="small mute" style="margin-bottom:0">ติดตั้งเป็นแอป: เปิดเมนูเบราว์เซอร์แล้วเลือก "เพิ่มลงหน้าจอหลัก"</p></div>
  </main>`;
  $('#mef', v).onsubmit = e => { e.preventDefault(); const f = form(e.target); S.profile.name = f.name; S.profile.goal = +f.goal || 0; save(); toast('บันทึกแล้ว'); render(); };
  $('#bk', v).onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }));
    a.download = `tanngan-backup-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('#rs', v).onchange = async e => {
    try {
      const d = JSON.parse(await e.target.files[0].text());
      if (!d || !Array.isArray(d.projects) || !Array.isArray(d.tasks)) throw new Error();
      if (!confirm('นำเข้าข้อมูลจากไฟล์นี้? ข้อมูลปัจจุบันในเครื่องจะถูกแทนที่')) return;
      S = Object.assign(blank(), d); save(); toast('นำเข้าข้อมูลแล้ว'); render();
    } catch { toast('ไฟล์ไม่ถูกต้อง'); }
  };
  $('#demo', v).onclick = () => { if (!S.projects.length || confirm('เพิ่มข้อมูลตัวอย่างต่อจากข้อมูลเดิม?')) { seedDemo(); toast('ใส่ข้อมูลตัวอย่างแล้ว'); UI.tab = 'today'; render(); } };
  $('#wipe', v).onclick = () => { if (confirm('ล้างข้อมูลทั้งหมดในเครื่องนี้? กู้คืนไม่ได้ถ้าไม่ได้สำรองไว้')) { S = blank(); save(); render(); } };
}

/* ================= quick add (FAB) ================= */
function quickAdd() {
  const m = sheet('เพิ่มอะไรดี', `<div class="quick">
    <button data-q="task"><i style="background:var(--b50);color:var(--blue)">${icon('check')}</i><b>งานที่ต้องทำ</b><span>ตัดต่อ ส่งงาน แก้ไข</span></button>
    <button data-q="proj"><i style="background:var(--violet50);color:var(--violet)">${icon('jobs')}</i><b>โปรเจกต์ใหม่</b><span>ลูกค้า จำนวนคลิป ค่าจ้าง</span></button>
    <button data-q="in"><i style="background:var(--ok50);color:#047857">${icon('in')}</i><b>รับเงิน</b><span>บันทึกรายรับ / ค้างรับ</span></button>
    <button data-q="out"><i style="background:#eef1f7;color:var(--ink2)">${icon('out')}</i><b>จ่ายเงิน</b><span>ค่าอุปกรณ์ ค่าเดินทาง</span></button>
    <button data-q="lead" style="grid-column:1/-1"><i style="background:var(--warn50);color:#b45309">${icon('leads')}</i><b>โอกาสงาน</b><span>ลูกค้าทักมาถามราคา ติดตามจนปิดดีล</span></button></div>`);
  $$('[data-q]', m.el).forEach(b => b.onclick = () => {
    m.close();
    ({ task: () => taskSheet({ due: UI.day }), proj: () => projectForm({}), in: () => moneySheet({ type: 'in', status: 'paid' }), out: () => moneySheet({ type: 'out', status: 'paid' }), lead: () => leadSheet({ stage: 'new' }) })[b.dataset.q]();
  });
}

/* ================= demo data ================= */
function seedDemo() {
  const td = today(), d = n => addDays(td, n);
  const P = (o) => { const p = { id: uid(), created: d(-20), done: 0, status: 'active', feeType: 'total', ...o }; S.projects.push(p); return p; };
  const a = P({ client: 'Glowy Skin', title: 'รีวิวเซรั่ม TikTok', type: 'TikTok', clips: 50, done: 12, deadline: d(9), feeType: 'per', rate: 1200 });
  const b = P({ client: 'บ้านขนมป้าแดง', title: 'คลิปเปิดร้าน 3 คลิป', type: 'Reels', clips: 3, done: 2, deadline: d(1), fee: 6000, status: 'revise' });
  const c = P({ client: 'FitLab', title: 'Reels ออกกำลังกาย', type: 'Reels', clips: 8, done: 8, deadline: d(-2), fee: 9600, status: 'review' });
  P({ client: 'Moka Café', title: 'ถ่ายภาพเมนูใหม่', type: 'ถ่ายภาพ', clips: 0, deadline: d(14), fee: 4500 });
  const T = o => S.tasks.push({ id: uid(), done: false, priority: 2, created: d(-3), ...o });
  T({ title: 'ส่งคลิปรีวิวเซรั่ม #13–14', kind: 'deliver', projectId: a.id, due: td, clips: 2, priority: 3 });
  T({ title: 'ตัดต่อคลิป #15', kind: 'edit', projectId: a.id, due: td });
  T({ title: 'แก้เสียงพากย์คลิป 3', kind: 'revise', projectId: b.id, due: td, priority: 3 });
  T({ title: 'ตามค่าจ้าง FitLab', kind: 'payment', projectId: c.id, due: td });
  T({ title: 'ถ่ายคลิป #16–18', kind: 'shoot', projectId: a.id, due: d(1) });
  T({ title: 'ส่งไฟล์ภาพ Moka Café', kind: 'deliver', due: d(-1), priority: 3 });
  T({ title: 'วางคอนเทนต์สัปดาห์หน้า', kind: 'other', due: d(3), priority: 1 });
  S.tasks.push({ id: uid(), title: 'ตัดต่อคลิป #12', kind: 'edit', projectId: a.id, due: td, done: true, doneAt: td, priority: 2 });
  for (let i = 1; i <= 12; i++) S.progress.push({ projectId: a.id, date: d(-i), n: i % 2 ? 1 : 0 });
  const M = o => S.money.push({ id: uid(), wht: 0, whtRate: 0, category: 'ค่าจ้างงาน', status: 'paid', ...o });
  const ym = td.slice(0, 8);
  M({ type: 'in', amount: 3000, date: ym + '02', projectId: b.id, note: 'มัดจำ 50%' });
  M({ type: 'in', amount: 14400, date: ym + '05', projectId: a.id, note: 'งวด 1 (12 คลิป)', whtRate: 3, wht: 432 });
  M({ type: 'in', amount: 2500, date: ym + '08', category: 'Affiliate', note: 'TikTok Shop' });
  M({ type: 'in', amount: 3000, status: 'pending', date: d(-5), dueDate: d(2), projectId: b.id, note: 'ส่วนที่เหลือ' });
  M({ type: 'in', amount: 9600, status: 'pending', date: d(-2), dueDate: d(-1), projectId: c.id, note: 'ค่าจ้างทั้งงาน' });
  M({ type: 'in', amount: 45600, status: 'pending', date: d(-20), dueDate: d(9), projectId: a.id, note: 'คลิปที่เหลือ' });
  M({ type: 'out', amount: 1890, date: ym + '03', category: 'อุปกรณ์', note: 'ไมค์ไร้สาย' });
  M({ type: 'out', amount: 459, date: ym + '01', category: 'ซอฟต์แวร์/แอป', note: 'CapCut Pro' });
  M({ type: 'out', amount: 320, date: ym + '06', category: 'เดินทาง', note: 'Grab ไปถ่ายงาน' });
  for (let k = 1; k <= 5; k++) { const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - k); const ymk = ymd(dt).slice(0, 8);
    M({ type: 'in', amount: [21000, 17500, 25800, 12000, 19900][k - 1], date: ymk + '15', note: 'รวมรายได้', whtRate: 3, wht: Math.round([21000, 17500, 25800, 12000, 19900][k - 1] * .03) });
    M({ type: 'out', amount: [3200, 1800, 4100, 950, 2600][k - 1], date: ymk + '20', category: 'อุปกรณ์', note: 'ค่าใช้จ่ายเดือน' }); }
  S.leads.push({ id: uid(), name: 'NutriPlus', detail: 'รีวิวโปรตีน 5 คลิป', budget: 15000, stage: 'quoted', follow: d(1), contact: 'LINE: nutriplus' },
    { id: uid(), name: 'Tidy Home', detail: 'คลิปจัดบ้าน IG', budget: 8000, stage: 'new', follow: td, contact: 'IG DM' },
    { id: uid(), name: 'Pet Joy', detail: 'รีวิวอาหารแมว', budget: 6000, stage: 'lost' },
    { id: uid(), name: 'FitLab', detail: 'Reels 8 คลิป', budget: 9600, stage: 'won', projectId: c.id });
  if (!S.profile.name) S.profile.name = 'แบม';
  if (!S.profile.goal) S.profile.goal = 30000;
  save();
}

/* ================= start ================= */
document.addEventListener('DOMContentLoaded', () => {
  $('#fab').onclick = quickAdd;
  render();
  // ข้ามวันขณะเปิดแอปค้างไว้ → อัปเดตหน้า "วันนี้"
  let last = today();
  setInterval(() => { if (today() !== last) { last = today(); UI.day = last; render(); } }, 60000);
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
