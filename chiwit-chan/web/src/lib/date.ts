// วันที่ทั้งหมดใช้เวลาท้องถิ่นของเครื่อง (ผู้ใช้ไทย = Asia/Bangkok)
// ห้ามใช้ toISOString() แปลงวันที่ เพราะจะกลายเป็น UTC และวันเลื่อนได้ช่วง 00:00–07:00

export const TH_DAY = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const TH_D = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
export const TH_M = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม',
  'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const TH_MS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export const pad = (n: number | string) => String(n).padStart(2, '0');

/** Date → 'YYYY-MM-DD' ตามเวลาท้องถิ่น */
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 'YYYY-MM-DD' → Date เที่ยงคืนเวลาท้องถิ่น (ไม่ใช้ new Date(string) ที่ตีความเป็น UTC) */
export const parseD = (s: string) => {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const addD = (s: string, n: number) => {
  const d = parseD(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};

export const today = () => ymd(new Date());
export const nowHM = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** วันจันทร์ของสัปดาห์ */
export const weekStart = (s: string) => addD(s, -((parseD(s).getDay() + 6) % 7));

/** จำนวนวันระหว่างสองวัน (b - a) */
export const daysBetween = (a: string, b: string) =>
  Math.round((parseD(b).getTime() - parseD(a).getTime()) / 864e5);

/** ปี พ.ศ. */
export const beYear = (y: number) => y + 543;

/** '19 ธ.ค.' */
export const fmtD = (s?: string | null) => {
  if (!s) return '';
  const d = parseD(s);
  return `${d.getDate()} ${TH_MS[d.getMonth()]}`;
};

/** '19 ธ.ค. 69' (ปี พ.ศ. 2 หลัก) — ใช้เมื่อไม่ใช่ปีปัจจุบัน */
export const fmtDY = (s?: string | null) => {
  if (!s) return '';
  const d = parseD(s);
  const y = d.getFullYear();
  return y === new Date().getFullYear() ? fmtD(s) : `${fmtD(s)} ${String(beYear(y)).slice(2)}`;
};

/** '19 ธันวาคม 2569' */
export const fmtLong = (s: string) => {
  const d = parseD(s);
  return `${d.getDate()} ${TH_M[d.getMonth()]} ${beYear(d.getFullYear())}`;
};

/** 'YYYY-MM' → 'ธันวาคม 2569' */
export const fmtMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return `${TH_M[m - 1]} ${beYear(y)}`;
};

export const addMonth = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

/** timestamptz (ISO จากเซิร์ฟเวอร์) → 'YYYY-MM-DD' ตามเวลาท้องถิ่น */
export const tsToYmd = (iso: string) => ymd(new Date(iso));

/** '14:00:00' → '14:00' */
export const hm = (t?: string | null) => (t ? t.slice(0, 5) : '');
