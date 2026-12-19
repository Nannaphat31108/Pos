import { describe, expect, it } from 'vitest';
import { eventsOn, occurs, sortTasks, streak } from '../schedule';
import { addD } from '../date';
import type { EventItem, Task } from '../../api/types';

const ev = (p: Partial<EventItem>): EventItem => ({
  id: Math.random().toString(), title: 'x', date: '2026-12-14', start_time: null, end_time: null, repeat: '',
  place: '', remind_min: null, note: '', created_at: '', updated_at: '', ...p,
});

describe('นัดทำซ้ำ', () => {
  it('ไม่ซ้ำ: เฉพาะวันนั้น', () => {
    expect(occurs(ev({}), '2026-12-14')).toBe(true);
    expect(occurs(ev({}), '2026-12-15')).toBe(false);
  });
  it('ทุกวัน: ตั้งแต่วันเริ่ม', () => {
    expect(occurs(ev({ repeat: 'daily' }), '2026-12-13')).toBe(false);
    expect(occurs(ev({ repeat: 'daily' }), '2027-03-01')).toBe(true);
  });
  it('จันทร์–ศุกร์', () => {
    expect(occurs(ev({ repeat: 'weekdays' }), '2026-12-18')).toBe(true); // ศุกร์
    expect(occurs(ev({ repeat: 'weekdays' }), '2026-12-19')).toBe(false); // เสาร์
  });
  it('ทุกสัปดาห์: วันเดียวกันของสัปดาห์', () => {
    expect(occurs(ev({ repeat: 'weekly' }), '2026-12-21')).toBe(true);
    expect(occurs(ev({ repeat: 'weekly' }), '2026-12-22')).toBe(false);
  });
  it('เรียงตามเวลาเริ่ม', () => {
    const l = eventsOn([ev({ title: 'b', start_time: '14:00' }), ev({ title: 'a', start_time: '09:00' })], '2026-12-14');
    expect(l.map((x) => x.title)).toEqual(['a', 'b']);
  });
});

describe('งานและนิสัย', () => {
  const t = (p: Partial<Task>): Task => ({
    id: '', title: '', due_date: null, due_time: null, priority: 1, remind_min: null, category_id: null,
    subcategory_id: null, place: '', note: '', done: false, done_at: null, created_at: '', updated_at: '', ...p,
  });
  it('งานค้างก่อนงานเสร็จ ใกล้กำหนดก่อน ความสำคัญสูงก่อน', () => {
    const l = sortTasks([t({ title: 'done', done: true }), t({ title: 'nodate' }), t({ title: 'low', due_date: '2026-12-20', priority: 0 }),
      t({ title: 'high', due_date: '2026-12-20', priority: 2 }), t({ title: 'early', due_date: '2026-12-19' })]);
    expect(l.map((x) => x.title)).toEqual(['early', 'high', 'low', 'nodate', 'done']);
  });
  it('นับวันต่อเนื่อง (วันนี้ยังไม่ติ๊กก็ไม่ขาด)', () => {
    expect(streak(new Set(['2026-12-17', '2026-12-18', '2026-12-19']), '2026-12-19', addD)).toBe(3);
    expect(streak(new Set(['2026-12-17', '2026-12-18']), '2026-12-19', addD)).toBe(2);
    expect(streak(new Set(['2026-12-16']), '2026-12-19', addD)).toBe(0);
  });
});
