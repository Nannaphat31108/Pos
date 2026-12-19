import { useState } from 'react';
import { useStore } from '../store';
import { useSheet } from '../components/Sheet';
import { NoteForm } from '../components/Forms';
import { catLabel, mainCats } from '../lib/cats';
import { fmtDY, tsToYmd } from '../lib/date';

export default function Notes() {
  const { list, rows } = useStore();
  const { open } = useSheet();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [tag, setTag] = useState('');
  const all = list('notes');
  const tags = [...new Set(all.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b, 'th'));
  const qq = q.trim().toLowerCase();
  const l = all
    .filter((n) => (!cat || n.category_id === cat) && (!tag || n.tags.includes(tag)))
    .filter((n) => !qq || [n.title, n.body, n.tags.join(' '), catLabel(rows.categories, n.category_id, n.subcategory_id)]
      .join(' ').toLowerCase().includes(qq))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  return (
    <div className="wrap">
      <h2 className="pageh">บันทึก <small>{all.length} หน้า</small></h2>
      <input className="search" type="search" placeholder="ค้นหาบันทึก หรือแท็ก" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาบันทึก" />
      <div className="chips" style={{ marginTop: 10 }}>
        <button type="button" className="chip" aria-pressed={!cat} onClick={() => setCat('')}>ทั้งหมด</button>
        {mainCats(list('categories'), 'note').map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>
        ))}
      </div>
      {tags.length > 0 && (
        <div className="chips qp" style={{ marginTop: 8 }}>
          {tags.map((t) => (
            <button key={t} type="button" className="chip" aria-pressed={tag === t} onClick={() => setTag(tag === t ? '' : t)}>#{t}</button>
          ))}
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        {l.length ? (
          <div className="notes">
            {l.map((n) => {
              const cl = catLabel(rows.categories, n.category_id, n.subcategory_id);
              return (
                <button key={n.id} type="button" className="note" onClick={() => open(<NoteForm item={n} />)}>
                  <b>{n.title || 'ไม่มีหัวข้อ'}</b>
                  <p>{n.body}</p>
                  {cl && <><span className="tag">{cl}</span> </>}
                  {n.tags.map((t) => <span key={t}><span className="tag">#{t}</span> </span>)}
                  <span className="tag">{fmtDY(tsToYmd(n.updated_at))}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="empty">{qq || tag ? `ไม่พบบันทึกที่ตรงกับ “${q || '#' + tag}”` : 'ยังไม่มีบันทึก ใช้จดไอเดีย สรุปบทเรียน หรือไดอารี่ก็ได้'}</p>
        )}
      </div>
    </div>
  );
}
