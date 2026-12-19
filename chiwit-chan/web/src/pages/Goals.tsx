import { useStore } from '../store';
import { useSheet } from '../components/Sheet';
import { GoalForm, HabitForm } from '../components/Forms';
import { GoalRow, HabitRow, List, useHabitDays } from '../components/Rows';
import { addD, today } from '../lib/date';
import { streak } from '../lib/schedule';

export default function Goals() {
  const { list } = useStore();
  const { open } = useSheet();
  const habitDays = useHabitDays();
  const td = today();
  const g = list('goals').sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));
  const done = g.filter((x) => Number(x.current) >= Number(x.target)).length;
  const daysOf = (id: string) => habitDays.get(id) || new Set<string>();
  const hb = list('habits').sort((a, b) => streak(daysOf(b.id), td, addD) - streak(daysOf(a.id), td, addD));

  return (
    <div className="wrap">
      <h2 className="pageh">เป้าหมาย & นิสัย</h2>
      <h2>นิสัยรายวัน <small><button className="chip" type="button" onClick={() => open(<HabitForm />)}>+ เพิ่ม</button></small></h2>
      <List items={hb} render={(h) => <HabitRow key={h.id} h={h} days={daysOf(h.id)} full />}
        empty="สร้างนิสัยที่อยากทำทุกวัน แล้วติ๊กทุกครั้งที่ทำ แอปจะนับวันต่อเนื่องให้" />
      <h2>เป้าหมาย <small>สำเร็จ {done}/{g.length} <button className="chip" type="button" onClick={() => open(<GoalForm />)}>+ เพิ่ม</button></small></h2>
      <List items={g} render={(x) => <GoalRow key={x.id} g={x} />}
        empty="ตั้งเป้าหมายที่วัดผลได้ เช่น “อ่านหนังสือ 12 เล่ม” แล้วกด +1 ทุกครั้งที่คืบหน้า" />
    </div>
  );
}
