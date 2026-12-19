import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addD, addMonth, daysBetween, fmtD, fmtLong, fmtMonth, parseD, today, tsToYmd, weekStart, ymd } from '../date';

describe('วันที่ตามเวลาท้องถิ่น (Asia/Bangkok)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ช่วง 00:00–07:00 ต้องเป็นวันของไทย ไม่ใช่วันของ UTC', () => {
    vi.setSystemTime(new Date('2026-12-19T18:30:00Z')); // 01:30 น. วันที่ 20 ธ.ค. เวลาไทย
    expect(today()).toBe('2026-12-20');
    expect(new Date().toISOString().slice(0, 10)).toBe('2026-12-19'); // ตัวอย่างว่าทำไมห้ามใช้ toISOString
  });

  it('parseD/ymd ไป-กลับได้ตรง', () => {
    expect(ymd(parseD('2027-01-01'))).toBe('2027-01-01');
  });

  it('addD ข้ามเดือน/ปี และปีอธิกสุรทิน', () => {
    expect(addD('2026-12-31', 1)).toBe('2027-01-01');
    expect(addD('2028-02-28', 1)).toBe('2028-02-29');
    expect(addD('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('weekStart เป็นวันจันทร์', () => {
    expect(weekStart('2026-12-19')).toBe('2026-12-14'); // เสาร์ → จันทร์
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // อาทิตย์
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
  });

  it('แสดงปีเป็น พ.ศ.', () => {
    expect(fmtLong('2026-12-19')).toBe('19 ธันวาคม 2569');
    expect(fmtMonth('2027-01')).toBe('มกราคม 2570');
    expect(fmtD('2026-12-19')).toBe('19 ธ.ค.');
  });

  it('addMonth / daysBetween', () => {
    expect(addMonth('2026-12', 1)).toBe('2027-01');
    expect(addMonth('2026-01', -1)).toBe('2025-12');
    expect(daysBetween('2026-12-19', '2027-01-02')).toBe(14);
  });

  it('tsToYmd แปลง timestamp จากเซิร์ฟเวอร์เป็นวันไทย', () => {
    expect(tsToYmd('2026-12-19T20:00:00+00:00')).toBe('2026-12-20');
  });
});
