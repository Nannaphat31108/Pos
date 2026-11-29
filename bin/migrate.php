<?php
// รันตอน container เริ่มทำงาน (docker/entrypoint.sh) หรือรันเองหลังอัปเดตโค้ด:
//   php bin/migrate.php
// - สร้าง/อัปเดตตารางตาม migration ที่ยังไม่ได้รัน
// - ถ้ายังไม่มีเจ้าของ และตั้ง env OWNER_USERNAME / OWNER_PIN ไว้ จะสร้างบัญชีเจ้าของให้
// - SHOP_NAME, BUSINESS_TYPE (retail|restaurant|service), SEED_DEMO=1 ใช้ตอนสร้างครั้งแรกเท่านั้น
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require dirname(__DIR__) . '/api/bootstrap.php';
require dirname(__DIR__) . '/api/lib/migrate.php';

$cfg = app_config();
if (!$cfg) { fwrite(STDERR, "ไม่มี DATABASE_URL และยังไม่ได้รัน install.php — ข้าม migration\n"); exit(0); }

$pdo = null;
for ($i = 1; $i <= 10; $i++) {   // รอฐานข้อมูลพร้อม (Render Postgres อาจเริ่มช้ากว่า web)
    try { $pdo = db_connect($cfg); break; }
    catch (PDOException $e) { fwrite(STDERR, "เชื่อมต่อฐานข้อมูลไม่ได้ (ครั้งที่ $i): {$e->getMessage()}\n"); sleep(3); }
}
if (!$pdo) exit(1);

$applied = run_migrations($pdo);
echo $applied ? 'รัน migration: ' . implode(', ', $applied) . "\n" : "ฐานข้อมูลเป็นเวอร์ชันล่าสุดแล้ว\n";

$owners = (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'owner'")->fetchColumn();
$ou = getenv('OWNER_USERNAME') ?: ''; $op = getenv('OWNER_PIN') ?: '';
if ($owners === 0) {
    if ($ou === '' || $op === '') { echo "ยังไม่มีบัญชีเจ้าของ: ตั้ง OWNER_USERNAME และ OWNER_PIN หรือเปิด install.php\n"; exit(0); }
    create_owner($pdo, strtolower($ou), $op, getenv('OWNER_NAME') ?: 'เจ้าของร้าน');
    save_initial_settings($pdo, getenv('SHOP_NAME') ?: 'ร้านของฉัน', getenv('BUSINESS_TYPE') ?: 'retail');
    if (getenv('SEED_DEMO') === '1' && !(int)$pdo->query('SELECT COUNT(*) FROM products')->fetchColumn()) seed_demo($pdo, date('Y-m-d H:i:s'));
    echo "สร้างบัญชีเจ้าของ $ou แล้ว\n";
}
