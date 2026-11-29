/* Tiny QR Code generator — byte mode, ECC level M, versions 1–10 (up to ~213 bytes).
   Enough for PromptPay payloads, table-order links and e-receipt links. No dependencies.
   Usage: QR.svg('text', 6) -> '<svg ...>'   |   QR.matrix('text') -> boolean[][] */
const QR = (() => {
  // version: [ecCodewordsPerBlock, group1Blocks, group1DataCw, group2Blocks, group2DataCw]  (level M)
  const EC = { 1: [10, 1, 16, 0, 0], 2: [16, 1, 28, 0, 0], 3: [26, 1, 44, 0, 0], 4: [18, 2, 32, 0, 0], 5: [24, 2, 43, 0, 0],
    6: [16, 4, 27, 0, 0], 7: [18, 4, 31, 0, 0], 8: [22, 2, 38, 2, 39], 9: [22, 3, 36, 2, 37], 10: [26, 4, 43, 1, 44] };
  const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };

  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function rsGen(n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const ng = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); }
      g = ng;
    }
    return g;
  }
  function rsEncode(data, n) {
    const g = rsGen(n), res = new Array(n).fill(0);
    for (const d of data) {
      const f = d ^ res.shift(); res.push(0);
      for (let i = 0; i < n; i++) res[i] ^= mul(g[i + 1], f);
    }
    return res;
  }

  function encodeData(bytes) {
    let ver = 0;
    for (let v = 1; v <= 10; v++) {
      const e = EC[v], cap = e[1] * e[2] + e[3] * e[4];
      if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap * 8) { ver = v; break; }
    }
    if (!ver) throw new Error('ข้อมูลยาวเกินไปสำหรับ QR');
    const e = EC[ver], cap = e[1] * e[2] + e[3] * e[4];
    const bits = [];
    const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    push(4, 4); push(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach(b => push(b, 8));
    push(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const cw = [];
    for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0; cw.length < cap; p ^= 1) cw.push(p ? 0x11 : 0xec);

    // split into blocks, add EC, interleave
    const blocks = [];
    let k = 0;
    for (let g = 0; g < 2; g++) for (let b = 0; b < e[1 + g * 2]; b++) {
      const d = cw.slice(k, k + e[2 + g * 2]); k += d.length;
      blocks.push({ d, ec: rsEncode(d, e[0]) });
    }
    const out = [];
    const maxD = Math.max(...blocks.map(b => b.d.length));
    for (let i = 0; i < maxD; i++) blocks.forEach(b => { if (i < b.d.length) out.push(b.d[i]); });
    for (let i = 0; i < e[0]; i++) blocks.forEach(b => out.push(b.ec[i]));
    return { ver, codewords: out };
  }

  const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
  ];

  function build(ver, codewords, mask) {
    const size = ver * 4 + 17;
    const m = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { m[y][x] = dark; fn[y][x] = true; };

    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const al = ALIGN[ver];
    al.forEach((ay, i) => al.forEach((ax, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));

    // format bits (ECC M = 00)
    const data = (0 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const fb = ((data << 10) | rem) ^ 0x5412;
    const bit = (v, i) => ((v >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(fb, i));
    set(8, 7, bit(fb, 6)); set(8, 8, bit(fb, 7)); set(7, 8, bit(fb, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(fb, i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(fb, i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(fb, i));
    set(8, size - 8, true);

    if (ver >= 7) {
      let r = ver;
      for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const vb = (ver << 12) | r;
      for (let i = 0; i < 18; i++) {
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        set(a, b, bit(vb, i)); set(b, a, bit(vb, i));
      }
    }

    // data placement (zig-zag)
    const bits = [];
    codewords.forEach(c => { for (let i = 7; i >= 0; i--) bits.push((c >>> i) & 1); });
    let idx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
        const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - v : v;
        if (fn[y][x]) continue;
        const b = idx < bits.length ? bits[idx++] === 1 : false;
        m[y][x] = b !== MASKS[mask](x, y);
      }
    }
    return m;
  }

  function penalty(m) {
    const n = m.length; let p = 0, dark = 0;
    const lines = [];
    for (let y = 0; y < n; y++) { lines.push(m[y]); lines.push(m.map(r => r[y])); }
    for (const l of lines) {
      let run = 1;
      for (let i = 1; i <= n; i++) {
        if (i < n && l[i] === l[i - 1]) run++;
        else { if (run >= 5) p += run - 2; run = 1; }
      }
      const s = l.map(b => (b ? 1 : 0)).join('');
      p += 40 * ((s.match(/(?=10111010000)/g) || []).length + (s.match(/(?=00001011101)/g) || []).length);
    }
    for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
    m.forEach(r => r.forEach(b => { if (b) dark++; }));
    p += 10 * Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5);
    return p;
  }

  function matrix(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    const { ver, codewords } = encodeData(bytes);
    let best = null, bestP = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const mm = build(ver, codewords, mask), p = penalty(mm);
      if (p < bestP) { bestP = p; best = mm; }
    }
    return best;
  }

  function svg(text, scale = 6, quiet = 4) {
    const m = matrix(text), n = m.length, s = n + quiet * 2;
    let d = '';
    m.forEach((r, y) => r.forEach((b, x) => { if (b) d += `M${x + quiet},${y + quiet}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s * scale}" height="${s * scale}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  return { matrix, svg };
})();

/* PromptPay (EMVCo / Thai QR Payment) payload. id = phone (10 digits), national/tax ID (13) or e-wallet (15). */
const PromptPay = (() => {
  const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
  function crc16(str) {
    let crc = 0xffff;
    for (const b of new TextEncoder().encode(str)) {
      crc ^= b << 8;
      for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }
  function payload(id, amount) {
    id = String(id || '').replace(/\D/g, '');
    let acc;
    if (id.length >= 15) acc = f('03', id);
    else if (id.length === 13) acc = f('02', id);
    else acc = f('01', ('0000000000000' + id.replace(/^0/, '66')).slice(-13));
    const hasAmt = amount && amount > 0;
    let p = f('00', '01') + f('01', hasAmt ? '12' : '11') + f('29', f('00', 'A000000677010111') + acc) + f('53', '764');
    if (hasAmt) p += f('54', Number(amount).toFixed(2));
    p += f('58', 'TH') + '6304';
    return p + crc16(p);
  }
  return { payload, crc16 };
})();

if (typeof module !== 'undefined') module.exports = { QR, PromptPay };
