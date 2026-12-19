import { useState } from 'react';
import { useStore } from '../store';
import { useSheet } from '../components/Sheet';
import { TxForm } from '../components/Forms';
import { List, TxRow } from '../components/Rows';
import { addMonth, fmtMonth, today } from '../lib/date';
import { baht } from '../lib/money';
import { monthTx, spendByCat, sumType } from '../lib/stats';

export default function Money() {
  const { list, rows } = useStore();
  const { open } = useSheet();
  const [ym, setYm] = useState(today().slice(0, 7));
  const l = monthTx(list('transactions'), ym)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const inc = sumType(l, 'in');
  const out = sumType(l, 'out');
  const { cats, subs } = spendByCat(l);
  const cl = [...cats.entries()].sort((a, b) => b[1] - a[1]);
  const mx = Math.max(1, ...cl.map(([, v]) => v));
  const name = (id: string) => rows.categories[id]?.name || 'ไม่มีหมวด';

  return (
    <>
      <section className="hero"><div className="wrap">
        <div className="mnav">
          <button type="button" onClick={() => setYm(addMonth(ym, -1))} aria-label="เดือนก่อน">‹</button>
          <b>{fmtMonth(ym)}</b>
          <button type="button" onClick={() => setYm(addMonth(ym, 1))} aria-label="เดือนถัดไป">›</button>
        </div>
        <div className="money">
          <div><b className="num">{baht(inc)}</b><span>รายรับ</span></div>
          <div><b className="num">{baht(out)}</b><span>รายจ่าย</span></div>
          <div><b className="num">{baht(inc - out)}</b><span>คงเหลือ</span></div>
        </div>
      </div></section>
      <div className="wrap">
        <div className="qa">
          <button type="button" className="chip" onClick={() => open(<TxForm preset={{ type: 'out' }} />)}>+ รายจ่าย</button>
          <button type="button" className="chip" onClick={() => open(<TxForm preset={{ type: 'in' }} />)}>+ รายรับ</button>
        </div>

        <h2>ใช้จ่ายตามหมวด</h2>
        {cl.length ? cl.map(([c, v]) => (
          <div className="cat" key={c || 'none'}>
            <span>{name(c)}</span>
            <div className="bar"><i style={{ width: `${((100 * v) / mx).toFixed(1)}%` }} /></div>
            <span className="num">{baht(v)}</span>
            {subs.get(c) && (
              <div className="subs">
                {[...subs.get(c)!.entries()].sort((a, b) => b[1] - a[1]).map(([s, x]) => `${name(s)} ${baht(x)}`).join(' · ')}
              </div>
            )}
          </div>
        )) : <p className="empty">เดือนนี้ยังไม่มีรายจ่าย</p>}

        <h2>รายการ <small>{l.length} รายการ</small></h2>
        <List items={l} render={(t) => <TxRow key={t.id} t={t} />} empty="ยังไม่มีรายการในเดือนนี้" />
      </div>
    </>
  );
}
