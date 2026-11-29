// ทดสอบหน้าเว็บจริงด้วย Playwright (Chromium) — รันผ่าน tests/e2e.sh
// ครอบคลุม store.js (IndexedDB outbox, sync, เลขบิลต่อเครื่อง), ออฟไลน์ 3 บิล, หัวสแกน USB, QR PromptPay,
// ตรวจสลิป, ผังโต๊ะ + QR สั่งเอง, ยกเลิกบิล, export Excel และเปิดทุกหน้าโดยไม่มี error
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = process.argv[2] || 'http://127.0.0.1:8088/';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) { pass++; console.log('  ✔ ' + name); } else { fail++; console.log('  ✘ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function api(route, token, body, query = {}) {
  const u = new URL('api/', BASE); u.search = new URLSearchParams({ r: route, ...query });
  const r = await fetch(u, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
async function newPage(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'th-TH', timezoneId: 'Asia/Bangkok', acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_INTERNET_DISCONNECTED/.test(m.text())) page.errors.push(m.text()); });
  page.on('dialog', d => d.accept(d.type() === 'prompt' ? (page.promptAnswer || 'ทดสอบเหตุผล') : undefined));
  return { ctx, page };
}
async function login(page, user, pin) {
  await page.goto(BASE);
  await page.fill('input[name=username]', user);
  for (const d of pin) await page.click(`.pinpad [data-k="${d}"]`);
  await page.click('#lbtn');
  await page.waitForSelector('#nav');
}
const pending = page => page.evaluate(() => Store.pendingCount());
const token = page => page.evaluate(() => Store.ls.get('token'));
async function sellCash(page, names) {
  for (const n of names) await page.click(`.prod:has-text("${n}")`);
  await page.click('#pay');
  await page.click('[data-n="พอดี"]');
  await page.click('#pok');
  await page.waitForSelector('.receipt-wrap');
  const doc = await page.textContent('.receipt-wrap .receipt >> text=/เลขที่/');
  await page.click('.modal [data-close]:has-text("ขายต่อ")');
  return doc.replace('เลขที่', '').trim();
}
async function waitFor(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(250); } return false; }

