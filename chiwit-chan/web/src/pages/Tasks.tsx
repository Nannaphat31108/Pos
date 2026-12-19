import { useState } from 'react';
import { useStore } from '../store';
import { List, TaskRow } from '../components/Rows';
import { mainCats } from '../lib/cats';
import { sortTasks } from '../lib/schedule';
import { today } from '../lib/date';

type Filter = 'open' | 'late' | 'done' | 'all';

export default function Tasks() {
  const { list } = useStore();
  const [f, setF] = useState<Filter>('open');
  const [cat, setCat] = useState('');
  const all = list('tasks');
  const td = today();
  let l = all;
  if (f === 'open') l = l.filter((t) => !t.done);
  if (f === 'late') l = l.filter((t) => !t.done && t.due_date && t.due_date < td);
  if (f === 'done') l = l.filter((t) => t.done);
  if (cat) l = l.filter((t) => t.category_id === cat);
  l = sortTasks(l);
  const open = all.filter((t) => !t.done).length;
  const late = all.filter((t) => !t.done && t.due_date && t.due_date < td).length;
  const filters: [Filter, string][] = [['open', 'ค้างอยู่'], ['late', `เลยกำหนด${late ? ` (${late})` : ''}`], ['done', 'เสร็จแล้ว'], ['all', 'ทั้งหมด']];

  return (
    <div className="wrap">
      <h2 className="pageh">งาน <small>ค้าง {open}</small></h2>
      <div className="chips">
        {filters.map(([k, n]) => <button key={k} type="button" className="chip" aria-pressed={f === k} onClick={() => setF(k)}>{n}</button>)}
      </div>
      <div className="chips" style={{ marginTop: 8 }}>
        <button type="button" className="chip" aria-pressed={!cat} onClick={() => setCat('')}>ทุกหมวด</button>
        {mainCats(list('categories'), 'task').map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <List items={l} render={(t) => <TaskRow key={t.id} t={t} />}
          empty={f === 'done' ? 'ยังไม่มีงานที่ทำเสร็จ' : f === 'late' ? 'ไม่มีงานเลยกำหนด 👍' : 'ไม่มีงานค้าง กด + เพื่อเพิ่มงาน'} />
      </div>
    </div>
  );
}
