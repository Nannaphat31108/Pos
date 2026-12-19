# ขายคล่อง POS (KhaiKlong)

ระบบขายหน้าร้าน (POS) แบบ Progressive Web App สำหรับร้านค้าไทย ใช้ผ่านเบราว์เซอร์บนมือถือ แท็บเล็ต หรือคอมพิวเตอร์ ไม่ต้องซื้อเครื่อง POS เฉพาะ และ**ขายต่อได้แม้เน็ตหลุด**

- ขายหน้าร้าน: หมวดสินค้า, ค้นหา, หัวสแกนบาร์โค้ด USB, สแกนด้วยกล้อง (BarcodeDetector), ส่วนลด
- ชำระเงินสด (ปุ่มแบงก์ลัด + เงินทอน) / PromptPay (QR ใส่ยอดอัตโนมัติ) / โอน / บัตร / เงินสด+โอน
- ตรวจสลิปด้วย EasySlip API v2 พร้อมกันสลิปซ้ำ 2 ชั้น หรือยืนยันด้วยตา (บันทึกว่ายังไม่ได้ตรวจ)
- เปิด/ปิดกะ, เงินเข้า/ออก, นับแบงก์-เหรียญตอนปิดกะ, ยอดขาด/เกินแยกตามพนักงาน
- สิทธิ์ 3 ระดับ เจ้าของ > ผู้จัดการ > แคชเชียร์, ยกเลิกบิลต้องมีเหตุผล (แคชเชียร์ต้องให้ผู้จัดการใส่ PIN), audit log
- ออฟไลน์: บิลบันทึกลง IndexedDB ก่อนเสมอ แล้ว sync อัตโนมัติ (API idempotent ด้วย uuid), เลขบิลต่อเครื่อง เช่น `R01-000123`
- VAT รวมใน/แยกนอก, ใบกำกับภาษีอย่างย่อ, ใบกำกับภาษีเต็มรูป (เลขชุดแยก), พิมพ์ 58/80 มม., ใบเสร็จออนไลน์ผ่าน QR
- โมดูลร้านอาหาร: ผังโต๊ะ, QR ให้ลูกค้าสั่งเอง, ส่งครัว/เสิร์ฟ, ย้ายโต๊ะ, แยกจ่าย
- โมดูลสปา/คลินิก/ร้านตัดผม: จองคิว, ตรวจคิวชน, ค่าคอม % หรือบาทต่อครั้ง
- แจ้งเตือน LINE Messaging API: สรุปรายวัน, สต็อกใกล้หมด, ยกเลิกบิล, ปิดกะขาด/เกิน
- รายงาน และ Export Excel (.xlsx จริง 6 sheet)

## โครงสร้างโปรเจกต์

```
index.html, order.html      หน้าแอป POS และหน้าลูกค้าสั่งอาหาร
receipt.php                 ใบเสร็จออนไลน์ receipt.php?u=<uuid>
install.php                 ติดตั้งผ่านเว็บหรือ CLI
sw.js, manifest.webmanifest PWA (แคชหน้าแอปไว้ใช้ออฟไลน์) — ไอคอนอยู่ที่ assets/icons/ (ห้ามใช้ /icons/ เพราะ Apache จองไว้)
assets/  app.js (แกน+ขาย+ชำระเงิน+ใบเสร็จ), views.js (หน้าอื่น ๆ), store.js (API + IndexedDB + sync),
         qr.js (QR + PromptPay), order.js, app.css
api/     index.php (ทุก endpoint), bootstrap.php (DB, auth, VAT), schema.sql, migrations/, lib/ (slip, line, xlsx, migrate)
bin/migrate.php             รัน migration + สร้างเจ้าของจาก env (ใช้ตอน container เริ่ม)
cron/daily_summary.php      ส่งสรุปยอดรายวันเข้า LINE
docker/, Dockerfile, render.yaml   สำหรับ deploy บน Render
tests/                      ชุดทดสอบ API, Excel, หน้าเว็บ (Playwright)
```

## รันในเครื่อง (SQLite)

ต้องมี PHP 8.1+ พร้อม `pdo_sqlite`, `zip`, `curl`

```bash
php install.php --shop="ร้านทดสอบ" --owner=owner --pin=1234 --demo --business_type=restaurant
php -S 127.0.0.1:8080
```

เปิด http://127.0.0.1:8080 แล้วเข้าสู่ระบบ `owner / 1234` (ข้อมูลตัวอย่างมี `manager / 2222` และ `cashier / 1111`, โต๊ะ T1–T6)
`--business_type` เลือกได้ `retail`, `restaurant`, `service`  หรือจะเปิด `install.php` ในเบราว์เซอร์แล้วกรอกฟอร์มก็ได้

ฐานข้อมูลเลือกจาก environment:
- มี `DATABASE_URL=postgres://user:pass@host:5432/db` → ใช้ PostgreSQL
- ไม่มี → ใช้ไฟล์ `config.php` ที่ install.php สร้าง (ค่าเริ่มต้น SQLite ที่ `data/khaiklong.sqlite`)

