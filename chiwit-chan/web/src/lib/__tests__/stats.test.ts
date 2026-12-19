import { describe, expect, it } from 'vitest';
import { monthTx, spendByCat, sumType, weekStats } from '../stats';
import type { Transaction } from '../../api/types';

const tx = (p: Partial<Transaction>): Transaction => ({
  id: '', type: 'out', amount: 0, date: '2026-12-19', category_id: 'food', subcategory_id: null, account_id: null, note: '',
  source: 'manual', recurring_id: null, subscription_id: null, period: null, created_at: '', updated_at: '', ...p,
});

describe('สรุปเงิน', () => {
  const l = [tx({ amount: 100 }), tx({ amount: 50, subcategory_id: 'coffee' }), tx({ type: 'in', amount: 1000, category_id: 'salary' }),
    tx({ amount: 30, date: '2026-11-30' })];
  it('ยอดรวมรายเดือน', () => {
    const m = monthTx(l, '2026-12');
    expect(sumType(m, 'out')).toBe(150);
    expect(sumType(m, 'in')).toBe(1000);
  });
  it('แยกตามหมวดและหมวดย่อย', () => {
    const { cats, subs } = spendByCat(monthTx(l, '2026-12'));
    expect(cats.get('food')).toBe(150);
    expect(subs.get('food')?.get('coffee')).toBe(50);
    expect(cats.has('salary')).toBe(false);
  });
  it('สรุปสัปดาห์ จันทร์–อาทิตย์', () => {
    const w = weekStats({ tx: l, tasks: [], events: [], habits: [{ id: 'h', title: '', note: '', created_at: '' }],
      logs: [{ habit_id: 'h', day: '2026-12-14' }, { habit_id: 'h', day: '2026-12-19' }] }, '2026-12-19');
    expect(w.start).toBe('2026-12-14');
    expect(w.out).toBe(150);
    expect(w.habitPct).toBe(33); // 2 จาก 6 วัน (จันทร์–เสาร์)
  });
});
