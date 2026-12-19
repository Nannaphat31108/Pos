import { describe, expect, it } from 'vitest';
import { buildIcs } from '../ics';
import type { EventItem, Task } from '../../api/types';

const e: EventItem = {
  id: 'e1', title: 'เรียน, คาบเช้า', date: '2026-12-21', start_time: '09:00', end_time: '10:30', repeat: 'weekdays',
  place: 'ห้อง 301', remind_min: 15, note: '', created_at: '', updated_at: '',
};
const k: Task = {
  id: 't1', title: 'ส่งรายงาน', due_date: '2026-12-22', due_time: '14:00', priority: 2, remind_min: 60, category_id: null,
  subcategory_id: null, place: '', note: 'บรรทัด1\nบรรทัด2', done: false, done_at: null, created_at: '', updated_at: '',
};

describe('ไฟล์ .ics', () => {
  const { data, count } = buildIcs([e, { ...e, id: 'old', repeat: '', date: '2026-01-01' }], [k, { ...k, id: 'd', done: true }], '2026-12-19', new Date(Date.UTC(2026, 11, 19, 8, 0, 0)));
  it('นับเฉพาะรายการที่ยังไม่ผ่าน และงานที่ยังไม่เสร็จ', () => expect(count).toBe(2));
  it('ใช้เวลาไทยและทำซ้ำ จ–ศ', () => {
    expect(data).toContain('DTSTART;TZID=Asia/Bangkok:20261221T090000');
    expect(data).toContain('DTEND;TZID=Asia/Bangkok:20261221T103000');
    expect(data).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
    expect(data).toContain('DTSTAMP:20261219T080000Z');
  });
  it('escape อักขระพิเศษและการเตือน', () => {
    expect(data).toContain('SUMMARY:เรียน\\, คาบเช้า');
    expect(data).toContain('DESCRIPTION:บรรทัด1\\nบรรทัด2');
    expect(data).toContain('TRIGGER:-PT15M');
    expect(data).toContain('TRIGGER:-PT60M');
  });
  it('ใช้ CRLF และพับบรรทัดไม่เกิน 75 ไบต์', () => {
    const lines = data.split('\r\n');
    expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});
