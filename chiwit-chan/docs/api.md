# API สำหรับแอปอื่น (Flutter)

ทุกแอปคุยกับ Supabase โดยตรงด้วย `supabase_flutter` ใช้ anon key + JWT ของผู้ใช้ — RLS ทำให้เห็นเฉพาะข้อมูลของตัวเอง
ชื่อตาราง/คอลัมน์ด้านล่างตรงกับ `web/src/api/types.ts` และ `supabase/migrations/`

## หลักการ

- `id` เป็น uuid สร้างฝั่ง client ได้ (เพื่อ optimistic update) หรือปล่อยให้ฐานข้อมูลสร้าง
- `user_id` ไม่ต้องส่ง — ค่าเริ่มต้นคือ `auth.uid()`
- วันที่ `date` = `'YYYY-MM-DD'`, เวลา `time` = `'HH:MM'` ตามเวลาไทย (ห้ามแปลงเป็น UTC)
- PostgREST คืนได้ครั้งละไม่เกิน 1000 แถว → ใช้ `.range()` แบ่งหน้า
- Realtime: subscribe `postgres_changes` ตาราง `public.<table>` filter `user_id=eq.<uid>` (DELETE กรองไม่ได้ ส่งมาเฉพาะคีย์หลัก)

## ตาราง (เฟส 1)

| ตาราง | คอลัมน์หลัก | หมายเหตุ |
|---|---|---|
| `profiles` | `id`, `display_name` | สร้างอัตโนมัติตอนสมัคร |
| `user_settings` | `theme_color`, `theme_mode` (`''`/`light`/`dark`), `pin_hash`, `pin_salt`, `pin_len` | 1 แถวต่อผู้ใช้ |
| `categories` | `grp` (`out`/`in`/`task`/`note`), `parent_id`, `name`, `sort`, `monthly_budget` | หมวดย่อยมี `parent_id`; สร้างหมวดเริ่มต้นให้ตอนสมัคร |
| `tasks` | `title`, `due_date`, `due_time`, `priority` (0–2), `remind_min` (null/0/15/60/1440), `category_id`, `subcategory_id`, `place`, `note`, `done`, `done_at` | |
| `events` | `title`, `date`, `start_time`, `end_time`, `repeat` (`''`/`daily`/`weekdays`/`weekly`), `place`, `remind_min`, `note` | นัดทำซ้ำเก็บแถวเดียว คำนวณวันด้วย `occurs()` |
| `notes` | `title`, `body`, `category_id`, `subcategory_id`, `tags` (text[]) | ค้นด้วย `ilike` (มี trigram index) |
| `goals` | `title`, `current`, `target`, `unit`, `deadline`, `note` | |
| `habits` | `title`, `note` | |
| `habit_logs` | `habit_id`, `day` | คีย์หลัก (habit_id, day) — มีแถว = ติ๊กวันนั้นแล้ว |
| `accounts` | `name`, `opening_balance`, `balance_as_of`, `note` | ยอดปัจจุบันอ่านจาก view `account_balances` |
| `transactions` | `type` (`in`/`out`), `amount` (>0), `date`, `category_id`, `subcategory_id`, `account_id`, `note`, `source` | `category_id` ต้องเป็นหมวดกลุ่มเดียวกับ `type` |

## View

- `account_balances(id, name, balance)` — ยอด = `opening_balance` + รายการที่บันทึกหลัง `balance_as_of`

## Edge Functions

| ชื่อ | Method | Body | ผลลัพธ์ |
|---|---|---|---|
| `delete-account` | POST + JWT | `{ "confirm": "ลบบัญชี" }` | `{ ok: true }` แล้วลบผู้ใช้และข้อมูลทุกตาราง |

(เฟส 2–4 จะเพิ่ม RPC และ function อื่นๆ ในไฟล์นี้)
