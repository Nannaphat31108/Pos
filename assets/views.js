/* ขายคล่อง POS — หน้าจอ: บิล, กะ, โต๊ะ, คิว, สินค้า, รายงาน, ตั้งค่า, log */
'use strict';

const dateRangeBar = (from, to, extra = '') => `
  <div class="row" style="margin-bottom:10px">
    <input type="date" id="df" value="${from}" style="width:auto"><span>ถึง</span><input type="date" id="dt" value="${to}" style="width:auto">
    <button class="btn sm" data-r="0">วันนี้</button><button class="btn sm" data-r="7">7 วัน</button><button class="btn sm" data-r="30">30 วัน</button>${extra}
  </div>`;
function bindRange(main, cb) {
  const f = $('#df', main), t = $('#dt', main);
  f.onchange = t.onchange = () => cb(f.value, t.value);
  $$('[data-r]', main).forEach(b => b.onclick = () => { t.value = today(); f.value = addDays(today(), -(+b.dataset.r ? +b.dataset.r - 1 : 0)); cb(f.value, t.value); });
}

/* =============== BILLS =============== */
Views.bills = async (main) => {
  let from = today(), to = today();
  main.innerHTML = `<div class="page-head"><h2>บิลขาย</h2></div>${dateRangeBar(from, to, '<input type="search" id="bq" placeholder="ค้นหาเลขบิล" style="width:auto;flex:1;min-width:140px">')}<div id="blist"></div>`;
  const load = async () => {
    const box = $('#blist', main);
    const local = await Store.recentReceipts();
    const pending = local.filter(r => !r.synced);
    let html = '';
    if (pending.length) {
      html += `<h3>รอส่งขึ้น server (${pending.length})</h3><div class="card scroll-x"><table class="t">${pending.map(r => `<tr class="click" data-local="${esc(r.uuid)}"><td>${esc(r.doc_no)}</td><td>${thDate(r.created_at)}</td><td>${PAY_LABEL[r.pay_method]}</td><td class="num">${baht(r.total)}</td><td><span class="badge a">รอ sync</span></td></tr>`).join('')}</table></div>`;
    }
    if (!isOnline()) {
      const done = local.filter(r => r.synced);
      html += offlineBox('ดูบิลย้อนหลังและยกเลิกบิล') + (done.length ? `<h3>บิลล่าสุดในเครื่องนี้</h3><div class="card scroll-x"><table class="t">${done.map(r => `<tr class="click" data-local="${esc(r.uuid)}"><td>${esc(r.doc_no)}</td><td>${thDate(r.created_at)}</td><td class="num">${baht(r.total)}</td></tr>`).join('')}</table></div>` : '');
      box.innerHTML = html;
    } else {
      const q = $('#bq', main).value.trim();
      const list = await call('sales', undefined, { query: { from, to, ...(q ? { q } : {}) } });
      const sum = list.filter(s => s.status === 'paid').reduce((a, s) => a + +s.total, 0);
      html += `<div class="row mute small" style="margin:6px 0">${list.length} บิล · ยอดขาย ฿${baht(sum)}</div>
        <div class="card scroll-x"><table class="t"><thead><tr><th>เลขที่</th><th>เวลา</th><th>ชำระ</th><th>แคชเชียร์</th><th class="right">ยอด</th><th></th></tr></thead><tbody>
        ${list.map(s => `<tr class="click" data-uuid="${esc(s.uuid)}"><td>${esc(s.doc_no)}</td><td>${thDate(s.created_at)}</td><td>${PAY_LABEL[s.pay_method] || esc(s.pay_method)}${['promptpay', 'transfer', 'mixed'].includes(s.pay_method) ? (+s.slip_verified ? ' <span class="badge g">สลิปผ่าน</span>' : ' <span class="badge">ตรวจด้วยตา</span>') : ''}</td><td>${esc(s.cashier)}</td><td class="num">${baht(s.total)}</td><td>${s.status === 'void' ? '<span class="badge r">ยกเลิก</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">ไม่มีบิล</td></tr>'}
        </tbody></table></div>`;
      box.innerHTML = html;
    }
    $$('[data-local]', box).forEach(tr => tr.onclick = () => showReceipt(local.find(r => r.uuid === tr.dataset.local)));
    $$('[data-uuid]', box).forEach(tr => tr.onclick = () => openBill(tr.dataset.uuid, load));
  };
  bindRange(main, (f, t) => { from = f; to = t; load(); });
  $('#bq', main).oninput = debounce(load, 400);
  load();
};

async function openBill(uuid, reload) {
  const s = await call('sales/get', undefined, { query: { uuid } });
  const vat = App.settings.vat_registered === '1';
  const m = showReceipt(s, {
    fromServer: true,
    actions: (s.status === 'paid' && vat ? `<button class="btn" id="tinv">${s.tax_invoice_no ? 'พิมพ์ใบกำกับเต็มรูป' : 'ออกใบกำกับเต็มรูป'}</button>` : '')
      + (s.status === 'paid' ? '<button class="btn danger" id="void">ยกเลิกบิล</button>' : '')
      + (s.status === 'void' ? `<div class="alert err small" style="grid-column:1/-1">ยกเลิกโดย ${esc(s.void_by_name)} เมื่อ ${thDate(s.voided_at)}<br>เหตุผล: ${esc(s.void_reason)}</div>` : ''),
  });
  $('#void', m.el)?.addEventListener('click', () => { m.close(); voidModal(s, reload); });
  $('#tinv', m.el)?.addEventListener('click', () => { if (s.tax_invoice_no) printHTML(taxInvoiceHTML(s), 'a4'); else { m.close(); taxInvoiceModal(s); } });
}

function voidModal(s, reload) {
  if (!needOnline('การยกเลิกบิล')) return;
  const needApprove = !can('manager') && App.settings.void_needs_approval === '1';
  const m = modal(`${mhead('ยกเลิกบิล ' + s.doc_no)}
    <p>ยอด ฿${baht(s.total)} · สินค้าที่ตัดสต็อกจะถูกคืนเข้าสต็อก</p>
    <form id="vf">
      <label>เหตุผลการยกเลิก (จำเป็น)<textarea name="reason" required minlength="3" rows="2" autofocus></textarea></label>
      ${needApprove ? `<div class="alert warn small">แคชเชียร์ต้องให้ผู้จัดการหรือเจ้าของใส่ PIN อนุมัติ</div>
        <div class="grid2"><label>ชื่อผู้ใช้ผู้อนุมัติ<input name="approver_username" placeholder="เช่น manager" autocapitalize="off" required></label>
        <label>PIN ผู้อนุมัติ<input name="approver_pin" type="password" inputmode="numeric" required></label></div>` : ''}
      <button class="btn danger block">ยืนยันยกเลิกบิล</button>
    </form>`);
  $('#vf', m.el).onsubmit = async e => {
    e.preventDefault();
    try { await call('sales/void', { id: s.id, ...formData(m.el) }); toast('ยกเลิกบิลแล้ว', 'ok'); m.close(); refreshBoot(); reload?.(); } catch { }
  };
}

function taxInvoiceModal(s) {
  const m = modal(`${mhead('ใบกำกับภาษีเต็มรูป · ' + s.doc_no)}
    <form id="tf">
      <label>ชื่อผู้ซื้อ / บริษัท<input name="name" required autofocus></label>
      <label>เลขประจำตัวผู้เสียภาษี 13 หลัก<input name="tax_id" inputmode="numeric" pattern="\\d{13}" maxlength="13" required></label>
      <label>สาขา<input name="branch" value="สำนักงานใหญ่"></label>
      <label>ที่อยู่<textarea name="address" rows="3" required></textarea></label>
      <button class="btn primary block">ออกใบกำกับภาษี</button>
    </form>`);
  $('#tf', m.el).onsubmit = async e => {
    e.preventDefault();
    try { const r = await call('sales/tax_invoice', { id: s.id, buyer: formData(m.el) }); m.close(); toast('ออกใบกำกับเลขที่ ' + r.tax_invoice_no, 'ok'); printHTML(taxInvoiceHTML(r), 'a4'); } catch { }
  };
}

/* =============== SHIFT =============== */
const DENOMS = [1000, 500, 100, 50, 20, 10, 5, 2, 1];
Views.shift = async (main) => {
  main.innerHTML = '<div class="empty">กำลังโหลด…</div>';
  if (!isOnline()) {
    main.innerHTML = offlineBox('การเปิด/ปิดกะ') + (App.shift ? shiftCard(App.shift) : '');
    return;
  }
  const r = await call('shift/current');
  App.shift = r.shift;
  const sh = r.shift;
  main.innerHTML = `<div class="cols">
    <div id="cur">${sh ? shiftCard(sh) + `
      <div class="card section"><h3>บันทึกเงินเข้า/ออกลิ้นชัก</h3><form id="cf" class="stack">
        <div class="tabs"><button type="button" class="on" data-t="in">เงินเข้า</button><button type="button" data-t="out">เงินออก</button></div>
        <input name="amount" type="number" step="0.01" min="0.01" inputmode="decimal" placeholder="จำนวนเงิน" required>
        <input name="reason" placeholder="เหตุผล เช่น แลกเหรียญ, จ่ายค่าน้ำแข็ง" required>
        <button class="btn soft block">บันทึก</button></form></div>
      <div class="card section"><h3>ปิดกะ — นับเงินในลิ้นชัก</h3><form id="xf">
        <div class="denoms">${DENOMS.map(d => `<label><span>฿${d}</span><input type="number" min="0" step="1" inputmode="numeric" data-d="${d}" placeholder="0"></label>`).join('')}</div>
        <div class="sum" style="margin-top:10px"><span>นับได้</span><b id="cnt" class="num">0.00</b></div>
        <div class="sum"><span>เงินสดที่ควรมี</span><b class="num">${baht(sh.expected_cash)}</b></div>
        <div class="change" id="cdiff" style="margin:8px 0"></div>
        <input name="note" placeholder="หมายเหตุ (ถ้ามี)">
        <button class="btn primary block" style="margin-top:8px">ปิดกะ</button></form></div>`
    : `<div class="card"><h3>เปิดกะใหม่</h3><form id="of"><label>เงินทอนตั้งต้นในลิ้นชัก<input name="opening_cash" type="number" step="0.01" min="0" inputmode="decimal" value="0" autofocus></label><button class="btn primary block">เปิดกะ</button></form></div>`}</div>
    <div><h3>ประวัติกะ</h3>${dateRangeBar(addDays(today(), -6), today())}<div id="hist"></div></div>
  </div>`;

  $('#of', main)?.addEventListener('submit', async e => { e.preventDefault(); try { const r = await call('shift/open', formData(e.target)); App.shift = r.shift; toast('เปิดกะแล้ว', 'ok'); Views.shift(main); } catch { } });
  const cf = $('#cf', main);
  if (cf) {
    let type = 'in';
    $$('.tabs button', cf).forEach(b => b.onclick = () => { type = b.dataset.t; $$('.tabs button', cf).forEach(x => x.classList.toggle('on', x === b)); });
    cf.onsubmit = async e => { e.preventDefault(); try { await call('shift/cash', { ...formData(cf), type }); toast('บันทึกแล้ว', 'ok'); Views.shift(main); } catch { } };
  }
  const xf = $('#xf', main);
  if (xf) {
    const upd = () => {
      const c = money($$('[data-d]', xf).reduce((a, i) => a + +i.dataset.d * (+i.value || 0), 0));
      const d = money(c - sh.expected_cash);
      $('#cnt', xf).textContent = baht(c);
      const el = $('#cdiff', xf);
      el.className = 'change' + (d < 0 ? ' neg' : '');
      el.textContent = d === 0 ? 'ยอดตรง ✅' : d > 0 ? `เงินเกิน ${baht(d)}` : `เงินขาด ${baht(-d)}`;
    };
    $$('[data-d]', xf).forEach(i => i.oninput = upd); upd();
    xf.onsubmit = async e => {
      e.preventDefault();
      const breakdown = {}; $$('[data-d]', xf).forEach(i => { if (+i.value) breakdown[i.dataset.d] = +i.value; });
      const n = await Store.pendingCount();
      if (n) { await Store.sync(); if (await Store.pendingCount()) { toast('ยังมีบิลที่ยังไม่ได้ส่งขึ้น server — รอ sync ให้ครบก่อนปิดกะ', 'err'); return; } }
      if (!(await confirmBox(`ยืนยันปิดกะ นับได้ ${$('#cnt', xf).textContent} บาท?`, 'ปิดกะ'))) return;
      try { const r = await call('shift/close', { breakdown, note: xf.note.value }); App.shift = null; m2(r.shift); Views.shift(main); } catch { }
    };
  }
  const m2 = s => modal(`${mhead('ปิดกะเรียบร้อย')}${shiftCard(s)}<button class="btn primary block" data-close>ตกลง</button>`);
  const loadHist = async (f, t) => {
    const list = await call('shifts', undefined, { query: { from: f, to: t } });
    const by = {};
    list.filter(s => s.status === 'closed').forEach(s => { const b = by[s.user_name] ??= { n: 0, short: 0, over: 0 }; b.n++; if (s.diff < 0) b.short += s.diff; else b.over += s.diff; });
    $('#hist', main).innerHTML = `
      ${Object.keys(by).length ? `<div class="card section scroll-x"><h3>สรุปขาด/เกินตามพนักงาน</h3><table class="t"><tr><th>พนักงาน</th><th class="right">กะ</th><th class="right">ขาด</th><th class="right">เกิน</th></tr>${Object.entries(by).map(([n, b]) => `<tr><td>${esc(n)}</td><td class="num">${b.n}</td><td class="num red">${b.short ? baht(b.short) : '-'}</td><td class="num green">${b.over ? baht(b.over) : '-'}</td></tr>`).join('')}</table></div>` : ''}
      <div class="card scroll-x"><table class="t"><thead><tr><th>พนักงาน</th><th>เปิด</th><th>ปิด</th><th class="right">ควรมี</th><th class="right">นับได้</th><th class="right">ขาด/เกิน</th></tr></thead><tbody>
      ${list.map(s => `<tr class="click" data-id="${s.id}"><td>${esc(s.user_name)}</td><td>${thDate(s.opened_at)}</td><td>${s.closed_at ? thDate(s.closed_at) : '<span class="badge g">เปิดอยู่</span>'}</td><td class="num">${baht(s.expected_cash)}</td><td class="num">${s.counted_cash === null ? '-' : baht(s.counted_cash)}</td><td class="num ${s.diff < 0 ? 'red' : s.diff > 0 ? 'green' : ''}">${s.diff === null ? '-' : (s.diff > 0 ? '+' : '') + baht(s.diff)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">ไม่มีข้อมูล</td></tr>'}
      </tbody></table></div>`;
    $$('#hist [data-id]', main).forEach(tr => tr.onclick = () => { const s = list.find(x => String(x.id) === tr.dataset.id); modal(mhead('รายละเอียดกะ') + shiftCard(s)); });
  };
  bindRange(main, loadHist);
  loadHist(addDays(today(), -6), today());
};

function shiftCard(s) {
  const L = (k, v, cls = '') => `<div class="sum"><span>${k}</span><b class="num ${cls}">${v}</b></div>`;
  return `<div class="card section">
    <h3>กะของ ${esc(s.user_name)} ${s.status === 'open' ? '<span class="badge g">เปิดอยู่</span>' : '<span class="badge">ปิดแล้ว</span>'}</h3>
    <div class="mute small">เปิด ${thDate(s.opened_at)}${s.closed_at ? ' · ปิด ' + thDate(s.closed_at) : ''}</div><hr>
    ${L('เงินทอนตั้งต้น', baht(s.opening_cash))}${L('ยอดขายทั้งหมด', `${baht(s.sales_total)} (${s.bills} บิล)`)}
    ${L('ขายเงินสด', baht(s.cash_sales))}${L('โอน/PromptPay/บัตร', baht(s.transfer_sales))}
    ${L('เงินเข้า', baht(s.cash_in), 'green')}${L('เงินออก', baht(s.cash_out), 'red')}${s.voids ? L('บิลยกเลิก', s.voids + ' บิล', 'red') : ''}
    <hr>${L('เงินสดที่ควรมี', baht(s.expected_cash))}
    ${s.counted_cash !== null ? L('นับได้จริง', baht(s.counted_cash)) + L('ขาด/เกิน', s.diff === 0 ? 'ตรง ✅' : (s.diff > 0 ? 'เกิน +' : 'ขาด ') + baht(s.diff), s.diff < 0 ? 'red' : 'green') : ''}
    ${s.moves?.length ? `<hr><div class="small">${s.moves.map(m => `<div class="sum"><span>${m.type === 'in' ? '➕' : '➖'} ${esc(m.reason)} <span class="mute">${thDate(m.created_at)}</span></span><span class="num">${baht(m.amount)}</span></div>`).join('')}</div>` : ''}
    ${s.note ? `<div class="mute small">หมายเหตุ: ${esc(s.note)}</div>` : ''}
  </div>`;
}

/* =============== TABLES (restaurant) =============== */
const ITEM_ST = { new: ['ใหม่ (รอรับ)', 'r'], sent: ['ส่งครัว', 'a'], served: ['เสิร์ฟแล้ว', 'g'] };
Views.tables = async (main) => {
  if (!isOnline()) { main.innerHTML = offlineBox('ผังโต๊ะและออเดอร์โต๊ะ'); return; }
  const list = await call('tables');
  App.newOrders = list.reduce((a, t) => a + +t.new_items, 0); renderNav();
  const zones = [...new Set(list.map(t => t.zone || 'ทั่วไป'))];
  main.innerHTML = `<div class="page-head"><h2>ผังโต๊ะ</h2><span class="mute small">${list.filter(t => t.order_id).length}/${list.length} โต๊ะมีลูกค้า</span><button class="btn sm" id="tqrall">พิมพ์ QR ทุกโต๊ะ</button><button class="btn sm" id="tref">รีเฟรช</button></div>
    ${zones.map(z => `<div class="zone-title">${esc(z)}</div><div class="tables">${list.filter(t => (t.zone || 'ทั่วไป') === z).map(t => `
      <button class="tbl ${t.order_id ? 'busy' : ''}" data-id="${t.id}"><div class="nm">${esc(t.name)}</div>
      ${t.order_id ? `<div class="num" style="text-align:left">฿${baht(t.unpaid)}</div><div class="small mute">${thDate(t.opened_at).slice(-5)} น.</div>${+t.new_items ? `<span class="badge r">ใหม่ ${t.new_items}</span>` : ''}` : '<div class="mute small">ว่าง</div>'}</button>`).join('')}</div>`).join('')}`;
  $$('.tbl', main).forEach(b => b.onclick = () => tableModal(+b.dataset.id, list, () => Views.tables(main)));
  $('#tref', main).onclick = () => Views.tables(main);
  $('#tqrall', main).onclick = () => printAllTableQR(list);
  watchOrders(list);
  clearTimeout(App._tblTimer);
  App._tblTimer = setTimeout(() => { if (App.view === 'tables' && !document.querySelector('.modal-bg')) Views.tables(main); }, 20000);
};

async function tableModal(tableId, allTables, reload) {
  const r = await call('tables/order', undefined, { query: { table_id: tableId } });
  const t = r.table, items = r.items, unpaid = items.filter(i => !i.sale_id);
  const orderUrl = new URL('order.html?t=' + t.token, location.href).href;
  const m = modal(`${mhead('โต๊ะ ' + t.name)}
    <div class="row" style="margin-bottom:8px">
      <button class="btn soft sm" id="tadd">+ เพิ่มรายการ</button>
      ${items.some(i => i.status === 'new') ? '<button class="btn primary sm" id="tacc">รับออเดอร์ลูกค้าทั้งหมด</button>' : ''}
      <button class="btn sm" id="tqr">QR สั่งอาหาร</button>
      ${r.order ? '<button class="btn sm" id="tmove">ย้ายโต๊ะ</button>' : ''}
      ${r.order ? '<button class="btn sm ghost red" id="tclose">ปิดโต๊ะ</button>' : ''}
    </div>
    ${unpaid.length ? `<div class="scroll-x"><table class="t"><thead><tr><th><input type="checkbox" id="tall" checked></th><th>รายการ</th><th class="right">จำนวน</th><th class="right">รวม</th><th>สถานะ</th><th></th></tr></thead><tbody>
      ${unpaid.map(i => `<tr><td><input type="checkbox" class="tpick" value="${i.id}" checked></td><td>${esc(i.name)}${i.note ? `<div class="small mute">${esc(i.note)}</div>` : ''}${i.source === 'customer' ? ' <span class="badge b">ลูกค้าสั่ง</span>' : ''}</td><td class="num">${qtyFmt(i.qty)}</td><td class="num">${baht(i.price * i.qty)}</td>
        <td><span class="badge ${ITEM_ST[i.status][1]}">${ITEM_ST[i.status][0]}</span></td>
        <td class="row" style="flex-wrap:nowrap">${i.status === 'new' ? `<button class="btn sm soft" data-a="sent" data-i="${i.id}">รับ</button>` : i.status === 'sent' ? `<button class="btn sm soft" data-a="served" data-i="${i.id}">เสิร์ฟ</button>` : ''}<button class="btn sm ghost red" data-a="remove" data-i="${i.id}" data-st="${i.status}">ลบ</button></td></tr>`).join('')}
      </tbody></table></div>
      <div class="card tint" style="margin-top:12px">
        <div class="sum big"><span>ยอดที่เลือก</span><span class="num" id="tsel"></span></div>
        <div class="row small"><span>แยกจ่ายเท่า ๆ กัน</span><input type="number" id="tsplit" min="1" value="1" style="width:70px;min-height:32px"><span>คน = </span><b id="tper"></b><span>บาท/คน</span></div>
        <button class="btn primary lg block" id="tpay" style="margin-top:8px">ชำระรายการที่เลือก</button>
      </div>` : '<div class="empty">ยังไม่มีรายการค้างจ่าย</div>'}
    ${items.filter(i => i.sale_id).length ? `<p class="mute small">ชำระแล้ว ${items.filter(i => i.sale_id).length} รายการ</p>` : ''}`, { wide: true, onClose: reload });

  const picks = () => $$('.tpick', m.el).filter(c => c.checked).map(c => +c.value);
  const upd = () => {
    const sel = unpaid.filter(i => picks().includes(+i.id));
    const tot = orderTotals(sel.map(i => ({ price: +i.price, qty: +i.qty })), 0).total;
    $('#tsel', m.el).textContent = '฿' + baht(tot);
    const n = Math.max(1, +$('#tsplit', m.el).value || 1);
    $('#tper', m.el).textContent = baht(Math.ceil(tot / n * 100) / 100);
    $('#tpay', m.el).disabled = !sel.length;
  };
  if (unpaid.length) {
    $$('.tpick', m.el).forEach(c => c.onchange = upd);
    $('#tall', m.el).onchange = e => { $$('.tpick', m.el).forEach(c => c.checked = e.target.checked); upd(); };
    $('#tsplit', m.el).oninput = upd;
    upd();
    $('#tpay', m.el).onclick = () => {
      const ids = picks(), sel = unpaid.filter(i => ids.includes(+i.id));
      m.close();
      openPay({ items: sel.map(i => ({ product_id: i.product_id, name: i.name, price: +i.price, qty: +i.qty })), discount: 0, table_id: t.id, table_item_ids: ids }, () => setTimeout(reload, 800));
    };
  }
  $$('[data-a]', m.el).forEach(b => b.onclick = async () => {
    let reason = '';
    if (b.dataset.a === 'remove') {
      if (b.dataset.st !== 'new') { reason = prompt('เหตุผลที่ลบรายการที่ส่งครัวแล้ว'); if (!reason) return; }
      else if (!(await confirmBox('ลบรายการนี้?', 'ลบ', true))) return;
    }
    try { await call('tables/item', { id: +b.dataset.i, action: b.dataset.a, reason }); m.close(); tableModal(tableId, allTables, reload); } catch { }
  });
  $('#tacc', m.el)?.addEventListener('click', async () => { await call('tables/accept_all', { order_id: r.order.id }); m.close(); tableModal(tableId, allTables, reload); });
  $('#tadd', m.el).onclick = () => { m.close(); pickItems(t, () => tableModal(tableId, allTables, reload)); };
  $('#tqr', m.el).onclick = () => {
    const qr = `<div class="receipt c"><div class="b" style="font-size:1.3em">${esc(App.settings.shop_name)}</div><div class="b" style="font-size:2em">โต๊ะ ${esc(t.name)}</div><div class="qr">${QR.svg(orderUrl, 4, 2)}</div><div>สแกนเพื่อดูเมนูและสั่งอาหาร</div></div>`;
    const q = modal(`${mhead('QR สั่งอาหาร โต๊ะ ' + t.name)}<div class="receipt-wrap">${qr}</div><p class="small mute" style="word-break:break-all">${esc(orderUrl)}</p>
      <div class="grid2"><button class="btn primary" id="qp">พิมพ์</button>${can('manager') ? '<button class="btn" id="qn">สร้าง QR ใหม่ (QR เก่าใช้ไม่ได้)</button>' : ''}</div>`);
    $('#qp', q.el).onclick = () => printHTML(qr, 80);
    $('#qn', q.el)?.addEventListener('click', async () => { if (await confirmBox('สร้าง QR ใหม่? QR เดิมที่ติดโต๊ะจะใช้ไม่ได้')) { await call('tables/regen', { id: t.id }); q.close(); m.close(); toast('สร้าง QR ใหม่แล้ว', 'ok'); } });
  };
  $('#tmove', m.el)?.addEventListener('click', () => {
    const free = allTables.filter(x => !x.order_id && x.id !== t.id);
    if (!free.length) return toast('ไม่มีโต๊ะว่าง', 'err');
    const mv = modal(`${mhead('ย้ายโต๊ะ ' + t.name + ' ไป')}<div class="tables">${free.map(x => `<button class="tbl" data-to="${x.id}"><div class="nm">${esc(x.name)}</div><div class="small mute">${esc(x.zone)}</div></button>`).join('')}</div>`);
    $$('[data-to]', mv.el).forEach(b => b.onclick = async () => { await call('tables/move', { from: t.id, to: +b.dataset.to }); mv.close(); m.close(); toast('ย้ายโต๊ะแล้ว', 'ok'); });
  });
  $('#tclose', m.el)?.addEventListener('click', async () => {
    let reason = '';
    if (unpaid.length) { reason = prompt('ยังมีรายการค้างจ่าย — ระบุเหตุผลที่ปิดโต๊ะโดยไม่เก็บเงิน (ผู้จัดการขึ้นไป)'); if (!reason) return; }
    else if (!(await confirmBox('ปิดโต๊ะนี้?'))) return;
    try { await call('tables/close', { table_id: t.id, reason }); m.close(); } catch { }
  });
}

/** พิมพ์ป้าย QR สั่งอาหารของทุกโต๊ะบนกระดาษ A4 (หน้าละ 6 ป้าย) ไว้ตัดวางบนโต๊ะ */
function printAllTableQR(list) {
  if (!list.length) return toast('ยังไม่มีโต๊ะ', 'err');
  const shop = esc(App.settings.shop_name);
  const cards = list.map(t => `<div class="qrcard"><div class="qs">${shop}</div><div class="qt">โต๊ะ ${esc(t.name)}</div>
    <div class="qq">${QR.svg(new URL('order.html?t=' + t.token, location.href).href, 4, 2)}</div>
    <div class="qh">📱 สแกนเพื่อดูเมนูและสั่งอาหาร</div><div class="qz">${esc(t.zone || '')}</div></div>`).join('');
  const html = `<div class="qrsheet">${cards}</div>`;
  const m = modal(`${mhead(`ป้าย QR สั่งอาหาร (${list.length} โต๊ะ)`)}
    <p class="mute small">พิมพ์บนกระดาษ A4 หน้าละ 6 ป้าย ตัดแล้ววางหรือติดไว้ที่โต๊ะ ถ้ากด "สร้าง QR ใหม่" ของโต๊ะไหน ต้องพิมพ์ป้ายโต๊ะนั้นใหม่</p>
    <div class="receipt-wrap" style="max-height:50vh">${html}</div>
    <button class="btn primary block" id="qpall" style="margin-top:12px">${icon('printer')} พิมพ์ป้ายทั้งหมด</button>`, { wide: true });
  $('#qpall', m.el).onclick = () => printHTML(html, 'a4');
}

/** เลือกสินค้าเพิ่มเข้าโต๊ะ (พนักงานสั่ง → สถานะ "ส่งครัว" ทันที) */
function pickItems(t, done) {
  const sel = {};
  const goods = App.products.filter(p => p.kind === 'goods' && +p.active !== 0);
  const m = modal(`${mhead('เพิ่มรายการ โต๊ะ ' + t.name)}
    <input type="search" id="pq" placeholder="ค้นหา" style="margin-bottom:8px">
    <div class="products" id="pgrid"></div>
    <button class="btn primary lg block" id="psend" style="margin-top:10px" disabled>ส่งครัว</button>`, { wide: true, onClose: done });
  const draw = () => {
    const q = $('#pq', m.el).value.toLowerCase();
    $('#pgrid', m.el).innerHTML = goods.filter(p => !q || p.name.toLowerCase().includes(q)).map(p => `<button class="prod" data-id="${p.id}" style="--c:${esc(p.color || '#3b82f6')}">${sel[p.id] ? `<span class="badge s g">×${sel[p.id]}</span>` : ''}<span class="n">${esc(p.name)}</span><span class="p">฿${baht(p.price)}</span></button>`).join('');
    $$('#pgrid .prod', m.el).forEach(b => b.onclick = () => { sel[b.dataset.id] = (sel[b.dataset.id] || 0) + 1; draw(); });
    const n = Object.values(sel).reduce((a, b) => a + b, 0);
    $('#psend', m.el).disabled = !n; $('#psend', m.el).textContent = n ? `ส่งครัว (${n} รายการ)` : 'ส่งครัว';
  };
  $('#pq', m.el).oninput = draw; draw();
  $('#psend', m.el).onclick = async () => {
    try { await call('tables/add', { table_id: t.id, items: Object.entries(sel).map(([product_id, qty]) => ({ product_id: +product_id, qty })) }); toast('ส่งครัวแล้ว', 'ok'); m.close(); } catch { }
  };
}

/* =============== QUEUE (appointments) =============== */
const APPT_ST = { booked: 'จอง', arrived: 'มาแล้ว', done: 'เสร็จ', cancelled: 'ยกเลิก', noshow: 'ไม่มา' };
Views.queue = async (main, qs) => {
  if (!isOnline()) { main.innerHTML = offlineBox('ตารางจองคิว'); return; }
  const date = qs.get('d') || today();
  const list = await call('appointments', undefined, { query: { date } });
  main.innerHTML = `<div class="page-head"><h2>ตารางคิว</h2>
      <button class="btn sm" id="qprev">◀</button><input type="date" id="qd" value="${date}" style="width:auto"><button class="btn sm" id="qnext">▶</button>
      <button class="btn primary" id="qnew">${icon('plus')} จองคิว</button></div>
    ${list.length ? list.map(a => `<div class="appt ${a.status}">
      <div class="tm">${a.start_at.slice(11, 16)}<div class="small mute">${a.duration_min} นาที</div></div>
      <div class="grow"><b>${esc(a.customer_name)}</b> ${a.phone ? `<a href="tel:${esc(a.phone)}" class="small">${esc(a.phone)}</a>` : ''}
        <div class="small">${esc(a.service_name || '-')} · ${esc(a.staff_name || 'ไม่ระบุพนักงาน')}</div>${a.note ? `<div class="small mute">${esc(a.note)}</div>` : ''}
        <div class="row" style="margin-top:6px"><span class="badge">${APPT_ST[a.status]}</span>
        ${a.status === 'booked' ? `<button class="btn sm soft" data-s="arrived" data-id="${a.id}">มาแล้ว</button><button class="btn sm ghost" data-s="noshow" data-id="${a.id}">ไม่มา</button>` : ''}
        ${['booked', 'arrived'].includes(a.status) ? `<button class="btn sm primary" data-pay="${a.id}">ชำระเงิน</button><button class="btn sm" data-edit="${a.id}">แก้ไข</button><button class="btn sm ghost red" data-s="cancelled" data-id="${a.id}">ยกเลิก</button>` : ''}</div>
      </div></div>`).join('') : '<div class="empty">ยังไม่มีคิววันนี้</div>'}`;
  const go = d => { location.hash = '#/queue?d=' + d; };
  $('#qd', main).onchange = e => go(e.target.value);
  $('#qprev', main).onclick = () => go(addDays(date, -1));
  $('#qnext', main).onclick = () => go(addDays(date, 1));
  const reload = () => Views.queue(main, qs);
  $('#qnew', main).onclick = () => apptModal({ start_at: date + ' ' + bkkNow().slice(11, 14).padEnd(3) + '00' }, reload);
  $$('[data-edit]', main).forEach(b => b.onclick = () => apptModal(list.find(a => String(a.id) === b.dataset.edit), reload));
  $$('[data-s]', main).forEach(b => b.onclick = async () => {
    if (b.dataset.s === 'cancelled' && !(await confirmBox('ยกเลิกคิวนี้?', 'ยกเลิกคิว', true))) return;
    await call('appointments/status', { id: +b.dataset.id, status: b.dataset.s }); reload();
  });
  $$('[data-pay]', main).forEach(b => b.onclick = () => {
    const a = list.find(x => String(x.id) === b.dataset.pay);
    const p = App.products.find(x => String(x.id) === String(a.product_id));
    if (!p) return toast('คิวนี้ยังไม่ได้เลือกบริการ', 'err');
    openPay({ items: [{ product_id: p.id, name: p.name, price: +p.price, qty: 1, staff_id: a.staff_id }], discount: 0, appointment_id: a.id }, () => setTimeout(reload, 800));
  });
};

function apptModal(a, reload) {
  const services = App.products.filter(p => p.kind === 'service' && +p.active !== 0);
  const [d, tm] = (a.start_at || '').split(' ');
  const m = modal(`${mhead(a.id ? 'แก้ไขคิว' : 'จองคิว')}
    <form id="af">
      <div class="grid2"><label>ชื่อลูกค้า<input name="customer_name" value="${esc(a.customer_name)}" required autofocus></label><label>เบอร์โทร<input name="phone" type="tel" value="${esc(a.phone)}"></label></div>
      <label>บริการ<select name="product_id" id="asv"><option value="">— เลือก —</option>${services.map(p => `<option value="${p.id}" data-dur="${p.duration_min}" ${String(p.id) === String(a.product_id) ? 'selected' : ''}>${esc(p.name)} (฿${baht(p.price)})</option>`).join('')}</select></label>
      <label>พนักงาน<select name="staff_id"><option value="">— ไม่ระบุ —</option>${App.staff.map(u => `<option value="${u.id}" ${String(u.id) === String(a.staff_id) ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>
      <div class="grid2"><label>วันที่<input type="date" name="d" value="${d || today()}" required></label><label>เวลา<input type="time" name="t" value="${(tm || '10:00').slice(0, 5)}" required></label></div>
      <label>ระยะเวลา (นาที)<input type="number" name="duration_min" id="adur" min="5" step="5" value="${a.duration_min || 60}"></label>
      <label>หมายเหตุ<input name="note" value="${esc(a.note)}"></label>
      <div id="aerr"></div>
      <button class="btn primary block">บันทึก</button>
    </form>`);
  $('#asv', m.el).onchange = e => { const dur = e.target.selectedOptions[0]?.dataset.dur; if (+dur) $('#adur', m.el).value = dur; };
  const save = async (force) => {
    const f = formData($('#af', m.el));
    try {
      await Store.api('appointments/save', { ...f, id: a.id, start_at: `${f.d} ${f.t}:00`, force: force ? 1 : 0 });
      toast('บันทึกคิวแล้ว', 'ok'); m.close(); reload();
    } catch (e) {
      if (e.code === 'overlap') {
        $('#aerr', m.el).innerHTML = `<div class="alert err">${esc(e.message)}<br><button type="button" class="btn sm" id="aforce" style="margin-top:6px">บันทึกทั้งที่คิวชน</button></div>`;
        $('#aforce', m.el).onclick = () => save(true);
      } else toast(e.message, 'err');
    }
  };
  $('#af', m.el).onsubmit = e => { e.preventDefault(); save(false); };
}

/* =============== PRODUCTS =============== */
Views.products = async (main) => {
  if (!isOnline()) { main.innerHTML = offlineBox('การจัดการสินค้าและสต็อก'); return; }
  const r = await call('products');
  const catName = id => r.categories.find(c => String(c.id) === String(id))?.name || '-';
  main.innerHTML = `<div class="page-head"><h2>สินค้า / บริการ</h2>
      <button class="btn" id="pcat">${icon('plus')} หมวดหมู่</button><button class="btn primary" id="pnew">${icon('plus')} เพิ่มสินค้า</button></div>
    <input type="search" id="pq" placeholder="ค้นหาชื่อหรือบาร์โค้ด" style="margin-bottom:10px">
    <div class="card scroll-x"><table class="t"><thead><tr><th>ชื่อ</th><th>หมวด</th><th class="right">ราคา</th><th class="right">ต้นทุน</th><th class="right">คงเหลือ</th><th></th></tr></thead><tbody id="ptb"></tbody></table></div>`;
  const draw = () => {
    const q = $('#pq', main).value.toLowerCase();
    $('#ptb', main).innerHTML = r.products.filter(p => !q || p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q)).map(p => `
      <tr class="${+p.active ? '' : 'mute'}"><td><b>${esc(p.name)}</b> ${p.kind === 'service' ? '<span class="badge b">บริการ</span>' : ''} ${+p.active ? '' : '<span class="badge">ปิดขาย</span>'}${p.barcode ? `<div class="small mute">${esc(p.barcode)}</div>` : ''}</td>
      <td>${esc(catName(p.category_id))}</td><td class="num">${baht(p.price)}</td><td class="num">${baht(p.cost)}</td>
      <td class="num">${+p.track_stock ? `<span class="${+p.stock <= +p.low_stock ? 'red' : ''}">${qtyFmt(p.stock)}</span>` : '-'}</td>
      <td class="row" style="flex-wrap:nowrap"><button class="btn sm" data-e="${p.id}">แก้ไข</button>${p.kind === 'goods' ? `<button class="btn sm soft" data-s="${p.id}">สต็อก</button>` : ''}</td></tr>`).join('');
    $$('[data-e]', main).forEach(b => b.onclick = () => productModal(r.products.find(p => String(p.id) === b.dataset.e), r.categories, reload));
    $$('[data-s]', main).forEach(b => b.onclick = () => stockModal(r.products.find(p => String(p.id) === b.dataset.s), reload));
  };
  const reload = () => { refreshBoot(); Views.products(main); };
  $('#pq', main).oninput = draw; draw();
  $('#pnew', main).onclick = () => productModal({ kind: 'goods', active: 1 }, r.categories, reload);
  $('#pcat', main).onclick = () => categoryModal(r.categories, reload);
};

function productModal(p, cats, reload) {
  const m = modal(`${mhead(p.id ? 'แก้ไขสินค้า' : 'เพิ่มสินค้า')}
    <form id="pf">
      <label>ชื่อ<input name="name" value="${esc(p.name)}" required autofocus></label>
      <div class="grid2"><label>ประเภท<select name="kind" id="pk"><option value="goods" ${p.kind !== 'service' ? 'selected' : ''}>สินค้า (มีของ)</option><option value="service" ${p.kind === 'service' ? 'selected' : ''}>บริการ</option></select></label>
      <label>หมวด<select name="category_id" id="pcatsel"><option value="">— ไม่มีหมวด —</option>${cats.map(c => `<option value="${c.id}" ${String(c.id) === String(p.category_id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="__new">+ เพิ่มหมวดใหม่…</option></select></label></div>
      <div class="grid2"><label>ราคาขาย<input name="price" type="number" step="0.01" min="0" inputmode="decimal" value="${p.price ?? ''}" required></label><label>ต้นทุน<input name="cost" type="number" step="0.01" min="0" inputmode="decimal" value="${p.cost ?? 0}"></label></div>
      <div id="pgoods"><label>บาร์โค้ด<div class="row"><input name="barcode" class="grow" value="${esc(p.barcode)}" style="margin:0"><button type="button" class="btn" id="pscan" aria-label="สแกน">${icon('scan')}</button></div></label>
        <label class="row"><input type="checkbox" name="track_stock" ${+p.track_stock ? 'checked' : ''}> ตัดสต็อกเมื่อขาย</label>
        <div class="grid2">${p.id ? '' : `<label>สต็อกตั้งต้น<input name="stock" type="number" step="0.01" value="0"></label>`}<label>แจ้งเตือนเมื่อเหลือ ≤<input name="low_stock" type="number" step="0.01" min="0" value="${p.low_stock ?? 0}"></label></div></div>
      <div id="psvc"><div class="grid2"><label>ระยะเวลา (นาที)<input name="duration_min" type="number" min="0" step="5" value="${p.duration_min || 0}"></label>
        <label>ค่าคอม<select name="commission_type"><option value="none">ไม่มี</option><option value="percent" ${p.commission_type === 'percent' ? 'selected' : ''}>% ของยอด</option><option value="fixed" ${p.commission_type === 'fixed' ? 'selected' : ''}>บาท/ครั้ง</option></select></label></div>
        <label>อัตราค่าคอม<input name="commission_value" type="number" step="0.01" min="0" value="${p.commission_value || 0}"></label></div>
      <div class="grid2"><label>สีปุ่ม<input name="color" type="color" value="${esc(p.color || '#3b82f6')}"></label><label class="row" style="margin-top:22px"><input type="checkbox" name="active" ${+p.active !== 0 ? 'checked' : ''}> เปิดขาย</label></div>
      <button class="btn primary block">บันทึก</button>
    </form>`);
  const csel = $('#pcatsel', m.el);
  let lastCat = csel.value;
  csel.onchange = async () => {
    if (csel.value !== '__new') { lastCat = csel.value; return; }
    const name = (prompt('ชื่อหมวดใหม่') || '').trim();
    if (!name) { csel.value = lastCat; return; }
    try {
      const r = await call('categories/save', { name });
      csel.insertBefore(new Option(name, r.id, true, true), csel.lastElementChild);
      lastCat = String(r.id); refreshBoot(); toast(`เพิ่มหมวด "${name}" แล้ว`, 'ok');
    } catch { csel.value = lastCat; }
  };
  const kind = $('#pk', m.el);
  const tog = () => { $('#pgoods', m.el).hidden = kind.value === 'service'; $('#psvc', m.el).hidden = kind.value !== 'service'; };
  kind.onchange = tog; tog();
  $('#pscan', m.el).onclick = () => scanCamera(code => { m.el.querySelector('[name=barcode]').value = code; });
  $('#pf', m.el).onsubmit = async e => {
    e.preventDefault();
    try { await call('products/save', { ...formData(e.target), id: p.id }); toast('บันทึกแล้ว', 'ok'); m.close(); reload(); } catch { }
  };
}

async function stockModal(p, reload) {
  const moves = await call('products/moves', undefined, { query: { id: p.id } });
  const T = { in: 'รับเข้า', out: 'เบิกออก', adjust: 'ปรับยอด', sale: 'ขาย', void: 'คืนจากยกเลิกบิล' };
  const m = modal(`${mhead('สต็อก: ' + p.name)}
    <p>คงเหลือ <b>${qtyFmt(p.stock)}</b></p>
    <form id="sf"><div class="tabs"><button type="button" class="on" data-t="in">รับเข้า</button><button type="button" data-t="out">เบิกออก</button><button type="button" data-t="adjust">ปรับยอด (นับจริง)</button></div>
      <div class="grid2"><input name="qty" type="number" step="0.01" min="0" inputmode="decimal" placeholder="จำนวน" required><input name="note" placeholder="หมายเหตุ เช่น เลขใบส่งของ"></div>
      <button class="btn primary block" style="margin-top:8px">บันทึก</button></form>
    <h3 style="margin-top:14px">ประวัติการเคลื่อนไหว</h3>
    <div class="scroll-x"><table class="t">${moves.map(x => `<tr><td>${thDate(x.created_at)}</td><td>${T[x.type] || esc(x.type)} ${esc(x.ref || '')}</td><td class="num ${+x.qty < 0 ? 'red' : 'green'}">${+x.qty > 0 ? '+' : ''}${qtyFmt(x.qty)}</td><td class="small">${esc(x.user_name || '')} ${esc(x.note || '')}</td></tr>`).join('') || '<tr><td class="empty">ยังไม่มี</td></tr>'}</table></div>`, { wide: true });
  let type = 'in';
  const f = $('#sf', m.el);
  $$('.tabs button', f).forEach(b => b.onclick = () => { type = b.dataset.t; $$('.tabs button', f).forEach(x => x.classList.toggle('on', x === b)); f.qty.placeholder = type === 'adjust' ? 'ยอดที่นับได้จริง' : 'จำนวน'; });
  f.onsubmit = async e => { e.preventDefault(); try { await call('products/stock', { product_id: p.id, type, ...formData(f) }); toast('บันทึกสต็อกแล้ว', 'ok'); m.close(); reload(); } catch { } };
}

/** จัดการหมวดหมู่: เพิ่ม/เปลี่ยนชื่อ/เรียงลำดับ/ลบ — เปิดได้จากหน้าขาย, หน้าสินค้า และฟอร์มสินค้า */
function categoryModal(cats, reload) {
  let changed = false;
  const m = modal(`${mhead('หมวดหมู่สินค้า')}
    <form id="cnf" class="row" style="margin-bottom:14px"><input name="name" class="grow" placeholder="ชื่อหมวดใหม่ เช่น ของหวาน" required maxlength="100" style="margin:0" autofocus><button class="btn primary">${icon('plus')} เพิ่มหมวด</button></form>
    <div class="stack" id="clist"></div>
    <p class="mute small" style="margin-top:12px">ตัวเลขคือลำดับที่แสดงในหน้าขาย (น้อยอยู่ก่อน) · ลบหมวดแล้วสินค้าในหมวดจะยังอยู่ แค่ไม่มีหมวด</p>`,
    { onClose: () => { if (changed) { refreshBoot(); reload?.(); } } });
  const draw = () => {
    $('#clist', m.el).innerHTML = cats.length ? cats.map(c => `<div class="row" style="flex-wrap:nowrap"><input class="grow" value="${esc(c.name)}" data-id="${c.id}" style="margin:0"><input type="number" value="${c.sort}" data-sort="${c.id}" style="width:64px;margin:0" title="ลำดับ"><button class="btn sm" data-save="${c.id}">บันทึก</button><button class="btn sm ghost red" data-del="${c.id}">ลบ</button></div>`).join('')
      : '<div class="empty">ยังไม่มีหมวดหมู่</div>';
    $$('[data-save]', m.el).forEach(b => b.onclick = async () => { const id = b.dataset.save; try { cats = (await call('categories/save', { id, name: $(`[data-id="${id}"]`, m.el).value, sort: $(`[data-sort="${id}"]`, m.el).value })).categories; changed = true; draw(); toast('บันทึกแล้ว', 'ok'); } catch { } });
    $$('[data-del]', m.el).forEach(b => b.onclick = async () => { if (await confirmBox('ลบหมวดนี้? (สินค้าในหมวดจะไม่ถูกลบ)', 'ลบ', true)) { cats = (await call('categories/delete', { id: b.dataset.del })).categories; changed = true; draw(); } });
  };
  draw();
  $('#cnf', m.el).onsubmit = async e => {
    e.preventDefault();
    const inp = e.target.name;
    try { cats = (await call('categories/save', { name: inp.value })).categories; changed = true; toast(`เพิ่มหมวด "${inp.value.trim()}" แล้ว`, 'ok'); inp.value = ''; inp.focus(); draw(); } catch { }
  };
}

/* =============== REPORTS =============== */
Views.reports = async (main) => {
  if (!isOnline()) { main.innerHTML = offlineBox('รายงาน'); return; }
  let from = today(), to = today();
  main.innerHTML = `<div class="page-head"><h2>รายงาน</h2></div>${dateRangeBar(from, to)}
    <div class="row section"><b>Export Excel:</b>
      <button class="btn sm primary" data-x="all">ทั้งหมด (6 sheet)</button><button class="btn sm" data-x="sales">บิล+ภาษีขาย</button><button class="btn sm" data-x="shifts">กะ</button><button class="btn sm" data-x="commission">ค่าคอม</button><button class="btn sm" data-x="stock">สต็อก</button>
      <button class="btn sm soft" id="lsum">ส่งสรุปเข้า LINE ตอนนี้</button></div>
    <div id="rep"></div>`;
  const load = async () => {
    const r = await call('reports/summary', undefined, { query: { from, to } });
    const T = r.totals, gp = +T.total - +T.vat - r.cost;
    const maxDay = Math.max(1, ...r.by_day.map(d => +d.total));
    const tbl = (head, rows) => `<div class="scroll-x"><table class="t"><thead><tr>${head.map((h, i) => `<th class="${i ? 'right' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="mute">ไม่มีข้อมูล</td></tr>`}</tbody></table></div>`;
    $('#rep', main).innerHTML = `
      <div class="stats">
        <div class="stat"><div class="k">ยอดขายสุทธิ</div><div class="v">฿${baht(T.total)}</div></div>
        <div class="stat"><div class="k">จำนวนบิล</div><div class="v">${T.bills}</div></div>
        <div class="stat"><div class="k">กำไรขั้นต้น (ไม่รวม VAT)</div><div class="v ${gp < 0 ? 'red' : 'green'}">฿${baht(gp)}</div></div>
        <div class="stat"><div class="k">เงินสด / โอน</div><div class="v small">${baht(T.cash)} / ${baht(T.transfer)}</div></div>
        <div class="stat"><div class="k">VAT ขาย</div><div class="v">฿${baht(T.vat)}</div></div>
        <div class="stat"><div class="k">ส่วนลด</div><div class="v">฿${baht(T.discount)}</div></div>
        <div class="stat"><div class="k">บิลยกเลิก</div><div class="v ${+r.voids.bills ? 'red' : ''}">${r.voids.bills} (฿${baht(r.voids.total)})</div></div>
      </div>
      <div class="cols">
        <div class="card section"><h3>ยอดขายรายวัน</h3><div class="bars">${r.by_day.map(d => `<div class="bar"><span style="min-width:80px">${thDate(d.d, false)}</span><i style="width:${(+d.total / maxDay * 60).toFixed(1)}%"></i><span class="num">${baht(d.total)}</span></div>`).join('') || '<p class="mute">ไม่มีข้อมูล</p>'}</div></div>
        <div class="card section"><h3>แยกตามวิธีชำระ</h3>${tbl(['วิธี', 'บิล', 'ยอด'], r.by_method.map(x => `<tr><td>${PAY_LABEL[x.pay_method] || esc(x.pay_method)}</td><td class="num">${x.bills}</td><td class="num">${baht(x.total)}</td></tr>`))}</div>
        <div class="card section"><h3>สินค้าขายดี</h3>${tbl(['สินค้า', 'จำนวน', 'ยอดขาย', 'กำไรขั้นต้น'], r.top.map(x => `<tr><td>${esc(x.name)}</td><td class="num">${qtyFmt(x.qty)}</td><td class="num">${baht(x.total)}</td><td class="num">${baht(+x.total - +x.cost)}</td></tr>`))}</div>
        <div class="card section"><h3>แยกตามแคชเชียร์</h3>${tbl(['แคชเชียร์', 'บิล', 'ยอด'], r.by_cashier.map(x => `<tr><td>${esc(x.name)}</td><td class="num">${x.bills}</td><td class="num">${baht(x.total)}</td></tr>`))}</div>
        <div class="card section"><h3>ค่าคอมพนักงาน</h3>${tbl(['พนักงาน', 'รายการ', 'ยอดบริการ', 'ค่าคอม'], r.commission.map(x => `<tr><td>${esc(x.name)}</td><td class="num">${x.items}</td><td class="num">${baht(x.sales)}</td><td class="num">${baht(x.commission)}</td></tr>`))}</div>
        <div class="card section"><h3>สินค้าใกล้หมด</h3>${tbl(['สินค้า', 'คงเหลือ', 'จุดเตือน'], r.low_stock.map(x => `<tr><td>${esc(x.name)}</td><td class="num red">${qtyFmt(x.stock)}</td><td class="num">${qtyFmt(x.low_stock)}</td></tr>`))}</div>
        <div class="card section"><h3>บิลที่ยกเลิก</h3>${tbl(['เลขที่', 'ยอด', 'โดย / เหตุผล'], (r.voided || []).map(x => `<tr><td>${esc(x.doc_no)}</td><td class="num">${baht(x.total)}</td><td class="small">${esc(x.void_by)}: ${esc(x.void_reason)}</td></tr>`))}</div>
      </div>`;
  };
  bindRange(main, (f, t) => { from = f; to = t; load(); });
  $$('[data-x]', main).forEach(b => b.onclick = () => {
    const u = new URL('api/', location.href);
    u.search = new URLSearchParams({ r: 'export', type: b.dataset.x, from, to, token: Store.ls.get('token') });
    location.href = u.href;
  });
  $('#lsum', main).onclick = async () => { const r = await call('line/summary', { date: to }); toast(r.ok ? 'ส่งสรุปเข้า LINE แล้ว' : 'ส่งไม่สำเร็จ: ' + r.message, r.ok ? 'ok' : 'err'); };
  load();
};

/* =============== SETTINGS =============== */
Views.settings = async (main) => {
  if (!isOnline()) { main.innerHTML = offlineBox('การตั้งค่า'); return; }
  const s = await call('settings');
  const owner = can('owner');
  const ro = owner ? '' : 'disabled';
  const inp = (k, label, attrs = '') => `<label>${label}<input name="${k}" value="${esc(s[k])}" ${attrs} ${ro}></label>`;
  const chk = (k, label) => `<label class="row"><input type="checkbox" name="${k}" ${s[k] === '1' ? 'checked' : ''} ${ro}> ${label}</label>`;
  const sel = (k, label, opts) => `<label>${label}<select name="${k}" ${ro}>${Object.entries(opts).map(([v, t]) => `<option value="${v}" ${s[k] === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  main.innerHTML = `<div class="page-head"><h2>ตั้งค่า</h2></div>${owner ? '' : '<div class="alert info">เฉพาะเจ้าของร้านที่แก้ไขการตั้งค่าได้</div>'}
  <form id="stf" class="cols">
    <div>
      <div class="card section form"><h3>ข้อมูลร้าน</h3>${inp('shop_name', 'ชื่อร้าน', 'required')}${inp('shop_address', 'ที่อยู่')}${inp('shop_phone', 'โทรศัพท์')}
        ${sel('business_type', 'ประเภทธุรกิจ', { retail: 'ร้านค้าปลีก / คาเฟ่', restaurant: 'ร้านอาหาร', service: 'สปา / คลินิก / ร้านตัดผม' })}
        ${chk('mod_tables', 'เปิดโมดูลร้านอาหาร (ผังโต๊ะ + QR สั่งเอง)')}${chk('mod_appointments', 'เปิดโมดูลจองคิว + ค่าคอม')}</div>
      <div class="card section form"><h3>ภาษีมูลค่าเพิ่ม / ใบเสร็จ</h3>${chk('vat_registered', 'จดทะเบียน VAT')}
        <div class="grid2">${inp('vat_rate', 'อัตรา VAT (%)', 'type="number" step="0.01" min="0"')}${sel('vat_mode', 'ราคาสินค้า', { include: 'รวม VAT แล้ว', exclude: 'บวก VAT เพิ่ม' })}</div>
        ${inp('tax_id', 'เลขประจำตัวผู้เสียภาษี 13 หลัก', 'inputmode="numeric" maxlength="13"')}${inp('branch', 'สาขา')}${inp('pos_reg_no', 'เลขที่อนุญาตเครื่อง POS (จากกรมสรรพากร)')}
        <div class="grid2">${inp('doc_prefix', 'อักษรนำหน้าเลขบิล', 'maxlength="3"')}${sel('receipt_width', 'ขนาดกระดาษ', { 58: '58 มม.', 80: '80 มม.' })}</div>
        ${inp('receipt_footer', 'ข้อความท้ายใบเสร็จ')}</div>
    </div>
    <div>
      <div class="card section form"><h3>PromptPay</h3>${inp('promptpay_id', 'เบอร์โทร / เลขบัตรประชาชน / เลขผู้เสียภาษี / e-Wallet', 'inputmode="numeric"')}${inp('promptpay_name', 'ชื่อบัญชีที่แสดงใต้ QR')}<div id="ppprev" class="qrbox"></div></div>
      <div class="card section form"><h3>ตรวจสลิป (EasySlip)</h3>${sel('slip_provider', 'ผู้ให้บริการ', { none: 'ไม่ใช้ (ตรวจด้วยตา)', easyslip: 'EasySlip API v2' })}
        ${inp('slip_api_key', 'API key', 'type="password" autocomplete="off"')}${chk('slip_match_account', 'ตรวจว่าบัญชีผู้รับตรงกับบัญชีที่ลงทะเบียนไว้ใน EasySlip')}</div>
      <div class="card section form"><h3>แจ้งเตือน LINE (Messaging API)</h3>
        ${inp('line_token', 'Channel access token', 'type="password" autocomplete="off"')}${inp('line_to', 'userId หรือ groupId ผู้รับ (ขึ้นต้นด้วย U หรือ C)')}
        ${chk('line_notify_low_stock', 'แจ้งเมื่อสต็อกถึงจุดแจ้งเตือน')}${chk('line_notify_void', 'แจ้งเมื่อมีการยกเลิกบิล')}${chk('line_notify_shift', 'แจ้งเมื่อปิดกะ')}
        <div class="row"><button type="button" class="btn sm" id="ltest" ${ro}>ทดสอบส่ง</button><button type="button" class="btn sm" id="lsum2">ส่งสรุปวันนี้</button></div></div>
      <div class="card section form"><h3>ความปลอดภัย</h3>${chk('void_needs_approval', 'แคชเชียร์ยกเลิกบิลต้องให้ผู้จัดการใส่ PIN อนุมัติ')}</div>
    </div>
    ${owner ? '<div style="grid-column:1/-1"><button class="btn primary lg block">บันทึกการตั้งค่า</button></div>' : ''}
  </form>
  ${owner ? '<div class="card section"><div class="row"><h3 class="grow">ผู้ใช้</h3><button class="btn sm primary" id="unew">+ เพิ่มผู้ใช้</button></div><div id="users"></div></div>' : ''}
  ${s.mod_tables === '1' ? '<div class="card section"><div class="row"><h3 class="grow">โต๊ะ</h3><button class="btn sm" id="tqrall2">พิมพ์ QR ทุกโต๊ะ</button><button class="btn sm primary" id="tnew">+ เพิ่มโต๊ะ</button></div><div id="tbls"></div></div>' : ''}`;

  const f = $('#stf', main);
  const pp = () => { const id = f.promptpay_id.value.replace(/\D/g, ''); $('#ppprev', main).innerHTML = id.length >= 10 ? QR.svg(PromptPay.payload(id, 1), 3) + '<div class="small mute">QR ทดสอบ 1 บาท — สแกนด้วยแอปธนาคารเพื่อตรวจชื่อบัญชี</div>' : ''; };
  f.promptpay_id.oninput = pp; pp();
  f.onsubmit = async e => {
    e.preventDefault();
    const d = formData(f);
    ['vat_registered', 'mod_tables', 'mod_appointments', 'slip_match_account', 'line_notify_low_stock', 'line_notify_void', 'line_notify_shift', 'void_needs_approval'].forEach(k => d[k] = d[k] ? '1' : '0');
    if (d.vat_registered === '1' && !/^\d{13}$/.test(d.tax_id)) return toast('จด VAT ต้องกรอกเลขผู้เสียภาษี 13 หลัก', 'err');
    try { const r = await call('settings/save', d); toast(r.changed.length ? 'บันทึกแล้ว' : 'ไม่มีการเปลี่ยนแปลง', 'ok'); await refreshBoot(); layout(); route(); } catch { }
  };
  $('#ltest', main).onclick = async () => { const r = await call('line/test', {}); toast(r.ok ? 'ส่งข้อความทดสอบแล้ว' : 'ส่งไม่สำเร็จ: ' + r.message, r.ok ? 'ok' : 'err'); };
  $('#lsum2', main).onclick = async () => { const r = await call('line/summary', { date: today() }); toast(r.ok ? 'ส่งสรุปแล้ว' : 'ส่งไม่สำเร็จ: ' + r.message, r.ok ? 'ok' : 'err'); };

  if (owner) {
    const loadUsers = async () => {
      const us = await call('users');
      $('#users', main).innerHTML = `<div class="scroll-x"><table class="t">${us.map(u => `<tr class="click ${+u.active ? '' : 'mute'}" data-u="${u.id}"><td><b>${esc(u.name)}</b><div class="small mute">${esc(u.username)}</div></td><td>${ROLE_TH[u.role]}</td><td>${+u.active ? '' : '<span class="badge">ปิดใช้งาน</span>'}</td></tr>`).join('')}</table></div>`;
      $$('[data-u]', main).forEach(tr => tr.onclick = () => userModal(us.find(u => String(u.id) === tr.dataset.u), loadUsers));
    };
    $('#unew', main).onclick = () => userModal({ role: 'cashier', active: 1 }, loadUsers);
    loadUsers();
  }
  if (s.mod_tables === '1') {
    const loadT = async () => {
      const ts = await call('tables');
      $('#tbls', main).innerHTML = `<div class="scroll-x"><table class="t">${ts.map(t => `<tr><td><input value="${esc(t.name)}" data-tn="${t.id}" style="min-width:80px"></td><td><input value="${esc(t.zone)}" data-tz="${t.id}" placeholder="โซน"></td><td><input type="number" value="${t.sort}" data-ts="${t.id}" style="width:70px"></td><td class="row" style="flex-wrap:nowrap"><button class="btn sm" data-tsave="${t.id}">บันทึก</button><button class="btn sm ghost red" data-tdel="${t.id}">ลบ</button></td></tr>`).join('')}</table></div>`;
      $$('[data-tsave]', main).forEach(b => b.onclick = async () => { const id = b.dataset.tsave; await call('tables/save', { id, name: $(`[data-tn="${id}"]`).value, zone: $(`[data-tz="${id}"]`).value, sort: $(`[data-ts="${id}"]`).value }); toast('บันทึกแล้ว', 'ok'); });
      $$('[data-tdel]', main).forEach(b => b.onclick = async () => { if (await confirmBox('ลบโต๊ะนี้?', 'ลบ', true)) { try { await call('tables/delete', { id: +b.dataset.tdel }); loadT(); } catch { } } });
    };
    $('#tqrall2', main).onclick = async () => printAllTableQR(await call('tables'));
    $('#tnew', main).onclick = async () => { const n = prompt('ชื่อโต๊ะ เช่น T7'); if (n) { await call('tables/save', { name: n, zone: '' }); loadT(); } };
    loadT();
  }
};

function userModal(u, reload) {
  const m = modal(`${mhead(u.id ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้')}
    <form id="uf">
      <label>ชื่อที่แสดง<input name="name" value="${esc(u.name)}" required autofocus></label>
      <label>ชื่อผู้ใช้ (ภาษาอังกฤษ)<input name="username" value="${esc(u.username)}" pattern="[a-z0-9_.]{2,30}" autocapitalize="off" required></label>
      <label>สิทธิ์<select name="role">${Object.entries(ROLE_TH).map(([k, v]) => `<option value="${k}" ${u.role === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>PIN 4-8 หลัก ${u.id ? '(เว้นว่างถ้าไม่เปลี่ยน)' : ''}<input name="pin" type="password" inputmode="numeric" pattern="\\d{4,8}" ${u.id ? '' : 'required'} autocomplete="new-password"></label>
      <label class="row"><input type="checkbox" name="active" ${+u.active ? 'checked' : ''}> ใช้งานได้</label>
      <button class="btn primary block">บันทึก</button>
    </form>`);
  $('#uf', m.el).onsubmit = async e => { e.preventDefault(); try { await call('users/save', { ...formData(e.target), id: u.id }); toast('บันทึกแล้ว', 'ok'); m.close(); reload(); refreshBoot(); } catch { } };
}

/* =============== AUDIT LOG =============== */
const AUDIT_TH = {
  login: 'เข้าสู่ระบบ', login_failed: 'เข้าสู่ระบบไม่ผ่าน', void: 'ยกเลิกบิล', void_denied: 'ยกเลิกบิลไม่ผ่านการอนุมัติ', price_change: 'เปลี่ยนราคา',
  stock_in: 'รับสินค้าเข้า', stock_out: 'เบิกสินค้าออก', stock_adjust: 'ปรับยอดสต็อก', cash_in: 'เงินเข้าลิ้นชัก', cash_out: 'เงินออกจากลิ้นชัก',
  shift_open: 'เปิดกะ', shift_close: 'ปิดกะ', user_create: 'เพิ่มผู้ใช้', user_update: 'แก้ไขผู้ใช้', settings: 'แก้ไขการตั้งค่า', export: 'Export รายงาน',
  tax_invoice: 'ออกใบกำกับภาษีเต็มรูป', slip_ok: 'ตรวจสลิปผ่าน', slip_fail: 'ตรวจสลิปไม่ผ่าน', table_move: 'ย้ายโต๊ะ', table_cancel: 'ปิดโต๊ะไม่เก็บเงิน',
  table_item_remove: 'ลบรายการอาหาร', appointment_cancel: 'ยกเลิกคิว', offline_sale_synced: 'sync บิลออฟไลน์', total_mismatch: 'ยอดเครื่องลูกไม่ตรง server',
};
Views.audit = async (main) => {
  if (!isOnline()) { main.innerHTML = offlineBox('Audit log'); return; }
  let from = addDays(today(), -6), to = today();
  main.innerHTML = `<div class="page-head"><h2>บันทึกการใช้งาน (Audit log)</h2></div>${dateRangeBar(from, to, '<select id="af" style="width:auto"><option value="">ทุกการกระทำ</option>' + Object.entries(AUDIT_TH).map(([k, v]) => `<option value="${k}">${v}</option>`).join('') + '</select>')}<div id="alog"></div>`;
  let list = [];
  const draw = () => {
    const f = $('#af', main).value;
    $('#alog', main).innerHTML = `<div class="card scroll-x"><table class="t"><thead><tr><th>เวลา</th><th>ผู้ใช้</th><th>การกระทำ</th><th>รายละเอียด</th></tr></thead><tbody>
      ${list.filter(a => !f || a.action === f).map(a => `<tr><td class="small">${thDate(a.created_at)}</td><td>${esc(a.user_name || '-')}</td><td><span class="badge ${/void|fail|denied|mismatch|cancel/.test(a.action) ? 'r' : ''}">${esc(AUDIT_TH[a.action] || a.action)}</span><div class="small mute">${esc(a.entity)} ${esc(a.entity_id)}</div></td><td class="small" style="word-break:break-all">${esc(a.detail || '')}<div class="mute">${esc(a.ip)}</div></td></tr>`).join('') || '<tr><td colspan="4" class="empty">ไม่มีข้อมูล</td></tr>'}
      </tbody></table></div>`;
  };
  const load = async () => { list = await call('audit', undefined, { query: { from, to } }); draw(); };
  bindRange(main, (f, t) => { from = f; to = t; load(); });
  $('#af', main).onchange = draw;
  load();
};
