import type { ReactNode } from 'react';
import type { Category, CatGroup } from '../api/types';
import { mainCats, subCats } from '../lib/cats';

export function Fld({ label, children }: { label: string; children: ReactNode }) {
  return <label className="fld"><span>{label}</span>{children}</label>;
}

export const Two = ({ children }: { children: ReactNode }) => <div className="two">{children}</div>;

export const REMIND_OPTS: [string, string][] = [
  ['', 'ไม่เตือน'], ['0', 'ตรงเวลา'], ['15', 'ก่อน 15 นาที'], ['60', 'ก่อน 1 ชั่วโมง'], ['1440', 'ก่อน 1 วัน'],
];

export function Select({ value, onChange, options, id }: {
  value: string; onChange: (v: string) => void; options: [string, string][]; id?: string;
}) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

/** เลือกหมวดใหญ่ + หมวดย่อย */
export function CatPicker({ cats, grp, catId, subId, onChange, allowNone }: {
  cats: Category[]; grp: CatGroup; catId: string | null; subId: string | null;
  onChange: (catId: string | null, subId: string | null) => void; allowNone?: boolean;
}) {
  const mains = mainCats(cats, grp);
  const subs = subCats(cats, catId);
  return (
    <Two>
      <Fld label="หมวด">
        <select value={catId || ''} onChange={(e) => onChange(e.target.value || null, null)}>
          {(allowNone || !catId) && <option value="">— ไม่มีหมวด —</option>}
          {mains.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Fld>
      <Fld label="หมวดย่อย">
        <select value={subId || ''} onChange={(e) => onChange(catId, e.target.value || null)} disabled={!subs.length}>
          <option value="">— ไม่ระบุ —</option>
          {subs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Fld>
    </Two>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

const TH_DAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** ช่องวันที่แบบ native + ข้อความวันที่ภาษาไทย ปี พ.ศ. (ตัวเลือกวันที่ของเบราว์เซอร์แสดงตามภาษาเครื่อง บังคับเป็น พ.ศ. ไม่ได้) */
export function DateInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  let hint = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    hint = `${TH_DAYS[dt.getDay()]} ${d} ${TH_MON[m - 1]} ${y + 543}`;
  }
  return (
    <label className="fld"><span>{label}</span>
      <input type="date" value={value} onChange={(e) => onChange(e.target.value)} />
      <small className="be">{hint || 'ไม่ระบุ'}</small>
    </label>
  );
}
