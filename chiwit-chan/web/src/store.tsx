import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { TABLES, rowKey, type Profile, type Settings, type TableName, type Tables } from './api/types';
import { useToast } from './components/Toast';

type Rows = { [K in TableName]: Record<string, Tables[K]> };
const emptyRows = (): Rows => Object.fromEntries(TABLES.map((t) => [t, {}])) as unknown as Rows;

const TIME_COLS = ['due_time', 'start_time', 'end_time'];
const NUM_COLS = ['amount', 'current', 'target', 'opening_balance', 'monthly_budget'];
const LOCAL_ONLY = ['created_at', 'updated_at', 'user_id'];

/** แปลงแถวจากเซิร์ฟเวอร์ให้อยู่รูปแบบเดียวกับฝั่ง client ('14:00:00' → '14:00', numeric → number) */
function normalize<T>(r: T): T {
  const o = { ...(r as Record<string, unknown>) };
  for (const k of TIME_COLS) if (typeof o[k] === 'string') o[k] = (o[k] as string).slice(0, 5);
  for (const k of NUM_COLS) if (o[k] != null) o[k] = Number(o[k]);
  return o as T;
}

async function fetchAll(table: TableName) {
  const out: unknown[] = [];
  const size = 1000; // PostgREST คืนได้สูงสุด 1000 แถวต่อครั้ง
  for (let from = 0; ; from += size) {
    const { data, error } = await supabase.from(table).select('*').range(from, from + size - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < size) break;
  }
  return out;
}

const thaiError = (msg: string) =>
  /Failed to fetch|NetworkError|network/i.test(msg) ? 'ต่ออินเทอร์เน็ตไม่ได้ — ลองใหม่อีกครั้ง' : 'บันทึกไม่สำเร็จ: ' + msg;

