/* ขายคล่อง POS — API client + offline storage (IndexedDB) + background sync */
const Store = (() => {
  const API = 'api/';
  let dbp = null;

  function idb() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('khaiklong', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('kv');
        d.createObjectStore('outbox', { keyPath: 'uuid' });
        d.createObjectStore('receipts', { keyPath: 'uuid' });
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const d = await idb();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      const out = fn(s);
      t.oncomplete = () => res(out && 'result' in out ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  }
  const kvGet = k => tx('kv', 'readonly', s => s.get(k));
  const kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));
  const all = store => tx(store, 'readonly', s => s.getAll());
  const put = (store, v) => tx(store, 'readwrite', s => s.put(v));
  const del = (store, k) => tx(store, 'readwrite', s => s.delete(k));

  /* ---------- session ---------- */
  const ls = {
    get: k => { try { return JSON.parse(localStorage.getItem('kk_' + k)); } catch { return null; } },
    set: (k, v) => localStorage.setItem('kk_' + k, JSON.stringify(v)),
    del: k => localStorage.removeItem('kk_' + k),
  };
  function deviceUuid() {
    let u = ls.get('device_uuid');
    if (!u) { u = uuid(); ls.set('device_uuid', u); }
    return u;
  }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  }

  /* ---------- HTTP ---------- */
  class ApiError extends Error { constructor(msg, code, status) { super(msg); this.code = code; this.status = status; } }

  async function api(route, body, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const t = ls.get('token');
    if (t) headers.Authorization = 'Bearer ' + t;
    let res;
    try {
      res = await fetch(API + '?r=' + route + (opts.query ? '&' + new URLSearchParams(opts.query) : ''), {
        method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw new ApiError('ออฟไลน์ เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', 'offline', 0);
    }
    let j = {};
    try { j = await res.json(); } catch { }
    if (!res.ok) {
      if (res.status === 401 && route !== 'auth/login') { ls.del('token'); location.reload(); }
      throw new ApiError(j.message || 'เกิดข้อผิดพลาด (' + res.status + ')', j.error, res.status);
    }
    return j;
  }

  async function login(username, pin) {
    const r = await api('auth/login', { username, pin, device_uuid: deviceUuid(), device_name: navigator.userAgent.match(/\(([^;)]+)/)?.[1] || 'เครื่อง POS' });
    ls.set('token', r.token);
    ls.set('device', r.device);
    ls.set('seq', Math.max(ls.get('seq') || 0, r.device.last_seq));
    return r;
  }
  async function logout() {
    try { await api('auth/logout', {}); } catch { }
    ls.del('token');
    await kvSet('boot', null);
  }

  /** Load bootstrap from server, fall back to cached copy when offline. */
  async function boot() {
    try {
      const b = await api('bootstrap');
      ls.set('seq', Math.max(ls.get('seq') || 0, b.device?.last_seq || 0));
      // keep local stock decrements of unsynced sales
      const pending = await all('outbox');
      pending.forEach(s => s.items.forEach(it => {
        const p = b.products.find(x => x.id == it.product_id);
        if (p && +p.track_stock) p.stock = +p.stock - it.qty;
      }));
      await kvSet('boot', b);
      return { ...b, offline: false };
    } catch (e) {
      if (e.code !== 'offline') throw e;
      const b = await kvGet('boot');
      if (!b) throw e;
      return { ...b, offline: true };
    }
  }

  /* ---------- sales: always saved locally first ---------- */
  function nextDocNo(prefix) {
    const seq = (ls.get('seq') || 0) + 1;
    ls.set('seq', seq);
    const dev = ls.get('device') || { code: '00' };
    return { seq, doc_no: `${prefix || 'R'}${dev.code}-${String(seq).padStart(6, '0')}` };
  }

  async function saveSale(sale) {
    await put('outbox', sale);
    await put('receipts', { ...sale, _savedAt: Date.now() });
    const boot = await kvGet('boot');
    if (boot) {
      sale.items.forEach(it => {
        const p = boot.products.find(x => x.id == it.product_id);
        if (p && +p.track_stock) p.stock = +p.stock - it.qty;
      });
      await kvSet('boot', boot);
    }
    sync();   // fire and forget
    return sale;
  }

  let syncing = null;
  function sync() {
    if (syncing) return syncing;
    syncing = (async () => {
      try {
        const pending = await all('outbox');
        if (!pending.length || !ls.get('token')) return { sent: 0 };
        pending.sort((a, b) => a.seq - b.seq);
        const r = await api('sync', { sales: pending.map(s => ({ ...s, offline: s._offline ? 1 : 0 })) });
        let sent = 0;
        for (const res of r.results) {
          if (res.ok) {
            await del('outbox', res.uuid); sent++;
            const rec = pending.find(p => p.uuid === res.uuid);
            if (rec) await put('receipts', { ...rec, id: res.id, doc_no: res.doc_no, synced: true, _savedAt: Date.now() });
          }
        }
        const boot = await kvGet('boot');
        if (boot && r.products) {
          const left = await all('outbox');
          r.products.forEach(sp => {
            const p = boot.products.find(x => x.id == sp.id);
            if (p) p.stock = +sp.stock - left.reduce((n, s) => n + s.items.filter(i => i.product_id == sp.id).reduce((a, i) => a + +i.qty, 0), 0);
          });
          await kvSet('boot', boot);
        }
        return { sent, failed: r.results.filter(x => !x.ok) };
      } catch (e) {
        return { sent: 0, error: e };
      } finally {
        setTimeout(() => { syncing = null; }, 0);
        document.dispatchEvent(new CustomEvent('kk:sync'));
      }
    })();
    return syncing;
  }

  async function pendingCount() { return (await all('outbox')).length; }
  async function recentReceipts() {
    const r = await all('receipts');
    const cutoff = Date.now() - 3 * 864e5;
    for (const x of r) if (x._savedAt < cutoff) await del('receipts', x.uuid);
    return r.filter(x => x._savedAt >= cutoff).sort((a, b) => b._savedAt - a._savedAt);
  }

  window.addEventListener('online', () => sync());
  setInterval(() => { if (navigator.onLine) sync(); }, 30000);

  return { api, login, logout, boot, saveSale, sync, pendingCount, recentReceipts, nextDocNo, uuid, ls, kvGet, kvSet, ApiError };
})();
