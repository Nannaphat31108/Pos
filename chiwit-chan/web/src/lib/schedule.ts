import type { EventItem, Task } from '../api/types';
import { parseD } from './date';

/** นัดนี้เกิดขึ้นในวัน day ไหม (รองรับทำซ้ำ) */
export function occurs(e: Pick<EventItem, 'date' | 'repeat'>, day: string): boolean {
  if (!e.date || day < e.date) return false;
  if (!e.repeat) return e.date === day;
  if (e.repeat === 'daily') return true;
  const w = parseD(day).getDay();
  if (e.repeat === 'weekdays') return w > 0 && w < 6;
  if (e.repeat === 'weekly') return w === parseD(e.date).getDay();
  return false;
}

export const eventsOn = (events: EventItem[], day: string) =>
  events.filter((e) => occurs(e, day)).sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));

export const sortTasks = (l: Task[]) =>
  [...l].sort((a, b) =>
    Number(a.done) - Number(b.done) ||
    ((a.due_date || '9') + (a.due_time || '')).localeCompare((b.due_date || '9') + (b.due_time || '')) ||
    b.priority - a.priority);

/** จำนวนวันที่ทำต่อเนื่อง ถ้าวันนี้ยังไม่ติ๊กให้นับจากเมื่อวาน */
export function streak(days: Set<string>, todayStr: string, addD: (s: string, n: number) => string): number {
  let n = 0;
  let d = todayStr;
  if (!days.has(d)) d = addD(d, -1);
  while (days.has(d)) { n++; d = addD(d, -1); }
  return n;
}