> หมายเหตุ: กล้องสแกนบาร์โค้ด, service worker และการติดตั้ง PWA ต้องเปิดผ่าน HTTPS (หรือ localhost)

## Deploy บน Render

1. push repo นี้ขึ้น GitHub
2. เตรียมฐานข้อมูล Render Postgres (แผนฟรีมีได้ 1 ตัวต่อ workspace จะใช้ตัวที่มีอยู่แล้วร่วมกับโปรเจกต์อื่นก็ได้)
   แล้วคัดลอก **External Database URL** จากหน้า Database → Connect
3. ที่ Render เลือก **New → Blueprint** แล้วเลือก repo และ branch — Render จะอ่าน `render.yaml` และสร้าง web service `khaiklong-pos`
   (Docker: php:8.3-apache + pdo_pgsql + pdo_sqlite + zip + curl)
4. กรอกค่าที่ Render ถาม: `DATABASE_URL` (URL จากข้อ 2), `OWNER_PIN` (ตัวเลข 4-8 หลัก)
   และถ้ามี `EASYSLIP_API_KEY`, `LINE_CHANNEL_ACCESS_TOKEN`, `LINE_TO` (เว้นว่างแล้วไปตั้งในหน้าตั้งค่าของแอปทีหลังได้)
5. ตอน container เริ่ม `docker/entrypoint.sh` จะรัน `bin/migrate.php` → สร้างตารางใน schema `khaiklong` (ตาม `DB_SCHEMA`)
   แยกจากตารางของโปรเจกต์อื่นใน `public` แล้วสร้างบัญชีเจ้าของจาก `OWNER_USERNAME` / `OWNER_PIN`
6. เปิด URL ของ service แล้วเข้าสู่ระบบ จากนั้นกด "ติดตั้งแอป" / "เพิ่มลงหน้าจอหลัก" ในเบราว์เซอร์

ถ้าใช้ฐานข้อมูลของตัวเองที่สร้างใหม่ จะใช้ Internal Database URL แทนได้ (เร็วกว่า แต่ต้องอยู่ region เดียวกับ web service)

ตัวแปร environment ที่ใช้ได้

| ตัวแปร | ความหมาย |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `DB_SCHEMA` | schema ที่เก็บตาราง (ค่าใน render.yaml คือ `khaiklong`) ใช้แยกตารางเมื่อใช้ฐานข้อมูลร่วมกับโปรเจกต์อื่น |
| `OWNER_USERNAME`, `OWNER_PIN`, `OWNER_NAME` | บัญชีเจ้าของที่สร้างครั้งแรก |
| `SHOP_NAME`, `BUSINESS_TYPE`, `SEED_DEMO=1` | ใช้ตอนสร้างครั้งแรกเท่านั้น |
| `EASYSLIP_API_KEY` | API key EasySlip (ถ้าตั้งไว้ไม่ต้องกรอกในหน้าตั้งค่า) |
| `LINE_CHANNEL_ACCESS_TOKEN`, `LINE_TO` | LINE Messaging API |

ค่าลับทั้งหมดอยู่ใน environment หรือในฐานข้อมูลเท่านั้น ไม่ถูกส่งกลับไปที่ browser และ `config.php` / `.env` อยู่ใน `.gitignore`

### ข้อจำกัดของ Render แผนฟรี
- **web service หลับ** เมื่อไม่มีคนใช้ประมาณ 15 นาที ครั้งแรกที่เปิดจะรอ ~1 นาที ระหว่างนั้นแอปที่ติดตั้งแล้วยังขายได้ (บิลรอใน outbox แล้ว sync เมื่อ server ตื่น)
- **Render Postgres ฟรีมีวันหมดอายุ** (30 วันหลังสร้าง) ต้องอัปเกรดหรือ export ข้อมูลออกก่อนหมดอายุ ไม่งั้นข้อมูลหาย
- ดิสก์ของ web service ไม่ถาวร ห้ามใช้ SQLite บน Render (ต้องใช้ Postgres)
- **Postgres ฟรีมีได้ 1 ตัวต่อ workspace** — render.yaml จึงไม่สร้างฐานข้อมูลเอง ให้ใส่ `DATABASE_URL` ของตัวที่มีอยู่
- **Cron Job ไม่มีแผนฟรี** render.yaml จึงไม่มี cron ให้กดปุ่ม **"ส่งสรุปเข้า LINE ตอนนี้"** ในหน้ารายงาน
  หรือตั้ง cron ภายนอกให้รัน `php cron/daily_summary.php` (เช่นใน Render Cron Job แบบเสียเงิน)

## ตั้งค่า EasySlip (ตรวจสลิป)

