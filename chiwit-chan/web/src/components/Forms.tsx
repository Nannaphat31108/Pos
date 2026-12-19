import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useStore } from '../store';
import { useSheet, SheetHead } from './Sheet';
import { CatPicker, DateInput, Fld, REMIND_OPTS, Select, Two } from './Fields';
import { useToast } from './Toast';
import { defaultCat } from '../lib/cats';
import { today } from '../lib/date';
import type { EventItem, Goal, Habit, Note, Task, Transaction } from '../api/types';

const remindToStr = (v: number | null | undefined) => (v == null ? '' : String(v));
const strToRemind = (v: string) => (v === '' ? null : Number(v));

function useAutoFocus(isNew: boolean) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (isNew) { const t = window.setTimeout(() => ref.current?.focus(), 60); return () => window.clearTimeout(t); }
  }, [isNew]);
  return ref;
}

function Actions({ onDelete, label = 'บันทึก' }: { onDelete?: () => void; label?: string }) {
  return (
    <div className="acts">
      {onDelete && <button type="button" className="sec" onClick={onDelete}>ลบ</button>}
      <button className="pri" type="submit">{label}</button>
    </div>
  );
}

function FormShell({ title, onSubmit, children }: { title: string; onSubmit: () => void; children: ReactNode }) {
  return (
    <>
      <SheetHead title={title} />
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }} noValidate>{children}</form>
    </>
  );
}

// ---------------- งาน ----------------

export function TaskForm({ item, preset }: { item?: Task; preset?: Partial<Task> }) {
  const { save, remove, list } = useStore();
  const { close } = useSheet();
  const cats = list('categories');
  const [v, setV] = useState({
    title: item?.title ?? preset?.title ?? '',
    due_date: item ? item.due_date ?? '' : preset?.due_date ?? today(),
    due_time: item?.due_time ?? preset?.due_time ?? '',
    priority: String(item?.priority ?? preset?.priority ?? 1),
    remind: remindToStr(item ? item.remind_min : preset?.remind_min),
    category_id: item?.category_id ?? preset?.category_id ?? null,
    subcategory_id: item?.subcategory_id ?? null,
    place: item?.place ?? preset?.place ?? '',
    note: item?.note ?? preset?.note ?? '',
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));
  const first = useAutoFocus(!item);
  const submit = () => {
    if (!v.title.trim()) { first.current?.focus(); return; }
    void save('tasks', {
      id: item?.id, title: v.title.trim(), due_date: v.due_date || null, due_time: v.due_time || null,
      priority: Number(v.priority), remind_min: strToRemind(v.remind), category_id: v.category_id,
      subcategory_id: v.subcategory_id, place: v.place.trim(), note: v.note.trim(),
    });
    close();
  };
  return (
    <FormShell title={item ? 'แก้ไขงาน' : 'เพิ่มงาน'} onSubmit={submit}>
      <Fld label="ชื่องาน"><input ref={first} value={v.title} onChange={(e) => set({ title: e.target.value })} required /></Fld>
      <Two>
        <DateInput label="วันที่ต้องเสร็จ" value={v.due_date} onChange={(x) => set({ due_date: x })} />
        <Fld label="เวลา"><input type="time" value={v.due_time} onChange={(e) => set({ due_time: e.target.value })} /></Fld>
      </Two>
      <Two>
        <Fld label="ความสำคัญ"><Select value={v.priority} onChange={(x) => set({ priority: x })} options={[['2', 'สูง'], ['1', 'กลาง'], ['0', 'ต่ำ']]} /></Fld>
        <Fld label="แจ้งเตือน"><Select value={v.remind} onChange={(x) => set({ remind: x })} options={REMIND_OPTS} /></Fld>
      </Two>
      <CatPicker cats={cats} grp="task" catId={v.category_id} subId={v.subcategory_id} allowNone
        onChange={(c, s) => set({ category_id: c, subcategory_id: s })} />
      <Fld label="สถานที่"><input value={v.place} onChange={(e) => set({ place: e.target.value })} /></Fld>
      <Fld label="รายละเอียด"><textarea value={v.note} onChange={(e) => set({ note: e.target.value })} /></Fld>
      <Actions onDelete={item ? () => { close(); void remove('tasks', item, { undo: `ลบ “${item.title}” แล้ว` }); } : undefined} />
    </FormShell>
  );
}

// ---------------- ตาราง / นัดหมาย ----------------

