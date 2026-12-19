import type { EventItem, Task } from '../api/types';
import { hm, pad } from './date';

// สร้างไฟล์ปฏิทิน .ics (RFC 5545) ใช้เวลา Asia/Bangkok (UTC+7 ไม่มีเวลาออมแสง)

const esc = (s: string) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const dt = (d: string, t: string | null | undefined) => `${d.replace(/-/g, '')}T${(hm(t) || '09:00').replace(':', '')}00`;
const plusMin = (t: string | null | undefined, m: number) => {
  const [h, mi] = (hm(t) || '09:00').split(':').map(Number);
  const x = Math.min(h * 60 + mi + m, 23 * 60 + 59);
  return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`;
};
const RRULE: Record<string, string> = {
  daily: 'FREQ=DAILY',
  weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  weekly: 'FREQ=WEEKLY',
};

/** พับบรรทัดยาวเกิน 75 ไบต์ตามสเปก */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function buildIcs(events: EventItem[], tasks: Task[], todayStr: string, now = new Date()): { data: string; count: number } {
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const TZ = 'TZID=Asia/Bangkok';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//chiwitchan//TH', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:ชีวิตฉัน',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Bangkok', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0700',
    'TZOFFSETTO:+0700', 'TZNAME:ICT', 'END:STANDARD', 'END:VTIMEZONE'];
  const alarm = (min: number | null) => min == null ? [] :
    ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:เตือน', `TRIGGER:-PT${min}M`, 'END:VALARM'];
  let count = 0;

  for (const e of events) {
    if (!e.repeat && e.date < todayStr) continue;
    count++;
    const end = e.end_time && hm(e.end_time) > hm(e.start_time) ? e.end_time : plusMin(e.start_time, 60);
    L.push('BEGIN:VEVENT', `UID:${e.id}@chiwitchan`, `DTSTAMP:${stamp}`,
      `DTSTART;${TZ}:${dt(e.date, e.start_time)}`, `DTEND;${TZ}:${dt(e.date, end)}`, `SUMMARY:${esc(e.title)}`);
    if (e.place) L.push(`LOCATION:${esc(e.place)}`);
    if (e.note) L.push(`DESCRIPTION:${esc(e.note)}`);
    if (e.repeat) L.push(`RRULE:${RRULE[e.repeat]}`);
    L.push(...alarm(e.remind_min), 'END:VEVENT');
  }

  for (const k of tasks) {
    if (k.done || !k.due_date || k.due_date < todayStr || (!k.due_time && k.remind_min == null)) continue;
    count++;
    L.push('BEGIN:VEVENT', `UID:${k.id}@chiwitchan`, `DTSTAMP:${stamp}`,
      `DTSTART;${TZ}:${dt(k.due_date, k.due_time)}`, `DTEND;${TZ}:${dt(k.due_date, plusMin(k.due_time, 15))}`,
      `SUMMARY:${esc('✅ ' + k.title)}`);
    if (k.place) L.push(`LOCATION:${esc(k.place)}`);
    if (k.note) L.push(`DESCRIPTION:${esc(k.note)}`);
    L.push(...alarm(k.remind_min ?? 0), 'END:VEVENT');
  }

  L.push('END:VCALENDAR');
  return { data: L.map(fold).join('\r\n') + '\r\n', count };
}
