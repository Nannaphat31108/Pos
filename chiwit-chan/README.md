# ชีวิตฉัน (Chiwit Chan)

> อยู่ในโฟลเดอร์ `chiwit-chan/` ของ repo เดียวกับขายคล่อง POS แต่เป็นเว็บแยกอีกตัว deploy แยกบน Render (Static Site)
> คำสั่งทั้งหมดใน README นี้ให้รันจากโฟลเดอร์ `chiwit-chan/`

แอปจัดการชีวิตประจำวันแบบครบในที่เดียว: งาน ตาราง/นัดหมาย บันทึก เป้าหมาย นิสัยรายวัน และการเงิน
เป็น PWA ใช้บนมือถือเป็นหลัก ติดตั้งลงหน้าจอได้ UI ภาษาไทยทั้งหมด backend เป็น Supabase แยกชัดเจน เพื่อให้แอป Flutter ในอนาคตใช้ร่วมกันได้

## สถานะ

| เฟส | เนื้อหา | สถานะ |
|---|---|---|
| 1 | เข้าสู่ระบบ, งาน/ตาราง/บันทึก/เป้าหมาย/นิสัย/การเงินพื้นฐาน, PWA, export .ics, Privacy Policy, ลบบัญชี | ✅ |
| 2 | แก้หมวดหมู่, งบ, บัญชี, รายการประจำ, ค่าสมาชิก, เช็กเงินพอจ่าย, ธีม, PIN | ⏳ |
| 3 | AI: พูด/พิมพ์, อ่านรูปสลิป, ผู้ช่วยแชต | ⏳ |
| 4 | งานทีม + Realtime, Web Push | ⏳ |

ข้อจำกัดของเว็บและสิ่งที่รอเวอร์ชัน Flutter ดูที่ [TODO.md](TODO.md)

## โครงสร้าง

```
web/                 React + Vite + TypeScript (PWA, service worker เขียนเองใน src/sw.ts)
  src/api/types.ts   ชนิดข้อมูลตรงกับตารางในฐานข้อมูล
  src/store.tsx      โหลด/บันทึกข้อมูล (optimistic) + ซิงก์ realtime ข้ามเครื่อง
  src/lib/           วันที่ (เวลาไทย, พ.ศ.), .ics, สถิติ — มี unit test
  src/pages/         หน้าต่างๆ
supabase/
  migrations/        SQL schema + Row Level Security
  functions/         Edge Functions (Deno) เช่น delete-account
  tests/             ทดสอบ RLS ด้วย Postgres
docs/api.md          สรุปตาราง/ฟังก์ชัน สำหรับทำแอป Flutter
```

## รันในเครื่อง

ต้องมี Node.js 20+ และโปรเจกต์ Supabase (ใช้ของจริงบน supabase.com หรือรันในเครื่องด้วย Supabase CLI + Docker ก็ได้)

```bash
cp .env.example .env         # แล้วใส่ VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY
cd web
npm install
npm run dev                  # เปิด http://localhost:5173
```

คำสั่งอื่น (ในโฟลเดอร์ `web/`)

```bash
npm test          # unit test (รันด้วย TZ=Asia/Bangkok)
npm run build     # type-check + build ไป web/dist
npm run preview   # ทดสอบไฟล์ build (PWA/service worker ทำงานเฉพาะโหมดนี้)
```

### ใช้ Supabase ในเครื่อง (ทางเลือก)

```bash
npm i -g supabase           # หรือ brew install supabase/tap/supabase
supabase start              # ต้องมี Docker — จะแสดง API URL และ anon key ให้ใส่ใน .env
supabase db reset           # สร้างตารางจาก supabase/migrations
supabase functions serve    # รัน Edge Functions
```

อีเมล magic link ในเครื่องดูได้ที่ Inbucket (`http://localhost:54324`)

## ตั้งค่า Supabase (โปรเจกต์จริง)

