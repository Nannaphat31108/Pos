import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

/**
 * ตรวจ JWT ของผู้ใช้ และคืน client ที่ทำงาน "ในสิทธิ์ของผู้ใช้คนนั้น"
 * → ทุกคำสั่งผ่าน RLS เหมือนเรียกจากแอป แตะได้เฉพาะข้อมูลของตัวเอง
 */
export async function getUserClient(req: Request): Promise<{ user: User; db: SupabaseClient } | null> {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const db = createClient(url, anonKey, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.getUser(auth.slice(7));
  if (error || !data.user) return null;
  return { user: data.user, db };
}

/** client สิทธิ์ผู้ดูแล (ข้าม RLS) ใช้เฉพาะงานที่จำเป็นจริงๆ เช่น ลบบัญชี */
export function adminClient(): SupabaseClient {
  return createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
