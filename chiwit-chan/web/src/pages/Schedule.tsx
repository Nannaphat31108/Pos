import { useState } from 'react';
import { useStore } from '../store';
import { useSheet } from '../components/Sheet';
import { EventRow, List, TaskRow } from '../components/Rows';
import IcsSheet from '../components/IcsSheet';
import { addD, beYear, parseD, TH_D, TH_DAY, TH_M, today, weekStart, fmtD } from '../lib/date';
import { eventsOn, sortTasks } from '../lib/schedule';

export default function Schedule() {
  const { list } = useStore();
  const { open } = useSheet();
  const [sel, setSel] = useState(today());
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const events = list('events');
  const tasks = list('tasks');
  const start = weekStart(sel);
  const days = Array.from({ length: 7 }, (_, i) => addD(start, i));
  const sd = parseD(sel);
  const td = today();

  return (
    <div className="wrap">
      <h2 className="pageh">ตารางชีวิต <small>{TH_M[sd.getMonth()]} {beYear(sd.getFullYear())}</small></h2>
      <div className="daystrip">
        <button type="button" onClick={() => setSel(addD(sel, -7))} aria-label="สัปดาห์ก่อน">‹</button>
        {days.map((d) => {
          const x = parseD(d);
          return (
            <button key={d} type="button" className={`d ${eventsOn(events, d).length ? 'has' : ''} ${d === td ? 'now' : ''}`}
              aria-pressed={mode === 'day' && d === sel} onClick={() => { setSel(d); setMode('day'); }}>
              <small>{TH_D[x.getDay()]}</small><b className="num">{x.getDate()}</b>
            </button>
          );
        })}
        <button type="button" onClick={() => setSel(addD(sel, 7))} aria-label="สัปดาห์ถัดไป">›</button>
      </div>
      <div className="qa">
        <button type="button" className="chip" aria-pressed={mode === 'week'} onClick={() => setMode(mode === 'week' ? 'day' : 'week')}>ดูทั้งสัปดาห์</button>
        {sel !== td && <button type="button" className="chip" onClick={() => { setSel(td); setMode('day'); }}>กลับไปวันนี้</button>}
        <button type="button" className="chip" onClick={() => open(<IcsSheet />)}>ส่งเข้าปฏิทินมือถือ (.ics)</button>
      </div>

      {mode === 'day' ? (() => {
        const ev = eventsOn(events, sel);
        const tk = sortTasks(tasks.filter((t) => t.due_date === sel));
        return (
          <>
            <h2>วัน{TH_DAY[sd.getDay()]}ที่ {sd.getDate()} <small>{ev.length} กิจกรรม</small></h2>
            <List items={ev} render={(e) => <EventRow key={e.id} e={e} />} empty="ว่างทั้งวัน กด + เพื่อเพิ่ม (ตั้งทำซ้ำทุกสัปดาห์ได้ เหมาะกับตารางเรียน)" />
            {tk.length > 0 && <><h2>งานที่ครบกำหนดวันนี้</h2><List items={tk} render={(t) => <TaskRow key={t.id} t={t} />} empty="" /></>}
          </>
        );
      })() : (
        <>
          <h2>{fmtD(start)} – {fmtD(addD(start, 6))}</h2>
          {days.map((d) => {
            const ev = eventsOn(events, d);
            const tk = sortTasks(tasks.filter((t) => t.due_date === d && !t.done));
            const x = parseD(d);
            return (
              <div key={d} className="wday">
                <h3 className={d === td ? 'now' : ''}>วัน{TH_DAY[x.getDay()]} {x.getDate()} {TH_M[x.getMonth()]}</h3>
                {ev.length + tk.length === 0 ? <p className="wfree">ว่าง</p> : (
                  <ul className="list">
                    {ev.map((e) => <EventRow key={e.id} e={e} />)}
                    {tk.map((t) => <TaskRow key={t.id} t={t} />)}
                  </ul>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
