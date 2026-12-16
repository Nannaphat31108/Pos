// ทดสอบแอปทันงาน (tanngan/) ด้วย Playwright: node tests/tanngan_e2e.js http://127.0.0.1:8088/tanngan/
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs');
const B = process.argv[2] || 'http://127.0.0.1:8088/tanngan/';
const OUT = path.join(__dirname, 'out', 'tanngan'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('  ✔ ' + n); } else { fail++; console.log('  ✘ ' + n + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };
const S = p => p.evaluate(() => JSON.parse(localStorage.getItem('tanngan.v1')));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], locale: 'th-TH', timezoneId: 'Asia/Bangkok' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|Failed to load/.test(m.text()) && errs.push(m.text()));
  p.on('dialog', d => d.accept());

  console.log('[เริ่มใช้งานครั้งแรก]');
  await p.goto(B); await p.waitForSelector('.hello');
  ok(await p.isVisible('text=ยินดีต้อนรับสู่ทันงาน'), 'ไม่มีข้อมูล → แสดงการ์ดต้อนรับ');
  await p.screenshot({ path: OUT + '/0-welcome.png' });

  console.log('[สร้างโปรเจกต์ + งาน]');
  await p.click('#w-proj');
  await p.fill('input[name=client]', 'Glowy Skin'); await p.fill('input[name=title]', 'รีวิวเซรั่ม');
  await p.fill('input[name=clips]', '10'); await p.selectOption('select[name=feeType]', 'per'); await p.fill('input[name=amount]', '1000');
  const dl = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 4); return d.toISOString().slice(0, 10); });
  await p.fill('input[name=deadline]', dl);
  await p.click('#pf button.primary');
  let s = await S(p);
  ok(s.projects.length === 1 && s.projects[0].rate === 1000 && s.projects[0].clips === 10, 'สร้างโปรเจกต์ต่อคลิป 10 × 1,000');
  ok(s.money.length === 1 && s.money[0].status === 'pending' && s.money[0].amount === 10000, 'สร้างรายการค้างรับ 10,000 อัตโนมัติ');
  ok(s.tasks.some(t => t.kind === 'deliver' && t.due === dl), 'สร้างงาน "ส่งงานทั้งหมด" ตามกำหนดส่ง');
  ok(await p.isVisible('.risk'), 'ยังไม่เคยทำคลิป แต่เหลือ 10 คลิปใน 5 วัน → แจ้งเตือนเสี่ยงส่งไม่ทัน');

  await p.click('#fab'); await p.click('[data-q=task]');
  await p.fill('#tf input[name=title]', 'ส่งคลิป #1-2'); await p.click('#kinds [data-k=deliver]');
  await p.selectOption('#tf select[name=projectId]', { label: 'Glowy Skin · รีวิวเซรั่ม' });
  await p.fill('#tf input[name=clips]', '2');
  await p.click('#tf button.primary');
  ok(await p.isVisible('.task:has-text("ส่งคลิป #1-2")'), 'เพิ่มงานจากปุ่ม + แล้วขึ้นในเช็กลิสต์วันนี้');
  ok((await p.textContent('.kpi.due b')) === '1', 'ช่อง "ครบวันนี้" = 1');
  await p.click('.task:has-text("ส่งคลิป #1-2") [data-done]');
  s = await S(p);
  ok(s.projects[0].done === 2 && s.progress.length === 1, 'ติ๊กงานส่งคลิป → นับคลิปที่ส่งแล้วในโปรเจกต์ 2/10 อัตโนมัติ');
  ok((await p.textContent('.kpi.done b')) === '1', 'ช่อง "ทำเสร็จ" = 1');

  console.log('[เลื่อนวัน]');
  await p.click('[data-addtask]'); await p.fill('#tf input[name=title]', 'ตัดต่อคลิป 3'); await p.click('#tf button.primary');
  await p.click('.task:has-text("ตัดต่อคลิป 3") [data-later]'); await p.click('.sheet [data-n="1"]');
  s = await S(p);
  const tmr = await p.evaluate(() => addDays(today(), 1));
  ok(s.tasks.find(t => t.title === 'ตัดต่อคลิป 3').due === tmr, 'เลื่อนงานไปพรุ่งนี้');

  console.log('[การเงิน]');
  await p.click('[data-tab=money]');
  await p.click('[data-m=owed]');
  ok((await p.textContent('.hero .big')).includes('10,000'), 'ค้างรับ ฿10,000');
  await p.click('[data-paid]');
  await p.fill('#mf input[name=amount]', '4000'); await p.selectOption('#mf select[name=whtRate]', '3');
  await p.click('#mf button.primary');
  s = await S(p);
  const paid = s.money.find(m => m.status === 'paid'), pend = s.money.find(m => m.status === 'pending');
  ok(paid?.amount === 4000 && paid.wht === 120 && pend?.amount === 6000, 'รับบางส่วน 4,000 (หัก 3% = 120) ยังค้าง 6,000', s.money);
  await p.click('[data-m=sum]');
  ok((await p.textContent('.hero .big')).includes('4,000'), 'สรุปเดือนนี้: รับแล้ว ฿4,000');
  await p.click('.hero [data-add=out]');
  await p.fill('#mf input[name=amount]', '500'); await p.selectOption('#mf select[name=category]', 'อุปกรณ์'); await p.click('#mf button.primary');
  ok((await p.textContent('.tiles .tile:nth-child(4) b')).includes('3,500'), 'กำไรก่อนภาษี 4,000 − 500 = 3,500');
  await p.click('#setgoal'); await p.fill('#gv', '20000'); await p.click('#gok');
  ok((await p.textContent('.goal')).includes('ขาดอีก ฿16,000'), 'ตั้งเป้า 20,000 → ขาดอีก 16,000');
  await p.click('[data-m=tax]');
  ok((await p.textContent('.taxrow:nth-child(2)')).includes('4,000') && (await p.textContent('.hero')).includes('120'), 'หน้าภาษี: เงินได้ 4,000 หัก ณ ที่จ่าย 120 → ได้คืน');
  const taxCalc = await p.evaluate(() => [thaiTax(150000), thaiTax(300000), thaiTax(500000), thaiTax(1000000)]);
  ok(JSON.stringify(taxCalc) === JSON.stringify([0, 7500, 27500, 115000]), 'ภาษีขั้นบันได: 150k=0, 300k=7,500, 500k=27,500, 1M=115,000', taxCalc);

  console.log('[โอกาสงาน]');
  await p.click('[data-tab=leads]'); await p.click('#newl');
  await p.fill('#lf input[name=name]', 'NutriPlus'); await p.fill('#lf input[name=budget]', '15000'); await p.click('#lf button.primary');
  ok(await p.isVisible('.col:first-child .lead:has-text("NutriPlus")'), 'เพิ่มลูกค้าเข้าคอลัมน์ "ติดต่อเข้ามา"');
  await p.click('.lead:has-text("NutriPlus")'); await p.click('#stg [data-s=won]'); await p.click('#lf button.primary');
  await p.waitForSelector('#pf'); await p.click('#pf button.primary');
  s = await S(p);
  ok(s.projects.some(x => x.client === 'NutriPlus' && x.fee === 15000) && s.leads[0].projectId, 'ได้งาน → สร้างเป็นโปรเจกต์ค่าจ้าง 15,000 ต่อได้ทันที');

  console.log('[ข้อมูลตัวอย่าง + ทุกหน้า + สำรองข้อมูล]');
  await p.click('[data-tab=me]'); await p.click('#wipe');
  await p.click('#demo');
  await p.waitForSelector('.brief');
  ok((await p.textContent('.brief')).includes('ตามเงิน') && (await p.isVisible('.risk')), 'ข้อมูลตัวอย่าง: สรุปเช้านี้ + เตือนงานเสี่ยง');
  await p.screenshot({ path: OUT + '/1-today.png', fullPage: true });
  await p.click('.week .day:last-child'); ok(await p.isVisible('.day.on'), 'เลือกวันในแถบสัปดาห์ได้');
  await p.click('.week .day.today');
  for (const [t, f] of [['jobs', '2-jobs'], ['leads', '3-leads'], ['money', '4-money'], ['me', '6-me']]) { await p.click(`[data-tab=${t}]`); await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}/${f}.png`, fullPage: true }); }
  await p.click('[data-tab=money]'); await p.click('[data-m=tax]'); await p.screenshot({ path: OUT + '/5-tax.png', fullPage: true });
  await p.click('[data-tab=jobs]'); await p.click('.proj'); await p.waitForSelector('#plus1'); await p.screenshot({ path: OUT + '/7-project.png' });
  await p.click('.sheet [data-x]');
  await p.click('#fab'); await p.screenshot({ path: OUT + '/8-quickadd.png' }); await p.click('.sheet [data-x]');
  await p.click('[data-tab=me]');
  const [dlf] = await Promise.all([p.waitForEvent('download'), p.click('#bk')]);
  const bkp = path.join(OUT, 'backup.json'); await dlf.saveAs(bkp);
  const bk = JSON.parse(fs.readFileSync(bkp, 'utf8'));
  ok(bk.projects.length >= 4 && bk.money.length > 5, 'สำรองข้อมูลเป็นไฟล์ JSON ได้');
  await p.click('#wipe'); await p.setInputFiles('#rs', bkp);
  await p.waitForTimeout(300);
  ok((await S(p)).projects.length === bk.projects.length, 'นำเข้าไฟล์สำรองแล้วข้อมูลกลับมาครบ');

  console.log('[ออฟไลน์ + เดสก์ท็อป]');
  await p.reload(); await p.waitForTimeout(800);
  await ctx.setOffline(true); await p.reload(); await p.waitForSelector('.hello', { timeout: 8000 }).catch(() => { });
  ok(await p.isVisible('.hello'), 'ปิดเน็ตแล้วเปิดแอปได้จากแคช');
  await ctx.setOffline(false);
  const d = await (await b.newContext({ viewport: { width: 1366, height: 860 }, locale: 'th-TH' })).newPage();
  d.on('pageerror', e => errs.push(e.message));
  await d.goto(B); await d.evaluate(s => localStorage.setItem('tanngan.v1', s), JSON.stringify(bk)); await d.reload(); await d.waitForSelector('.brief');
  await d.screenshot({ path: OUT + '/9-desktop.png' });
  await d.click('[data-tab=money]'); await d.waitForTimeout(300); await d.screenshot({ path: OUT + '/10-desktop-money.png' });
  ok(errs.length === 0, 'ไม่มี JavaScript error', errs);
  await b.close();
  console.log(`\nผ่าน ${pass} / ${pass + fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
