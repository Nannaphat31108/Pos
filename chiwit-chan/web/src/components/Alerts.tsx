import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { addD, hm, parseD, today } from '../lib/date';
import { occurs } from '../lib/schedule';

interface Alert { key: string; title: string; sub: string; taskId?: string }

const FIRED = 'chiwit.fired';
const loadFired = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(FIRED) || '{}'); } catch { return {}; } };
const saveFired = (f: Record<string, number>) => { try { localStorage.setItem(FIRED, JSON.stringify(f)); } catch { /* เต็ม */ } };

let actx: AudioContext | null = null;
function unlockAudio() {
  try {
    const A = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!actx && A) actx = new A();
    if (actx?.state === 'suspended') void actx.resume();
  } catch { /* ไม่รองรับ */ }
}
function beep() {
  try {
    if (!actx) return;
    const t = actx.currentTime;
    [0, 0.22, 0.44].forEach((d, i) => {
      const o = actx!.createOscillator();
      const g = actx!.createGain();
      o.frequency.value = i === 2 ? 1046 : 784;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.25, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
      o.connect(g).connect(actx!.destination);
      o.start(t + d);
      o.stop(t + d + 0.2);
    });
  } catch { /* ไม่รองรับ */ }
}

/** แจ้งเตือนในแอปขณะเปิดอยู่ (เฟส 4 จะเพิ่ม Web Push ที่ใช้ได้แม้ปิดแอป) */
export default function Alerts() {
  const { list, save, ready } = useStore();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const dataRef = useRef({ tasks: list('tasks'), events: list('events') });
  dataRef.current = { tasks: list('tasks'), events: list('events') };

  const push = (a: Alert) => {
    beep();
    setAlerts((l) => [...l.filter((x) => x.key !== a.key), a]);
    window.setTimeout(() => setAlerts((l) => l.filter((x) => x.key !== a.key)), a.taskId ? 60_000 : 8_000);
    try {
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(a.title, { body: a.sub, icon: '/icons/icon-192.png' });
    } catch { /* บางเบราว์เซอร์ต้องใช้ service worker */ }
  };

  useEffect(() => {
    const onDown = () => unlockAudio();
    const onAlert = (e: Event) => { unlockAudio(); const d = (e as CustomEvent).detail; push({ key: 'x' + Date.now(), title: d.title, sub: d.sub }); };
    document.addEventListener('pointerdown', onDown, { once: true });
    window.addEventListener('chiwit:alert', onAlert);
    return () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('chiwit:alert', onAlert); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const check = () => {
      const now = Date.now();
      const t = today();
      const fired = loadFired();
      let changed = false;
      const consider = (id: string, remind: number | null, day: string, time: string | null, title: string, label: string, taskId?: string) => {
        if (remind == null) return;
        const [h, m] = (hm(time) || '09:00').split(':').map(Number);
        const at = parseD(day);
        at.setHours(h || 0, m || 0, 0, 0);
        const fireAt = at.getTime() - remind * 60_000;
        const key = `${id}@${day}@${hm(time)}@${remind}`;
        if (now >= fireAt && now - fireAt < 6 * 3600e3 && !fired[key]) {
          fired[key] = now;
          changed = true;
          const mins = Math.round((at.getTime() - now) / 60_000);
          const when = mins > 60 * 20 ? 'พรุ่งนี้ ' + hm(time) : mins > 0 ? 'อีก ' + (mins >= 60 ? Math.round(mins / 60) + ' ชม.' : mins + ' นาที') : 'ถึงเวลาแล้ว ' + hm(time);
          push({ key, title: '🔔 ' + title, sub: `${label} · ${when}`, taskId });
        }
      };
      const { tasks, events } = dataRef.current;
      for (const k of tasks) if (!k.done && k.due_date) consider(k.id, k.remind_min, k.due_date, k.due_time, k.title, k.place ? 'งาน · ' + k.place : 'งาน', k.id);
      for (const e of events) for (const d of [t, addD(t, 1)]) if (occurs(e, d)) consider(e.id, e.remind_min, d, e.start_time, e.title, e.place ? 'นัด · ' + e.place : 'ตาราง');
      if (changed) {
        for (const k in fired) if (now - fired[k] > 7 * 864e5) delete fired[k];
        saveFired(fired);
      }
    };
    check();
    const iv = window.setInterval(check, 30_000);
    return () => window.clearInterval(iv);
  }, [ready]);

  return (
    <div id="alerts" aria-live="polite">
      {alerts.map((a) => (
        <div className="alert" key={a.key}>
          <div><b>{a.title}</b><span>{a.sub}</span></div>
          <button type="button" onClick={() => {
            if (a.taskId) void save('tasks', { id: a.taskId, done: true, done_at: new Date().toISOString() });
            setAlerts((l) => l.filter((x) => x.key !== a.key));
          }}>{a.taskId ? 'เสร็จแล้ว' : 'รับทราบ'}</button>
        </div>
      ))}
    </div>
  );
}
