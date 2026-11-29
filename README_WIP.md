# NexPOS — โค้ดที่ทำไว้แล้ว (ยังไม่เสร็จ)

## เสร็จและทดสอบแล้ว
- api/schema.sql — โครงสร้างฐานข้อมูลทั้งหมด (ใช้ {PK}/{TBL} แทนส่วนที่ต่างกันระหว่าง SQLite/MySQL)
- api/bootstrap.php — PDO, settings, auth (Bearer token), สิทธิ์ 3 ระดับ, audit log, คำนวณ VAT
- api/index.php — API ทั้งหมด: login, bootstrap, sync บิลแบบ idempotent, void + PIN อนุมัติ,
  ใบกำกับเต็มรูป, ตรวจสลิป, กะ/นับเงิน, สินค้า/สต็อก, ผู้ใช้, ตั้งค่า, โต๊ะ + QR สั่งเอง,
  จองคิว + ค่าคอม, รายงาน, export Excel, audit
- api/lib/slip.php — EasySlip v2 + กันสลิปซ้ำ
- api/lib/line.php — LINE Messaging API push + ข้อความสรุปรายวัน
- api/lib/xlsx.php — เขียนไฟล์ .xlsx โดยไม่ต้องใช้ Composer
- install.php — ติดตั้งผ่านเว็บหรือ CLI พร้อมข้อมูลตัวอย่าง
- cron/daily_summary.php — ส่งสรุปเข้า LINE
- assets/qr.js — QR generator + PromptPay payload (ทดสอบด้วย OpenCV ผ่านทั้ง 5 แบบ)
- assets/store.js — API client, IndexedDB outbox, sync อัตโนมัติ, เลขบิลต่อเครื่อง

## ยังไม่ได้ทำ
- index.html + assets/app.js + assets/app.css (หน้าจอทั้งหมด)
- sw.js, manifest.webmanifest, ไอคอน
- order.html (หน้าลูกค้าสั่งอาหาร), receipt.php (ใบเสร็จออนไลน์)
- รองรับ PostgreSQL (DATABASE_URL), Dockerfile, render.yaml

## ทดสอบในเครื่อง
php install.php --shop="ร้านทดสอบ" --owner=owner --pin=1234 --demo --business_type=restaurant
php -S 127.0.0.1:8080
