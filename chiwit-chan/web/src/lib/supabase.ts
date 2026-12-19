import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

// anon key เป็นคีย์สาธารณะ ใช้ฝั่ง client ได้ ความปลอดภัยของข้อมูลมาจาก RLS
// ห้ามใส่ service_role key หรือ ANTHROPIC_API_KEY ในตัวแปร VITE_* เด็ดขาด (จะถูก bundle ไปกับเว็บ)
export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

/** id ฝั่ง client เพื่อให้แสดงผลได้ทันทีก่อนเซิร์ฟเวอร์ตอบ */
export const newId = () => crypto.randomUUID();
