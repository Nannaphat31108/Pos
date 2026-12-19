// ลบบัญชีผู้ใช้และข้อมูลทั้งหมด (PDPA: สิทธิขอลบข้อมูล)
// ทุกตารางอ้าง auth.users ด้วย on delete cascade → ลบผู้ใช้ครั้งเดียว ข้อมูลทุกตารางหายตาม
import { corsHeaders, json } from '../_shared/cors.ts';
import { adminClient, getUserClient } from '../_shared/auth.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, { error: 'method_not_allowed' }, 405);

  const who = await getUserClient(req);
  if (!who) return json(req, { error: 'unauthorized' }, 401);

  let body: { confirm?: string } = {};
  try { body = await req.json(); } catch { /* ไม่มี body */ }
  if (body.confirm !== 'ลบบัญชี') return json(req, { error: 'confirmation_required' }, 400);

  const admin = adminClient();
  // ลบไฟล์ใน Storage ของผู้ใช้ก่อน (ถ้ามี) เพราะไฟล์ไม่ถูก cascade
  const { data: buckets } = await admin.storage.listBuckets();
  for (const b of buckets || []) {
    const { data: files } = await admin.storage.from(b.name).list(who.user.id, { limit: 1000 });
    if (files?.length) await admin.storage.from(b.name).remove(files.map((f) => `${who.user.id}/${f.name}`));
  }

  const { error } = await admin.auth.admin.deleteUser(who.user.id);
  if (error) {
    console.error('delete-account failed', who.user.id, error.message);
    return json(req, { error: 'delete_failed' }, 500);
  }
  return json(req, { ok: true });
});
