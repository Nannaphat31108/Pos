import type { EventItem, Habit, HabitLog, Task, Transaction } from '../api/types';
import { addD, daysBetween, tsToYmd, weekStart } from './date';
import { eventsOn } from './schedule';

export const sumType = (l: Transaction[], type: 'in' | 'out') =>
  l.filter((t) => t.type === type).reduce((s, t) => s + Number(t.amount || 0), 0);

export const monthTx = (l: Transaction[], ym: string) => l.filter((t) => t.date.startsWith(ym));

/** รายจ่ายต่อหมวดใหญ่ (category_id → ยอด) และต่อหมวดย่อย */
export function spendByCat(l: Transaction[]) {
  const cats = new Map<string, number>();
  const subs = new Map<string, Map<string, number>>();
  for (const t of l) {
    if (t.type !== 'out') continue;
    const k = t.category_id || '';
    const v = Number(t.amount || 0);
    cats.set(k, (cats.get(k) || 0) + v);
    if (t.subcategory_id) {
      if (!subs.has(k)) subs.set(k, new Map());
      const m = subs.get(k)!;
      m.set(t.subcategory_id, (m.get(t.subcategory_id) || 0) + v);
    }
  }
  return { cats, subs };
}

export interface WeekStats {
  start: string;
  end: string;
  out: number;
  inc: number;
  done: number;
  habitPct: number | null;
  events: number;
  top: [string, number][];
}

/** สรุปสัปดาห์ (จันทร์–อาทิตย์) offset 0 = สัปดาห์นี้, -1 = สัปดาห์ก่อน */
export function weekStats(
  d: { tx: Transaction[]; tasks: Task[]; events: EventItem[]; habits: Habit[]; logs: HabitLog[] },
  todayStr: string, offset = 0,
): WeekStats {
  const start = addD(weekStart(todayStr), 7 * offset);
  const end = addD(start, 6);
  const tx = d.tx.filter((x) => x.date >= start && x.date <= end);
  const done = d.tasks.filter((x) => {
    if (!x.done || !x.done_at) return false;
    const day = tsToYmd(x.done_at);
    return day >= start && day <= end;
  }).length;
  const days = Math.min(7, daysBetween(start, todayStr < end ? todayStr : end) + 1);
  const hits = d.logs.filter((l) => l.day >= start && l.day <= addD(start, days - 1)).length;
  const { cats } = spendByCat(tx);
  let events = 0;
  for (let i = 0; i < 7; i++) events += eventsOn(d.events, addD(start, i)).length;
  return {
    start, end, out: sumType(tx, 'out'), inc: sumType(tx, 'in'), done,
    habitPct: d.habits.length && days > 0 ? Math.round((100 * hits) / (d.habits.length * days)) : null,
    events, top: [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
  };
}