export function EventForm({ item, preset }: { item?: EventItem; preset?: Partial<EventItem> }) {
  const { save, remove } = useStore();
  const { close } = useSheet();
  const [v, setV] = useState({
    title: item?.title ?? preset?.title ?? '',
    date: item?.date ?? preset?.date ?? today(),
    repeat: item?.repeat ?? preset?.repeat ?? '',
    start_time: item ? item.start_time ?? '' : preset?.start_time ?? '09:00',
    end_time: item ? item.end_time ?? '' : preset?.end_time ?? '10:00',
    place: item?.place ?? preset?.place ?? '',
    remind: remindToStr(item ? item.remind_min : preset?.remind_min ?? 15),
    note: item?.note ?? preset?.note ?? '',
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));
  const first = useAutoFocus(!item);
  const submit = () => {
    if (!v.title.trim()) { first.current?.focus(); return; }
    void save('events', {
      id: item?.id, title: v.title.trim(), date: v.date || today(), repeat: v.repeat as EventItem['repeat'],
      start_time: v.start_time || null, end_time: v.end_time || null, place: v.place.trim(),
      remind_min: strToRemind(v.remind), note: v.note.trim(),
    });
    close();
  };
  return (
    <FormShell title={item ? 'แก้ไขตาราง / นัดหมาย' : 'เพิ่มตาราง / นัดหมาย'} onSubmit={submit}>
      <Fld label="ชื่อกิจกรรม"><input ref={first} value={v.title} onChange={(e) => set({ title: e.target.value })} required /></Fld>
      <Two>
        <DateInput label="วันที่" value={v.date} onChange={(x) => set({ date: x })} />
        <Fld label="ทำซ้ำ"><Select value={v.repeat} onChange={(x) => set({ repeat: x as EventItem['repeat'] })}
          options={[['', 'ไม่ซ้ำ'], ['daily', 'ทุกวัน'], ['weekdays', 'จันทร์–ศุกร์'], ['weekly', 'ทุกสัปดาห์']]} /></Fld>
      </Two>
      <Two>
        <Fld label="เริ่ม"><input type="time" value={v.start_time} onChange={(e) => set({ start_time: e.target.value })} /></Fld>
        <Fld label="ถึง"><input type="time" value={v.end_time} onChange={(e) => set({ end_time: e.target.value })} /></Fld>
      </Two>
      <Fld label="สถานที่"><input value={v.place} onChange={(e) => set({ place: e.target.value })} /></Fld>
      <Fld label="แจ้งเตือน"><Select value={v.remind} onChange={(x) => set({ remind: x })} options={REMIND_OPTS} /></Fld>
      <Fld label="รายละเอียด"><textarea style={{ minHeight: 90 }} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Fld>
      <Actions onDelete={item ? () => { close(); void remove('events', item, { undo: `ลบ “${item.title}” แล้ว` }); } : undefined} />
    </FormShell>
  );
}

// ---------------- บันทึก ----------------

