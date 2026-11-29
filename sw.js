/* ขายคล่อง POS service worker — แคชหน้าแอปให้เปิดได้ตอนออฟไลน์ (ข้อมูลบิลเก็บใน IndexedDB โดย store.js) */
const VERSION = 'kk-v3';
const SHELL = [
  './', 'index.html', 'order.html', 'manifest.webmanifest',
  'assets/app.css', 'assets/qr.js', 'assets/store.js', 'assets/app.js', 'assets/views.js', 'assets/order.js',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  // ฟอนต์จาก Google Fonts: cache-first เพื่อให้หน้าตาเหมือนเดิมตอนออฟไลน์
  if (/^https:\/\/fonts\.(googleapis|gstatic)\.com$/.test(url.origin)) {
    e.respondWith(caches.open(VERSION).then(async c => (await c.match(req)) || fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; })).catch(() => new Response('', { status: 503 })));
    return;
  }
  if (url.origin !== location.origin) return;
  // API, ใบเสร็จออนไลน์ และหน้าติดตั้ง: ใช้เครือข่ายเสมอ (store.js จัดการตอนออฟไลน์เอง)
  if (url.pathname.includes('/api/') || url.pathname.endsWith('.php')) return;
  // หน้าแอปและไฟล์ static: stale-while-revalidate — เปิดจากแคชทันที แล้วอัปเดตเบื้องหลัง
  e.respondWith(caches.open(VERSION).then(async cache => {
    const key = req.mode === 'navigate' && !url.pathname.endsWith('order.html') ? 'index.html' : req;
    const hit = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });
    const net = fetch(req).then(res => { if (res.ok && res.type === 'basic') cache.put(key, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || new Response('ออฟไลน์', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }));
});
