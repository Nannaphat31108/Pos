import { Link } from 'react-router-dom';
import { useStore } from '../store';
import { useSheet } from '../components/Sheet';
import { HabitForm } from '../components/Forms';
import { EventRow, GoalRow, HabitRow, List, TaskRow, useHabitDays } from '../components/Rows';
import { addD, fmtD, nowHM, parseD, TH_DAY, TH_M, beYear, today, weekStart, hm } from '../lib/date';
import { baht } from '../lib/money';
import { eventsOn, sortTasks } from '../lib/schedule';
import { monthTx, sumType, weekStats } from '../lib/stats';

export default function Today() {
  const { list, rows } = useStore();
  const { open } = useSheet();
  const habitDays = useHabitDays();
  const t = today();
  const d = parseD(t);
  const events = list('events');
  const tasks = list('tasks');
  const tx = list('transactions');
  const habits = list('habits').sort((a, b) => a.created_at.localeCompare(b.created_at));
  const ev = eventsOn(events, t);
  const tk = sortTasks(tasks.filter((x) => !x.done && x.due_date && x.due_date <= t));
  const mt = monthTx(tx, t.slice(0, 7));
  const spentToday = sumType(tx.filter((x) => x.date === t), 'out');
  const left = sumType(mt, 'in') - sumType(mt, 'out');
  const now = nowHM();
  const next = ev.find((e) => hm(e.start_time) >= now);
  const goals = list('goals').sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9')).slice(0, 3);
  const data = { tx, tasks, events, habits, logs: Object.values(rows.habit_logs) };
  const w = weekStats(data, t, 0);
  const p = weekStats(data, t, -1);
  const diff = p.out ? Math.round((100 * (w.out - p.out)) / p.out) : null;
  const doneToday = habits.filter((h) => habitDays.get(h.id)?.has(t)).length;

  return (
    <>
      <section className="hero"><div className="wrap">
        <p className="day">วัน{TH_DAY[d.getDay()]}</p>
        <h2>{d.getDate()} {TH_M[d.getMonth()]} {beYear(d.getFullYear())}</h2>
        <div className="stats">
          <div><b className="num">{tk.length}</b><span>งานที่ต้องทำวันนี้</span></div>
          <div><b className="num">{ev.length}</b><span>{next ? `ถัดไป ${hm(next.start_time)} ${next.title}` : 'นัด / กิจกรรมวันนี้'}</span></div>
          <div><b className="num">{baht(spentToday)}</b><span>ใช้ไปวันนี้</span></div>
          <div><b className="num">{baht(left)}</b><span>คงเหลือเดือนนี้</span></div>
        </div>
      </div></section>
      <div className="wrap">
        <h2>ตารางวันนี้ <small>{ev.length} รายการ</small></h2>
        <List items={ev} render={(e) => <EventRow key={e.id} e={e} />} empty="วันนี้ยังไม่มีนัด กด + เพื่อเพิ่ม" />

        <h2>งานที่ต้องทำ <small>รวมงานที่เลยกำหนด</small></h2>
        <List items={tk} render={(x) => <TaskRow key={x.id} t={x} />} empty="ไม่มีงานค้างสำหรับวันนี้ 🎉" />

        <h2>นิสัยวันนี้ <small>{doneToday}/{habits.length}</small></h2>
        <List items={habits} render={(h) => <HabitRow key={h.id} h={h} days={habitDays.get(h.id) || new Set()} />}
          empty={<>ยังไม่มีนิสัยรายวัน เช่น ดื่มน้ำ 8 แก้ว อ่านหนังสือ 20 นาที{' '}
            <button className="chip" type="button" onClick={() => open(<HabitForm />)}>+ เพิ่มนิสัย</button></>} />

        <h2>สัปดาห์นี้ <small>{fmtD(weekStart(t))} – {fmtD(addD(weekStart(t), 6))}</small></h2>
        <div className="wk">
          <div className="g">
            <div><b className="num">{baht(w.out)}</b><span>ใช้จ่ายสัปดาห์นี้</span></div>
            <div><b className="num">{w.done}</b><span>งานที่ทำเสร็จ</span></div>
            <div><b className="num">{w.habitPct == null ? '—' : w.habitPct + '%'}</b><span>ทำนิสัยครบ</span></div>
            <div><b className="num">{w.events}</b><span>นัด / กิจกรรม</span></div>
          </div>
          <div className="cmp">
            {diff != null && (diff > 0
              ? <span className="over">ใช้มากกว่าสัปดาห์ก่อน {diff}%</span>
              : <span>ใช้น้อยกว่าสัปดาห์ก่อน {Math.abs(diff)}% 👍</span>)}
            {diff != null && w.top.length > 0 && ' · '}
            {w.top.length > 0 && 'ใช้มากสุด: ' + w.top.map(([c, v]) => `${rows.categories[c]?.name || 'ไม่มีหมวด'} ${baht(v)}`).join(', ')}
          </div>
        </div>

        <h2>เป้าหมาย <small><Link to="/goals" style={{ color: 'inherit' }}>ดูทั้งหมด</Link></small></h2>
        <List items={goals} render={(g) => <GoalRow key={g.id} g={g} />} empty="ยังไม่มีเป้าหมาย ลองตั้งสักอย่าง เช่น ออมเงิน 5,000 บาท" />
      </div>
    </>
  );
}