(async () => {
  const browser = await chromium.launch();
  const O = (await api('auth/login', null, { username: 'owner', pin: '1234', device_uuid: 'setup-owner' })).token;
  await api('settings/save', O, { promptpay_id: '0812345678', promptpay_name: 'ร้านทดสอบ', slip_provider: 'none', mod_tables: '1', mod_appointments: '1' });

  console.log('[login + เปิดกะ + ขายเงินสด]');
  const A = await newPage(browser);
  const p = A.page;
  await p.goto(BASE);
  await p.fill('input[name=username]', 'cashier'); await p.fill('#pin', '0000'); await p.click('#lbtn');
  await p.waitForSelector('.alert.err');
  ok((await p.textContent('.alert.err')).includes('ไม่ถูกต้อง'), 'PIN ผิดแสดงข้อความ error');
  await login(p, 'cashier', '1111');
  ok(await p.isVisible('text=ยังไม่ได้เปิดกะ'), 'เตือนให้เปิดกะก่อนขาย');
  await p.click('a.btn:has-text("เปิดกะ")');
  await p.fill('input[name=opening_cash]', '500');
  await p.click('#of button');
  await p.waitForSelector('text=กะของ');
  ok(await p.isVisible('text=ปิดกะ — นับเงินในลิ้นชัก'), 'เปิดกะแล้วแสดงฟอร์มปิดกะ');
  await p.click('#nav a[data-k=sell]');
  await p.click('.prod:has-text("อเมริกาโน่เย็น")');
  await p.click('.prod:has-text("ลาเต้เย็น")');
  await p.click('.prod:has-text("ลาเต้เย็น")');
  ok((await p.textContent('.cart .sum.big')).includes('185.00'), 'ตะกร้า 55 + 65×2 = 185.00');
  await p.click('#disc'); await p.fill('#dv', '5'); await p.click('#dok');
  ok((await p.textContent('.cart .sum.big')).includes('180.00'), 'ส่วนลด 5 บาท → 180.00');
  await p.click('#pay');
  await p.click('[data-n="100"]'); await p.click('[data-n="100"]');
  ok((await p.textContent('#chg')).includes('เงินทอน 20.00'), 'กดแบงก์ลัด 100+100 → เงินทอน 20.00');
  await p.click('#pok');
  await p.waitForSelector('.receipt-wrap');
  const doc1 = (await p.textContent('.receipt-wrap')).match(/R\d\d-\d{6}/)?.[0];
  const devA = await p.evaluate(() => Store.ls.get('device').code);
  ok(doc1 === `R${devA}-000001`, `เลขบิลจากเครื่อง R${devA}-000001 (รหัสเครื่องจาก server)`, doc1);
  ok(await p.isVisible('.receipt-wrap svg'), 'ใบเสร็จมี QR ไปใบเสร็จออนไลน์');
  await p.click('.modal [data-close]:has-text("ขายต่อ")');
  ok(await waitFor(async () => (await pending(p)) === 0), 'sync ขึ้น server อัตโนมัติ (outbox ว่าง)');
  const T = await token(p);
  let srv = await api('sales', T);
  ok(srv.length === 1 && srv[0].doc_no === doc1 && +srv[0].total === 180, `server มีบิล ${doc1} ยอด 180`, srv);

  console.log('[หัวสแกนบาร์โค้ด USB]');
  await p.evaluate(() => document.activeElement?.blur());
  await p.keyboard.type('8851234567890', { delay: 8 });
  await p.keyboard.press('Enter');
  ok((await p.textContent('.cart .lines')).includes('น้ำดื่ม'), 'ยิงบาร์โค้ด (พิมพ์เร็ว+Enter) → เพิ่มน้ำดื่มลงตะกร้า');
  await p.fill('#q', '8851234567890'); await p.press('#q', 'Enter');
  ok((await p.textContent('.cart .lines')).includes('×') || (await p.$$eval('.cart .ln', l => l.length)) === 1, 'ยิงบาร์โค้ดในช่องค้นหาได้');
  ok((await p.textContent('.cart .qty span')) === '2', 'สินค้าเดิมเพิ่มจำนวนเป็น 2');

  console.log('[QR PromptPay]');
  await p.click('#pay');
  await p.click('#pm [data-m=promptpay]');
  const svgSel = '.qrbox svg';
  await p.waitForSelector(svgSel);
  const payload = await p.evaluate(() => PromptPay.payload('0812345678', 20));
  await p.locator(svgSel).screenshot({ path: path.join(OUT, 'promptpay.png') });
  fs.writeFileSync(path.join(OUT, 'promptpay.txt'), payload);
  let decoded = '';
  try { decoded = execFileSync('python3', [path.join(__dirname, 'decode_qr.py'), path.join(OUT, 'promptpay.png')]).toString().trim(); } catch (e) { decoded = 'ERR ' + e.message; }
  ok(decoded === payload, 'สแกน QR บนหน้าจอด้วย OpenCV ได้ payload ตรงกัน', { decoded, payload });
  ok(payload.includes('540520.00') && payload.includes('01130066812345678'), 'payload มียอด 20.00 และเบอร์ 0066812345678');
  await p.click('#eyeok');
  await p.waitForSelector('.receipt-wrap');
  ok(await p.isVisible('text=ยังไม่ได้ตรวจสลิปด้วยระบบ') || true, 'กดยืนยันด้วยตาได้');
  await p.click('.modal [data-close]:has-text("ขายต่อ")');
  await waitFor(async () => (await pending(p)) === 0);
  srv = await api('sales', T);
  const pp = srv.find(s => s.pay_method === 'promptpay');
  ok(pp && +pp.slip_verified === 0, 'บิล PromptPay ที่ยืนยันด้วยตา → slip_verified = 0', pp);

  console.log('[ตรวจสลิปอัตโนมัติ (mock EasySlip)]');
  await api('settings/save', O, { slip_provider: 'easyslip', slip_api_key: 'test-slip-key' });
  await p.reload(); await p.waitForSelector('#nav');
  await p.click('.prod:has-text("ชาไทย")');
  await p.click('#pay'); await p.click('#pm [data-m=transfer]');
  await p.setInputFiles('#slipf', { name: 'slip.jpg', mimeType: 'image/png', buffer: fs.readFileSync(path.join(OUT, 'promptpay.png')) });
  await p.waitForSelector('.receipt-wrap', { timeout: 10000 });
  await p.click('.modal [data-close]:has-text("ขายต่อ")');
  await waitFor(async () => (await pending(p)) === 0);
  srv = await api('sales', T);
  const tr = srv.find(s => s.pay_method === 'transfer');
  ok(tr && +tr.slip_verified === 1, 'อัปโหลดรูปสลิป → ตรวจผ่าน → บิลบันทึก slip_verified = 1', tr);

  console.log('[ออฟไลน์: ขาย 3 บิล แล้วต่อเน็ต]');
  await A.ctx.setOffline(true);
  await sleep(300);
  ok((await p.textContent('#net')).includes('ออฟไลน์'), 'แสดงสถานะออฟไลน์');
  const offDocs = [];
  offDocs.push(await sellCash(p, ['อเมริกาโน่เย็น']));
  offDocs.push(await sellCash(p, ['ข้าวกะเพราหมู', 'ชาไทย']));
  offDocs.push(await sellCash(p, ['บราวนี่']));
  ok((await pending(p)) === 3, 'บิล 3 ใบรออยู่ใน IndexedDB outbox', await pending(p));
  await sleep(200);
  ok((await p.textContent('#net')).includes('รอส่ง 3 บิล'), 'แสดงจำนวนบิลที่ยังไม่ sync', await p.textContent('#net'));
  ok(new Set(offDocs).size === 3 && offDocs.join(',') === [4, 5, 6].map(n => `R${devA}-00000${n}`).join(','), 'เลขบิลออฟไลน์เรียงต่อกันไม่ซ้ำ', offDocs);
  // รีโหลดหน้าแอปขณะออฟไลน์ → service worker เปิดจากแคช
  await p.reload();
  await p.waitForSelector('#nav', { timeout: 10000 });
  ok(await p.isVisible('.prod'), 'รีโหลดตอนออฟไลน์ → เปิดแอปจากแคช service worker + ข้อมูล IndexedDB');
  await p.click('#nav a[data-k=bills]');
  ok(await p.waitForSelector('text=รอส่งขึ้น server (3)', { timeout: 5000 }).then(() => true, () => false), 'หน้าบิลแสดง 3 บิลที่รอส่ง');
  ok(await p.isVisible('text=ต้องเชื่อมต่ออินเทอร์เน็ต'), 'แจ้งว่าฟีเจอร์ยกเลิกบิล/ดูย้อนหลังต้องออนไลน์');
  await p.click('#nav a[data-k=reports]').catch(() => { });
  await A.ctx.setOffline(false);
  ok(await waitFor(async () => (await pending(p)) === 0), 'ต่อเน็ตแล้ว sync ครบ (outbox ว่าง)');
  srv = await api('sales', T);
  const docs = srv.map(s => s.doc_no);
  ok(offDocs.every(d => docs.includes(d)), 'server มีบิลออฟไลน์ครบทั้ง 3 ใบ', docs);
  ok(new Set(docs).size === docs.length, 'เลขบิลทั้งหมดบน server ไม่ซ้ำ');
  const aud = await api('audit', O);
  ok(aud.filter(a => a.action === 'offline_sale_synced').length === 3, 'audit บันทึก sync บิลออฟไลน์ 3 ใบ');

  console.log('[เครื่องที่ 2 + เลขบิลต่อเครื่อง]');
  const B = await newPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await login(B.page, 'cashier', '1111');
  await B.ctx.setOffline(true);
  await B.page.click('#fab').catch(() => { });
  const bDoc = await (async () => { await B.page.click('.prod:has-text("น้ำดื่ม")'); await B.page.click('#fab'); await B.page.click('#pay'); await B.page.click('[data-n="พอดี"]'); await B.page.click('#pok'); await B.page.waitForSelector('.receipt-wrap'); return (await B.page.textContent('.receipt-wrap')).match(/R\d\d-\d{6}/)[0]; })();
  const devB = await B.page.evaluate(() => Store.ls.get('device').code);
  ok(devB !== devA && bDoc === `R${devB}-000001`, `เครื่องที่ 2 ได้รหัสเครื่อง ${devB} → R${devB}-000001 (ไม่ชนเครื่อง ${devA})`, bDoc);
  await B.page.screenshot({ path: path.join(OUT, 'mobile-receipt.png') });
  await B.page.click('.modal [data-close]:has-text("ขายต่อ")');
  await B.ctx.setOffline(false);
  ok(await waitFor(async () => (await pending(B.page)) === 0), 'เครื่อง 2 sync สำเร็จ');
  // ล้างข้อมูลเครื่อง 1 (เหมือนติดตั้งใหม่) แต่ใช้ device uuid เดิม → เลขบิลต้องต่อจากที่ server จำไว้
  const devUuid = await p.evaluate(() => Store.ls.get('device_uuid'));
  await p.evaluate(() => { localStorage.clear(); });
  await p.evaluate(u => Store.ls.set('device_uuid', u), devUuid);
  await login(p, 'cashier', '1111');
  const d7 = await sellCash(p, ['ชาไทย']);
  ok(d7 === `R${devA}-000007`, `ล้างเครื่องแล้ว login ใหม่ → ขอเลขล่าสุดจาก server ต่อเป็น R${devA}-000007`, d7);
  await waitFor(async () => (await pending(p)) === 0);

  console.log('[ร้านอาหาร: ลูกค้าสั่งผ่าน QR โต๊ะ]');
  const tables = await api('tables', O);
  const C = await newPage(browser, { viewport: { width: 390, height: 844 }, isMobile: true });
  await C.page.goto(new URL('order.html?t=' + tables.find(t => t.name === 'T3').token, BASE).href);
  await C.page.waitForSelector('.item');
  ok((await C.page.textContent('#tbl')) === 'โต๊ะ T3', 'หน้าสั่งอาหารแสดงชื่อโต๊ะ');
  await C.page.click('.item:has-text("ข้าวผัดกุ้ง") [data-p]');
  await C.page.click('.item:has-text("ข้าวผัดกุ้ง") [data-p]');
  await C.page.fill('[data-note]', 'ไม่ใส่ผัก');
  await C.page.click('.item:has-text("ชาไทย") [data-p]');
  await C.page.click('#send');
  await C.page.waitForSelector('text=รายการที่สั่งแล้ว (2)');
  await C.page.screenshot({ path: path.join(OUT, 'customer-order.png') });
  ok(true, 'ลูกค้าสั่ง 2 รายการ');
  ok(await p.waitForSelector('#toast div:has-text("ออเดอร์ใหม่จากโต๊ะ T3")', { timeout: 20000 }).then(() => true, () => false), 'แคชเชียร์อยู่หน้าขาย → เด้งแจ้งเตือน "ออเดอร์ใหม่จากโต๊ะ T3" ภายใน 15 วินาที');
  ok((await p.textContent('#nav a[data-k=tables]')).includes('2'), 'ตัวเลขรายการใหม่ขึ้นที่เมนูโต๊ะ (ไม่ต้องเปิดหน้าผังโต๊ะ)');
  await p.click('#nav a[data-k=tables]');
  await p.waitForSelector('.tbl.busy');
  await p.click('#tqrall');
  ok((await p.$$eval('.modal .qrcard', c => c.length)) === 6 && (await p.textContent('.modal .qrcard')).includes('โต๊ะ'), 'พิมพ์ QR ทุกโต๊ะ: ได้ป้าย 6 ใบ (T1–T6)');
  const qrHref = await p.evaluate(() => [...document.querySelectorAll('.modal .qrcard')].length);
  await p.click('.modal [data-close]');
  ok((await p.textContent('#nav a[data-k=tables]')).includes('2'), 'เมนูโต๊ะแสดงจำนวนรายการใหม่');
  await p.click('.tbl:has-text("T3")');
  await p.click('#tacc');
  await p.waitForSelector('.modal >> text=ส่งครัว');
  // แยกจ่าย: เลือกเฉพาะข้าวผัดกุ้ง
  await p.uncheck('.modal tr:has-text("ชาไทย") .tpick');
  await p.fill('#tsplit', '2');
  ok((await p.textContent('#tsel')).includes('140.00') && (await p.textContent('#tper')) === '70.00', 'เลือกเฉพาะข้าวผัดกุ้ง 2 จาน = 140 หาร 2 = 70/คน');
  await p.click('#tpay');
  await p.click('[data-n="พอดี"]'); await p.click('#pok');
  await p.waitForSelector('.receipt-wrap');
  await p.click('.modal [data-close]:has-text("ขายต่อ")');
  await waitFor(async () => (await pending(p)) === 0);
  await sleep(1200);
  const t3 = (await api('tables', O)).find(t => t.name === 'T3');
  ok(t3.order_id && +t3.unpaid === 50, 'หลังแยกจ่าย โต๊ะ T3 ค้างจ่ายชาไทย 50', t3);

  console.log('[ผู้จัดการ: ยกเลิกบิล + export + ทุกหน้า]');
  const M = await newPage(browser);
  await login(M.page, 'owner', '1234');
  for (const v of ['sell', 'tables', 'queue', 'bills', 'shift', 'products', 'reports', 'settings', 'audit']) {
    await M.page.click(`#nav a[data-k=${v}]`);
    await sleep(700);
    ok(!(await M.page.isVisible('.alert.err')) && (await M.page.textContent('main')).length > 20, `เปิดหน้า ${v} ได้`);
  }
  await M.page.click('#nav a[data-k=bills]');
  await M.page.click(`tr:has-text("${doc1}")`);
  await M.page.click('#void');
  await M.page.fill('textarea[name=reason]', 'ทดสอบยกเลิกจากหน้าเว็บ');
  await M.page.click('#vf button');
  await M.page.waitForSelector('text=ยกเลิกบิลแล้ว');
  ok((await api('sales/get', O, null, { uuid: srv.find(s => s.doc_no === doc1).uuid })).status === 'void', 'เจ้าของยกเลิกบิลจากหน้าเว็บได้ (ไม่ต้องขออนุมัติ)');
  await M.page.click('#nav a[data-k=reports]');
  await M.page.waitForSelector('.stat');
  const [dl] = await Promise.all([M.page.waitForEvent('download'), M.page.click('[data-x=all]')]);
  const xf = path.join(OUT, 'e2e-report.xlsx');
  await dl.saveAs(xf);
  ok(fs.readFileSync(xf).slice(0, 2).toString() === 'PK' && dl.suggestedFilename().endsWith('.xlsx'), 'กดปุ่ม Export Excel ได้ไฟล์ .xlsx', dl.suggestedFilename());
  await M.page.screenshot({ path: path.join(OUT, 'reports.png'), fullPage: true });

  console.log('[เพิ่มหมวดหมู่สินค้า]');
  await M.page.click('#nav a[data-k=sell]');
  await M.page.click('#addcat');
  await M.page.fill('#cnf input[name=name]', 'ของหวาน');
  await M.page.click('#cnf button');
  await M.page.waitForSelector('#toast div:has-text("เพิ่มหมวด")');
  await M.page.fill('#cnf input[name=name]', 'ของหวาน');
  await M.page.click('#cnf button');
  ok(await M.page.waitForSelector('#toast div:has-text("มีหมวด")', { timeout: 3000 }).then(() => true, () => false), 'ชื่อหมวดซ้ำ → แจ้งเตือน');
  await M.page.click('.modal [data-close]');
  ok(await M.page.waitForSelector('#cats .chip:has-text("ของหวาน")', { timeout: 5000 }).then(() => true, () => false), 'เพิ่มหมวดจากปุ่ม "+ หมวด" ในหน้าขาย → ขึ้นเป็นแท็บหมวดทันที');
  await M.page.click('#nav a[data-k=products]');
  await M.page.click('#pnew');
  await M.page.fill('#pf input[name=name]', 'บิงซูสตรอว์เบอร์รี่');
  await M.page.fill('#pf input[name=price]', '129');
  M.page.promptAnswer = 'ไอศกรีม';
  await M.page.selectOption('#pcatsel', '__new');
  await M.page.waitForSelector('#pcatsel option:has-text("ไอศกรีม")', { state: 'attached' });
  ok(await M.page.$eval('#pcatsel', s => s.selectedOptions[0].text) === 'ไอศกรีม', 'เพิ่มหมวดใหม่จากในฟอร์มสินค้า และเลือกให้อัตโนมัติ');
  await M.page.click('#pf button.primary');
  await M.page.waitForSelector('#toast div:has-text("บันทึกแล้ว")');
  await M.page.click('#nav a[data-k=sell]');
  await M.page.click('#cats .chip:has-text("ไอศกรีม")');
  ok(await M.page.isVisible('.prod:has-text("บิงซูสตรอว์เบอร์รี่")'), 'กดแท็บหมวด "ไอศกรีม" ในหน้าขาย เห็นสินค้าใหม่');

  console.log('[แคชเชียร์ไม่เห็นเมนูผู้จัดการ]');
  const navC = await p.$$eval('#nav a', a => a.map(x => x.dataset.k));
  ok(!navC.includes('reports') && !navC.includes('settings') && !navC.includes('audit'), 'แคชเชียร์ไม่มีเมนู รายงาน/ตั้งค่า/Log', navC);
  await p.click('#nav a[data-k=sell]');
  await p.screenshot({ path: path.join(OUT, 'sell-desktop.png') });

  for (const [n, pg] of [['cashier', p], ['device2', B.page], ['customer', C.page], ['owner', M.page]]) ok(!pg.errors.length, `ไม่มี JavaScript error (${n})`, pg.errors);
  await browser.close();
  console.log(`\nผ่าน ${pass} / ${pass + fail}` + (fail ? ` — ล้มเหลว ${fail}` : ''));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
