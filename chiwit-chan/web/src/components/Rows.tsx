import { useMemo, type ReactNode } from 'react';
import { useStore } from '../store';
import { useSheet } from './Sheet';
import { EventForm, GoalForm, HabitForm, TaskForm, TxForm } from './Forms';
import { catLabel } from '../lib/cats';
import { addD, fmtD, fmtDY, hm, parseD, TH_D, today } from '../lib/date';
import { baht } from '../lib/money';
import { streak } from '../lib/schedule';
import type { EventItem, Goal, Habit, Task, Transaction } from '../api/types';

export function List<T>({ items, render, empty }: { items: T[]; render: (x: T) => ReactNode; empty: ReactNode }) {
  return items.length ? <ul className="list">{items.map(render)}</ul> : <p className="empty">{empty}</p>;
}

const REPEAT_LABEL: Record<string, string> = { daily: 'ทุกวัน', weekdays: 'จ–ศ', weekly: 'ทุกสัปดาห์' };

export function TaskRow({ t }: { t: Task }) {
  const { save, rows } = useStore();
  const { open } = useSheet();
  const td = today();
  const late = !t.done && !!t.due_date && t.due_date < td;
  const when = t.due_date ? (t.due_date === td ? 'วันนี้' : fmtDY(t.due_date)) + (t.due_time ? ' ' + hm(t.due_time) : '') : 'ไม่กำหนดวัน';
  const toggle = () => void save('tasks', { id: t.id, done: !t.done, done_at: t.done ? null : new Date().toISOString() });
  return (
    <li className={`row ${t.done ? 'done' : ''} ${t.priority === 2 && !t.done ? 'pri2' : ''}`}>
      <button className="chk" type="button" onClick={toggle} aria-label={t.done ? 'ยังไม่เสร็จ' : 'ทำเสร็จ'}><i>{t.done ? '✓' : ''}</i></button>
      <div className="main" role="button" tabIndex={0} onClick={() => open(<TaskForm item={t} />)}
        onKeyDown={(e) => { if (e.key === 'Enter') open(<TaskForm item={t} />); }}>
        <div className="t">{t.title}</div>
        <div className={`s ${late ? 'late' : ''}`}>
          {late ? 'เลยกำหนด · ' : ''}
          {[when, catLabel(rows.categories, t.category_id, t.subcategory_id), t.place].filter(Boolean).join(' · ')}
          {t.remind_min != null ? ' · 🔔' : ''}
        </div>
      </div>
    </li>
  );
}

export function EventRow({ e }: { e: EventItem }) {
  const { open } = useSheet();
  return (
    <li className="row">
      <div className="time num">{hm(e.start_time) || '—'}</div>
      <div className="main" role="button" tabIndex={0} onClick={() => open(<EventForm item={e} />)}
        onKeyDown={(k) => { if (k.key === 'Enter') open(<EventForm item={e} />); }}>
        <div className="t">{e.title}</div>
        <div className="s">{[e.end_time ? 'ถึง ' + hm(e.end_time) : '', e.place, REPEAT_LABEL[e.repeat] || ''].filter(Boolean).join(' · ')}</div>
      </div>
    </li>
  );
}

export function GoalRow({ g }: { g: Goal }) {
  const { save } = useStore();
  const { open } = useSheet();
  const p = Math.min(100, Math.round((100 * Number(g.current || 0)) / Math.max(1, Number(g.target || 1))));
  return (
    <li className="row">
      <div className="main" role="button" tabIndex={0} onClick={() => open(<GoalForm item={g} />)}
        onKeyDown={(k) => { if (k.key === 'Enter') open(<GoalForm item={g} />); }}>
        <div className="t">{g.title}</div>
        <div className="s">
          <span className="num">{Number(g.current || 0).toLocaleString('th-TH')} / {Number(g.target || 0).toLocaleString('th-TH')}</span>{' '}
          {g.unit} · {p}%{g.deadline ? ' · ภายใน ' + fmtDY(g.deadline) : ''}
        </div>
        <div className="bar"><i style={{ width: `${p}%` }} /></div>
      </div>
      <button className="plus1" type="button" aria-label="เพิ่ม 1" onClick={() => void save('goals', { id: g.id, current: Number(g.current || 0) + 1 })}>+1</button>
    </li>
  );
}

/** map habit_id → Set ของวันที่ติ๊กแล้ว */
export function useHabitDays() {
  const { rows } = useStore();
  return useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of Object.values(rows.habit_logs)) {
      if (!m.has(l.habit_id)) m.set(l.habit_id, new Set());
      m.get(l.habit_id)!.add(l.day);
    }
    return m;
  }, [rows.habit_logs]);
}

export function HabitRow({ h, days, full }: { h: Habit; days: Set<string>; full?: boolean }) {
  const { save, remove } = useStore();
  const { open } = useSheet();
  const td = today();
  const on = days.has(td);
  const st = streak(days, td, addD);
  const toggle = (day: string) => {
    if (days.has(day)) void remove('habit_logs', { habit_id: h.id, day });
    else void save('habit_logs', { habit_id: h.id, day });
  };
  return (
    <li className={`row ${on ? 'done' : ''}`}>
      <button className="chk" type="button" onClick={() => toggle(td)} aria-label="ทำแล้ววันนี้"><i>{on ? '✓' : ''}</i></button>
      <div className="main">
        <div className="t" style={{ textDecoration: 'none' }} role="button" tabIndex={0}
          onClick={() => open(<HabitForm item={h} />)} onKeyDown={(k) => { if (k.key === 'Enter') open(<HabitForm item={h} />); }}>{h.title}</div>
        <div className="streak">{st ? `🔥 ต่อเนื่อง ${st} วัน` : 'เริ่มวันนี้เลย'}</div>
        {full && (
          <div className="hab">
            {Array.from({ length: 7 }, (_, i) => addD(td, i - 6)).map((d) => (
              <button key={d} type="button" className={`${days.has(d) ? 'y' : ''} ${d === td ? 'td' : ''}`}
                aria-label={fmtD(d)} aria-pressed={days.has(d)} onClick={() => toggle(d)}>{TH_D[parseD(d).getDay()]}</button>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

export function TxRow({ t }: { t: Transaction }) {
  const { rows } = useStore();
  const { open } = useSheet();
  const inc = t.type === 'in';
  const cat = catLabel(rows.categories, t.category_id, t.subcategory_id);
  const acct = t.account_id ? rows.accounts[t.account_id]?.name : '';
  return (
    <li className="row">
      <div className="main" role="button" tabIndex={0} onClick={() => open(<TxForm item={t} />)}
        onKeyDown={(k) => { if (k.key === 'Enter') open(<TxForm item={t} />); }}>
        <div className="t">{t.note || cat || (inc ? 'รายรับ' : 'รายจ่าย')}</div>
        <div className="s">{[cat, fmtDY(t.date), acct, t.recurring_id ? 'ประจำ' : t.subscription_id ? 'สมาชิก' : ''].filter(Boolean).join(' · ')}</div>
      </div>
      <div className={`r num ${inc ? 'in' : ''}`}>{inc ? '+' : '−'}{baht(t.amount)}</div>
    </li>
  );
}