interface Store {
  session: Session;
  userId: string;
  ready: boolean;
  rows: Rows;
  list: <K extends TableName>(t: K) => Tables[K][];
  get: <K extends TableName>(t: K, id: string | null | undefined) => Tables[K] | undefined;
  save: <K extends TableName>(t: K, row: Partial<Tables[K]> & { id?: string }) => Promise<Tables[K] | null>;
  remove: <K extends TableName>(t: K, row: Tables[K], opts?: { undo?: string }) => Promise<void>;
  settings: Settings | null;
  saveSettings: (p: Partial<Settings>) => Promise<void>;
  profile: Profile | null;
  saveProfile: (p: Partial<Profile>) => Promise<void>;
  reload: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ session, children }: { session: Session; children: ReactNode }) {
  const userId = session.user.id;
  const toast = useToast();
  const [rows, setRows] = useState<Rows>(emptyRows);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const put = useCallback(<K extends TableName>(t: K, r: Tables[K]) => {
    setRows((prev) => ({ ...prev, [t]: { ...prev[t], [rowKey(t, r as never)]: r } }));
  }, []);
  const drop = useCallback((t: TableName, key: string) => {
    setRows((prev) => {
      if (!(key in prev[t])) return prev;
      const next = { ...prev[t] };
      delete next[key];
      return { ...prev, [t]: next };
    });
  }, []);

  const reload = useCallback(async () => {
    try {
      const results = await Promise.all(TABLES.map(fetchAll));
      const next = emptyRows() as unknown as Record<TableName, Record<string, unknown>>;
      TABLES.forEach((t, i) => {
        for (const r of results[i]) next[t][rowKey(t, r as never)] = normalize(r);
      });
      setRows(next as unknown as Rows);
      const [{ data: s }, { data: p }] = await Promise.all([
        supabase.from('user_settings').select('*').maybeSingle(),
        supabase.from('profiles').select('id, display_name').maybeSingle(),
      ]);
      setSettings(s as Settings | null);
      setProfile(p as Profile | null);
      setReady(true);
    } catch (e) {
      toast(thaiError((e as Error).message));
      setReady(true);
    }
  }, [toast]);

  useEffect(() => { void reload(); }, [reload]);

  // ซิงก์ข้ามเครื่องแบบ realtime (RLS ของ Supabase Realtime กรองให้เห็นเฉพาะแถวของตัวเอง)
  useEffect(() => {
    const ch = supabase.channel(`own-${userId}`);
    for (const t of TABLES) {
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: t, filter: `user_id=eq.${userId}` },
        (p) => put(t, normalize(p.new) as never));
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: t, filter: `user_id=eq.${userId}` },
        (p) => put(t, normalize(p.new) as never));
      // DELETE กรองด้วยคอลัมน์ไม่ได้ ส่งมาแค่คีย์หลัก → ลบเฉพาะคีย์ที่เรามีอยู่
      ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table: t },
        (p) => drop(t, rowKey(t, p.old as never)));
    }
    ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'user_settings', filter: `user_id=eq.${userId}` },
      (p) => setSettings(p.new as Settings));
    ch.subscribe();
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 5 * 60e3) void reload();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      void supabase.removeChannel(ch);
    };
  }, [userId, put, drop, reload]);

  const save = useCallback(async <K extends TableName>(t: K, row: Partial<Tables[K]> & { id?: string }) => {
    const isLog = t === 'habit_logs';
    const id = isLog ? undefined : row.id || crypto.randomUUID();
    const key = isLog ? rowKey(t, row as never) : (id as string);
    const prev = rowsRef.current[t][key] as Tables[K] | undefined;
    const nowIso = new Date().toISOString(); // timestamp จริง (ไม่ใช่การแปลงวันที่) ใช้แสดงผลชั่วคราวเท่านั้น
    const optimistic = { ...(prev || { created_at: nowIso }), ...row, ...(isLog ? {} : { id }), updated_at: nowIso } as Tables[K];
    put(t, optimistic);
    const payload: Record<string, unknown> = { ...row, ...(isLog ? {} : { id }) };
    for (const k of LOCAL_ONLY) delete payload[k];
    const q = prev && !isLog
      ? supabase.from(t).update(payload).eq('id', id as string).select().single()
      : supabase.from(t).insert(payload).select().single();
    const { data, error } = await q;
    if (error) {
      if (prev) put(t, prev); else drop(t, key);
      toast(thaiError(error.message));
      return null;
    }
    const saved = normalize(data) as Tables[K];
    put(t, saved);
    return saved;
  }, [put, drop, toast]);

  const remove = useCallback(async <K extends TableName>(t: K, row: Tables[K], opts?: { undo?: string }) => {
    const key = rowKey(t, row as never);
    drop(t, key);
    const r = row as unknown as Record<string, string>;
    const q = t === 'habit_logs'
      ? supabase.from(t).delete().eq('habit_id', r.habit_id).eq('day', r.day)
      : supabase.from(t).delete().eq('id', r.id);
    const { error } = await q;
    if (error) {
      put(t, row);
      toast(thaiError(error.message));
      return;
    }
    if (opts?.undo) {
      toast(opts.undo, () => {
        const back = { ...(row as unknown as Record<string, unknown>) };
        for (const k of LOCAL_ONLY) delete back[k];
        void save(t, back as never);
      });
    }
  }, [drop, put, toast, save]);

  const saveSettings = useCallback(async (p: Partial<Settings>) => {
    setSettings((s) => (s ? { ...s, ...p } : s));
    const { error } = await supabase.from('user_settings').update(p).eq('user_id', userId);
    if (error) toast(thaiError(error.message));
  }, [userId, toast]);

  const saveProfile = useCallback(async (p: Partial<Profile>) => {
    setProfile((s) => (s ? { ...s, ...p } : s));
    const { error } = await supabase.from('profiles').update(p).eq('id', userId);
    if (error) toast(thaiError(error.message));
  }, [userId, toast]);

  const value = useMemo<Store>(() => ({
    session, userId, ready, rows,
    list: (t) => Object.values(rows[t]),
    get: (t, id) => (id ? rows[t][id] : undefined),
    save, remove, settings, saveSettings, profile, saveProfile, reload,
  }), [session, userId, ready, rows, save, remove, settings, saveSettings, profile, saveProfile, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore ต้องอยู่ใน StoreProvider');
  return s;
}