1. สร้างโปรเจกต์ที่ [supabase.com](https://supabase.com) เลือก region **Southeast Asia (Singapore)** ใกล้ผู้ใช้ไทยที่สุด
2. ติดตั้ง CLI แล้วเชื่อมโปรเจกต์
   ```bash
   supabase login
   supabase link --project-ref <project-ref>
   ```
3. สร้างตาราง + RLS: `supabase db push`
4. Deploy Edge Functions และตั้งโดเมนที่อนุญาต
   ```bash
   supabase functions deploy delete-account
   supabase secrets set ALLOWED_ORIGINS=https://chiwit-chan.onrender.com
   ```
5. **Authentication → URL Configuration**
   - Site URL: `https://<โดเมนของคุณ>`
   - Redirect URLs: `https://<โดเมนของคุณ>/`, `http://localhost:5173/`
6. **Authentication → Providers**
   - Email: เปิดไว้ (ใช้ magic link) แนะนำตั้ง SMTP ของตัวเองใน Auth → SMTP Settings เพราะ SMTP ที่ Supabase ให้มาส่งได้จำกัดต่อชั่วโมง
   - Google (ถ้าต้องการ): สร้าง OAuth Client ใน Google Cloud Console แล้วใส่ Client ID/Secret ใส่ Authorized redirect URI เป็น `https://<project-ref>.supabase.co/auth/v1/callback`
7. **Realtime**: migration เพิ่มตารางเข้า publication `supabase_realtime` ให้แล้ว ไม่ต้องทำอะไรเพิ่ม

### ความปลอดภัยของข้อมูล

- ทุกตารางเปิด Row Level Security: ข้อมูลส่วนตัว (เงิน บันทึก ตาราง ฯลฯ) อ่าน/แก้ได้เฉพาะเจ้าของ
- trigger `check_owner_refs` กันไม่ให้รายการอ้างถึงหมวดหมู่/บัญชีของคนอื่น
- ลบบัญชี → ข้อมูลทุกตารางถูกลบตาม (`on delete cascade`)
- ฝั่งเว็บใช้แค่ anon key; service role key และ API key ของ AI อยู่ใน Supabase secrets เท่านั้น

### ทดสอบฐานข้อมูล (RLS)

ใช้ Postgres 15+ เปล่าๆ ได้ (ไม่ต้องมี Supabase) — `_auth_stub.sql` จำลอง schema `auth` และ role ของ Supabase

```bash
createdb chiwit_test
psql -d chiwit_test -v ON_ERROR_STOP=1 \
  -f supabase/tests/_auth_stub.sql \
  -f supabase/migrations/20261219000001_core.sql \
  -f supabase/tests/rls_core.sql
# ต้องขึ้นว่า "RLS core: ผ่านทั้งหมด"
```

## ตั้งค่า env

| ตัวแปร | ที่ไหน | ใช้ทำอะไร |
|---|---|---|
| `VITE_SUPABASE_URL` | `.env` / Render | URL ของโปรเจกต์ Supabase |
| `VITE_SUPABASE_ANON_KEY` | `.env` / Render | anon key (สาธารณะได้) |
| `VITE_SERVICE_OWNER` | `.env` / Render | ชื่อผู้ให้บริการในหน้า Privacy |
| `VITE_PRIVACY_CONTACT` | `.env` / Render | อีเมลติดต่อเรื่องข้อมูลส่วนบุคคล |
| `ALLOWED_ORIGINS` | `supabase secrets` | โดเมนที่เรียก Edge Functions ได้ |
| `ANTHROPIC_API_KEY` | `supabase secrets` | เฟส 3 (ห้ามใส่ใน `VITE_*`) |

**ห้าม commit ไฟล์ `.env`** (อยู่ใน `.gitignore` แล้ว)

## Deploy (Render)

เว็บนี้เป็น **Render Static Site** (ฟรี) กำหนดไว้ใน `render.yaml` ที่รากของ repo คู่กับ service ของ POS

**ครั้งแรก**
1. ที่ [dashboard.render.com](https://dashboard.render.com) → New → **Blueprint** → เลือก repo นี้ (ถ้าเคยสร้าง Blueprint ของ POS ไว้แล้ว ให้เข้า Blueprint เดิมแล้วกด **Manual Sync** — Render จะเห็น service ใหม่ชื่อ `chiwit-chan`)
2. ใส่ค่า env ที่ Render ถาม: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SERVICE_OWNER`, `VITE_PRIVACY_CONTACT`
3. รอ build เสร็จ จะได้ลิงก์ `https://chiwit-chan.onrender.com` (หรือชื่อใกล้เคียงถ้าชื่อนี้ถูกใช้แล้ว)
4. กลับไปใส่ลิงก์นี้ใน Supabase (Site URL / Redirect URLs) และ `supabase secrets set ALLOWED_ORIGINS=<ลิงก์>`

**หลังจากนั้น** push ขึ้น branch ที่ผูกไว้จะ deploy อัตโนมัติ เฉพาะเมื่อไฟล์ใน `chiwit-chan/` เปลี่ยน (`buildFilter`) — แก้ POS ไม่ทำให้เว็บนี้ build ใหม่ และ POS ก็ไม่รวมโฟลเดอร์นี้ใน Docker image (`.dockerignore`)

หมายเหตุ: ค่า `VITE_*` ถูกฝังตอน build ถ้าแก้ค่า env ใน Render ต้องกด **Manual Deploy → Clear build cache & deploy**

### ติดตั้งลงมือถือ

- **Android (Chrome):** เปิดเว็บ → เมนู ⋮ → “ติดตั้งแอป”
- **iPhone (Safari):** ปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม” (จำเป็นสำหรับการแจ้งเตือนในเฟส 4)

## หลักการเรื่องวันที่

- วันที่เก็บเป็น `date` และเวลาเป็น `time` ตามเวลาท้องถิ่นไทย ไม่มี timezone
- ฝั่งเว็บใช้ `ymd()` / `parseD()` ใน `web/src/lib/date.ts` **ห้ามใช้ `toISOString()` แปลงวันที่** (จะเป็นวันของ UTC ผิดช่วง 00:00–07:00)
- ฝั่งเซิร์ฟเวอร์ใช้ `public.th_today()` = `(now() at time zone 'Asia/Bangkok')::date`
- แสดงปีเป็น พ.ศ. ทุกที่ (ช่องเลือกวันที่ของเบราว์เซอร์จะแสดงตามภาษาเครื่อง จึงมีข้อความ พ.ศ. กำกับใต้ช่อง)