const parseTags = (s: string) =>
  [...new Set(s.split(/[,#\s]+/).map((t) => t.trim()).filter(Boolean))].slice(0, 20);

export function NoteForm({ item, preset }: { item?: Note; preset?: Partial<Note> }) {
  const { save, remove, list } = useStore();
  const { close } = useSheet();
  const cats = list('categories');
  const [v, setV] = useState({
    title: item?.title ?? preset?.title ?? '',
    body: item?.body ?? preset?.body ?? '',
    category_id: item?.category_id ?? preset?.category_id ?? null,
    subcategory_id: item?.subcategory_id ?? null,
    tags: (item?.tags ?? preset?.tags ?? []).join(', '),
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));
  const first = useAutoFocus(!item);
  const submit = () => {
    if (!v.title.trim() && !v.body.trim()) { first.current?.focus(); return; }
    void save('notes', {
      id: item?.id, title: v.title.trim(), body: v.body.trim(), category_id: v.category_id,
      subcategory_id: v.subcategory_id, tags: parseTags(v.tags),
    });
    close();
  };
  return (
    <FormShell title={item ? 'แก้ไขบันทึก' : 'เพิ่มบันทึก'} onSubmit={submit}>
      <Fld label="หัวข้อ"><input ref={first} value={v.title} onChange={(e) => set({ title: e.target.value })} /></Fld>
      <Fld label="เนื้อหา"><textarea value={v.body} onChange={(e) => set({ body: e.target.value })} /></Fld>
      <CatPicker cats={cats} grp="note" catId={v.category_id} subId={v.subcategory_id} allowNone
        onChange={(c, s) => set({ category_id: c, subcategory_id: s })} />
      <Fld label="แท็ก (คั่นด้วยจุลภาคหรือเว้นวรรค)"><input value={v.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="เช่น สอบ, สรุป" /></Fld>
      <Actions onDelete={item ? () => { close(); void remove('notes', item, { undo: `ลบ “${item.title || 'บันทึก'}” แล้ว` }); } : undefined} />
    </FormShell>
  );
}

// ---------------- เป้าหมาย ----------------

export function GoalForm({ item, preset }: { item?: Goal; preset?: Partial<Goal> }) {
  const { save, remove } = useStore();
  const { close } = useSheet();
  const [v, setV] = useState({
    title: item?.title ?? preset?.title ?? '',
    current: String(item?.current ?? preset?.current ?? 0),
    target: String(item?.target ?? preset?.target ?? 10),
    unit: item?.unit ?? preset?.unit ?? 'ครั้ง',
    deadline: item?.deadline ?? preset?.deadline ?? '',
    note: item?.note ?? preset?.note ?? '',
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));
  const first = useAutoFocus(!item);
  const toast = useToast();
  const submit = () => {
    if (!v.title.trim()) { first.current?.focus(); return; }
    if (!(Number(v.target) > 0)) { toast('เป้าต้องมากกว่า 0'); return; }
    void save('goals', {
      id: item?.id, title: v.title.trim(), current: Number(v.current) || 0, target: Number(v.target),
      unit: v.unit.trim(), deadline: v.deadline || null, note: v.note.trim(),
    });
    close();
  };
  return (
    <FormShell title={item ? 'แก้ไขเป้าหมาย' : 'เพิ่มเป้าหมาย'} onSubmit={submit}>
      <Fld label="เป้าหมาย"><input ref={first} value={v.title} onChange={(e) => set({ title: e.target.value })} required /></Fld>
      <Two>
        <Fld label="ตอนนี้ได้"><input type="number" inputMode="decimal" step="any" value={v.current} onChange={(e) => set({ current: e.target.value })} /></Fld>
        <Fld label="เป้า"><input type="number" inputMode="decimal" step="any" value={v.target} onChange={(e) => set({ target: e.target.value })} /></Fld>
      </Two>
      <Two>
        <Fld label="หน่วย (เช่น บาท, เล่ม)"><input value={v.unit} onChange={(e) => set({ unit: e.target.value })} /></Fld>
        <DateInput label="ภายในวันที่" value={v.deadline} onChange={(x) => set({ deadline: x })} />
      </Two>
      <Fld label="ทำไมถึงอยากได้"><textarea style={{ minHeight: 90 }} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Fld>
      <Actions onDelete={item ? () => { close(); void remove('goals', item, { undo: `ลบ “${item.title}” แล้ว` }); } : undefined} />
    </FormShell>
  );
}

// ---------------- นิสัยรายวัน ----------------

export function HabitForm({ item, preset }: { item?: Habit; preset?: Partial<Habit> }) {
  const { save, remove } = useStore();
  const { close } = useSheet();
  const [title, setTitle] = useState(item?.title ?? preset?.title ?? '');
  const [note, setNote] = useState(item?.note ?? preset?.note ?? '');
  const first = useAutoFocus(!item);
  const submit = () => {
    if (!title.trim()) { first.current?.focus(); return; }
    void save('habits', { id: item?.id, title: title.trim(), note: note.trim() });
    close();
  };
  return (
    <FormShell title={item ? 'แก้ไขนิสัยรายวัน' : 'เพิ่มนิสัยรายวัน'} onSubmit={submit}>
      <Fld label="ทำอะไรทุกวัน"><input ref={first} value={title} onChange={(e) => setTitle(e.target.value)} required placeholder="เช่น ดื่มน้ำ 8 แก้ว" /></Fld>
      <Fld label="รายละเอียด"><input value={note} onChange={(e) => setNote(e.target.value)} /></Fld>
      <Actions onDelete={item ? () => { close(); void remove('habits', item, { undo: `ลบ “${item.title}” แล้ว` }); } : undefined} />
    </FormShell>
  );
}

// ---------------- รายรับ / รายจ่าย ----------------

export function TxForm({ item, preset }: { item?: Transaction; preset?: Partial<Transaction> }) {
  const { save, remove, list } = useStore();
  const { close } = useSheet();
  const cats = list('categories');
  const accounts = list('accounts');
  const initType = item?.type ?? preset?.type ?? 'out';
  const [v, setV] = useState({
    type: initType,
    amount: item ? String(item.amount) : preset?.amount ? String(preset.amount) : '',
    category_id: item ? item.category_id : preset?.category_id ?? defaultCat(cats, initType),
    subcategory_id: item?.subcategory_id ?? preset?.subcategory_id ?? null,
    date: item?.date ?? preset?.date ?? today(),
    account_id: item?.account_id ?? preset?.account_id ?? null,
    note: item?.note ?? preset?.note ?? '',
  });
  const set = (p: Partial<typeof v>) => setV((s) => ({ ...s, ...p }));
  const first = useAutoFocus(!item);
  const setType = (type: 'in' | 'out') => set({ type, category_id: defaultCat(cats, type), subcategory_id: null });
  const submit = () => {
    const amount = Number(v.amount);
    if (!(amount > 0)) { first.current?.focus(); return; }
    void save('transactions', {
      id: item?.id, type: v.type, amount, category_id: v.category_id, subcategory_id: v.subcategory_id,
      date: v.date || today(), account_id: v.account_id, note: v.note.trim(),
    });
    close();
  };
  return (
    <FormShell title={item ? 'แก้ไขรายรับ / รายจ่าย' : 'เพิ่มรายรับ / รายจ่าย'} onSubmit={submit}>
      <div className="seg">
        <button type="button" aria-pressed={v.type === 'out'} onClick={() => setType('out')}>รายจ่าย</button>
        <button type="button" aria-pressed={v.type === 'in'} onClick={() => setType('in')}>รายรับ</button>
      </div>
      <Fld label="จำนวนเงิน (บาท)">
        <input ref={first} type="number" inputMode="decimal" step="any" min="0" value={v.amount}
          onChange={(e) => set({ amount: e.target.value })} required />
      </Fld>
      <CatPicker cats={cats} grp={v.type} catId={v.category_id} subId={v.subcategory_id}
        onChange={(c, s) => set({ category_id: c, subcategory_id: s })} />
      <Two>
        <DateInput label="วันที่" value={v.date} onChange={(x) => set({ date: x })} />
        <Fld label="บัญชี">
          <select value={v.account_id || ''} onChange={(e) => set({ account_id: e.target.value || null })}>
            <option value="">— ไม่ระบุ —</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Fld>
      </Two>
      <Fld label="รายละเอียด"><input value={v.note} onChange={(e) => set({ note: e.target.value })} placeholder="เช่น ข้าวมันไก่" /></Fld>
      <Actions onDelete={item ? () => { close(); void remove('transactions', item, { undo: 'ลบรายการแล้ว' }); } : undefined} />
    </FormShell>
  );
}

// ---------------- เลือกว่าจะเพิ่มอะไร ----------------

export type NewKind = 'tx' | 'task' | 'event' | 'habit' | 'note' | 'goal';

export function formFor(kind: NewKind, preset?: Record<string, unknown>): ReactNode {
  switch (kind) {
    case 'tx': return <TxForm preset={preset as Partial<Transaction>} />;
    case 'task': return <TaskForm preset={preset as Partial<Task>} />;
    case 'event': return <EventForm preset={preset as Partial<EventItem>} />;
    case 'habit': return <HabitForm preset={preset as Partial<Habit>} />;
    case 'note': return <NoteForm preset={preset as Partial<Note>} />;
    case 'goal': return <GoalForm preset={preset as Partial<Goal>} />;
  }
}

export function Picker() {
  const { open } = useSheet();
  const opts: [NewKind, string, string][] = [
    ['tx', 'จดรายรับ/จ่าย', 'บันทึกเงินเข้า-ออก'],
    ['task', 'งาน', 'สิ่งที่ต้องทำ + เตือน'],
    ['event', 'ตาราง', 'นัด, คาบเรียน, กิจวัตร'],
    ['habit', 'นิสัยรายวัน', 'ติ๊กทุกวัน นับวันต่อเนื่อง'],
    ['note', 'บันทึก', 'ไอเดีย, ไดอารี่'],
    ['goal', 'เป้าหมาย', 'วัดผลเป็นตัวเลข'],
  ];
  return (
    <>
      <SheetHead title="เพิ่มอะไรดี" />
      <div className="pick">
        {opts.map(([k, t, s]) => (
          <button key={k} type="button" onClick={() => open(formFor(k))}>{t}<small>{s}</small></button>
        ))}
      </div>
    </>
  );
}