1. สมัครที่ https://developer.easyslip.com แล้วสร้าง API key (ถ้าจะใช้ "ตรวจบัญชีผู้รับ" ให้ลงทะเบียนบัญชีธนาคารของร้านในระบบ EasySlip ด้วย)
2. ในแอป: **ตั้งค่า → ตรวจสลิป** เลือก `EasySlip API v2` แล้วใส่ API key (หรือตั้ง env `EASYSLIP_API_KEY`)
3. ตอนรับเงิน PromptPay/โอน แคชเชียร์กด "เลือก/ถ่ายรูปสลิป" หรือ "สแกน QR สลิป"
   - ระบบอ่าน QR บนสลิปในเครื่องก่อน (ส่งแค่ `payload`) ถ้าอ่านไม่ได้จะส่งรูปแบบ base64
   - ส่ง `matchAmount` (ยอดบิล) และ `checkDuplicate=true` ไปที่ `POST https://api.easyslip.com/v2/verify/bank`
   - เก็บ `transRef` ไว้ในตาราง `slip_checks` กันสลิปเดิมใช้กับบิลอื่นซ้ำอีกชั้น
4. ถ้ายังไม่ตั้งค่า หรือออฟไลน์ กด **"ยืนยันรับเงิน (ตรวจด้วยตา)"** ได้ บิลจะบันทึก `slip_verified = 0`

## ตั้งค่า LINE Messaging API

LINE Notify ปิดบริการแล้ว ระบบนี้ใช้ Messaging API (push message) แทน

1. เข้า https://developers.line.biz → สร้าง Provider → สร้าง **Messaging API channel** (ได้บัญชี LINE OA)
2. แท็บ Messaging API → **Channel access token (long-lived)** → Issue แล้วคัดลอก
3. หา `userId` ของเจ้าของ: แท็บ Basic settings → **Your user ID** (ขึ้นต้นด้วย `U`)
   ถ้าจะส่งเข้ากลุ่ม: เชิญ OA เข้ากลุ่ม แล้วดู `groupId` (ขึ้นต้นด้วย `C`) จาก webhook event
4. เพิ่ม OA เป็นเพื่อนในแอป LINE (ไม่งั้นส่งหาไม่ได้)
5. ในแอป: **ตั้งค่า → แจ้งเตือน LINE** ใส่ token และ userId/groupId แล้วกด "ทดสอบส่ง"

ถ้า LINE ล่มหรือ token ผิด การขาย/ยกเลิกบิล/ปิดกะยังทำงานปกติ (ส่งแจ้งเตือนแบบไม่บล็อก) ส่วนแผนฟรีของ LINE OA ส่งได้จำกัดจำนวนข้อความต่อเดือน

## การทดสอบ

```bash
sh tests/run.sh                                     # API + Excel + cron บน SQLite (ใช้ mock EasySlip/LINE)
TEST_DATABASE_URL=postgres://... sh tests/run.sh    # รันซ้ำบน PostgreSQL ด้วย (ฐานข้อมูลจะถูกล้าง!)
sh tests/e2e.sh                                     # หน้าเว็บจริงด้วย Playwright (ต้องมี node + playwright, python3 + opencv สำหรับอ่าน QR)
```

ครอบคลุม: login/PIN ผิดหน่วงเวลา, ซ่อนค่าลับ, sync ซ้ำด้วย uuid เดิม, VAT รวม/แยก, void ที่ต้องอนุมัติ + คืนสต็อก, ปิดกะเงินขาด/เกิน,
ตรวจสลิป (ผ่าน/ซ้ำ/ยอดไม่ตรง/ไม่พบ/key ผิด/base64), LINE (ส่ง/ล่ม), Excel เปิดด้วย openpyxl ได้, QR สั่งอาหาร (ไม่เชื่อราคาจาก client),
แยกจ่าย, คิวชน, ค่าคอม, ออฟไลน์ขาย 3 บิลแล้ว sync ครบเลขไม่ซ้ำ, 2 เครื่องเลขบิลไม่ชน, QR PromptPay สแกนได้และ CRC ถูก

## หมายเหตุด้านภาษี

ใบกำกับภาษีอย่างย่อที่ออกจากเครื่องบันทึกการเก็บเงิน (POS) **ต้องได้รับอนุมัติจากกรมสรรพากร** ก่อนใช้งานจริง
(ยื่นคำขอ ภ.พ.06 ที่สรรพากรพื้นที่) แล้วนำเลขที่อนุญาตมาใส่ในช่อง "เลขที่อนุญาตเครื่อง POS" ในหน้าตั้งค่า
ระบบนี้ช่วยออกเอกสารและรายงานภาษีขาย แต่ผู้ประกอบการต้องตรวจสอบความถูกต้องตามกฎหมายเอง

## แอปอื่นใน repo นี้

| โฟลเดอร์ | แอป | Deploy |
|---|---|---|
| `chiwit-chan/` | **ชีวิตฉัน** — แอปจัดการชีวิตประจำวัน (React + Supabase) | Render Static Site แยก (service `chiwit-chan` ใน `render.yaml`) ดู [chiwit-chan/README.md](chiwit-chan/README.md) |

โฟลเดอร์ `chiwit-chan/` ไม่ถูกรวมใน Docker image ของ POS (`.dockerignore`) และ build แยกกันตาม `buildFilter`
