<?php
// ติดตั้ง NexPOS: เปิดไฟล์นี้ในเบราว์เซอร์ครั้งแรก หรือรันผ่าน CLI:
// php install.php --db=sqlite --shop="ร้านทดสอบ" --owner=owner --pin=1234 [--demo]
declare(strict_types=1);
date_default_timezone_set('Asia/Bangkok');

$root = __DIR__;
$cfgFile = "$root/config.php";
$cli = PHP_SAPI === 'cli';

function do_install(array $o, string $root): string
{
    $cfg = ['db' => $o['db'] === 'mysql' ? 'mysql' : 'sqlite', 'sqlite_path' => "$root/data/nexpos.sqlite",
        'mysql' => ['host' => $o['host'] ?? 'localhost', 'port' => (int)($o['port'] ?? 3306), 'name' => $o['name'] ?? '', 'user' => $o['user'] ?? '', 'pass' => $o['pass'] ?? '']];
    if (!preg_match('/^[a-z0-9_.]{2,30}$/', $o['owner'] ?? '')) throw new RuntimeException('ชื่อผู้ใช้เจ้าของต้องเป็นภาษาอังกฤษ/ตัวเลข');
    if (!preg_match('/^\d{4,8}$/', $o['pin'] ?? '')) throw new RuntimeException('PIN ต้องเป็นตัวเลข 4-8 หลัก');

    if ($cfg['db'] === 'mysql') {
        $pdo = new PDO("mysql:host={$cfg['mysql']['host']};port={$cfg['mysql']['port']};dbname={$cfg['mysql']['name']};charset=utf8mb4", $cfg['mysql']['user'], $cfg['mysql']['pass']);
        $pk = 'INT AUTO_INCREMENT PRIMARY KEY'; $tbl = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
    } else {
        @mkdir("$root/data", 0775, true);
        $pdo = new PDO('sqlite:' . $cfg['sqlite_path']);
        $pk = 'INTEGER PRIMARY KEY AUTOINCREMENT'; $tbl = '';
    }
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $sql = str_replace(['{PK}', '{TBL}'], [$pk, $tbl], file_get_contents("$root/api/schema.sql"));
    $sql = preg_replace('/^--.*$/m', '', $sql);
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) $pdo->exec($stmt);

    $now = date('Y-m-d H:i:s');
    $pdo->prepare('INSERT INTO users (name, username, pin_hash, role, active, created_at) VALUES (?,?,?,?,1,?)')
        ->execute([$o['owner_name'] ?? 'เจ้าของร้าน', $o['owner'], password_hash($o['pin'], PASSWORD_DEFAULT), 'owner', $now]);
    $set = $pdo->prepare('INSERT INTO settings (k, v) VALUES (?, ?)');
    $set->execute(['shop_name', $o['shop'] ?? 'ร้านของฉัน']);
    $type = $o['business_type'] ?? 'retail';
    $set->execute(['business_type', $type]);
    $set->execute(['mod_tables', $type === 'restaurant' ? '1' : '0']);
    $set->execute(['mod_appointments', $type === 'service' ? '1' : '0']);

    if (!empty($o['demo'])) seed_demo($pdo, $now);

    file_put_contents("$root/config.php", "<?php\n// สร้างโดย install.php — อย่าเผยแพร่ไฟล์นี้\nreturn " . var_export($cfg, true) . ";\n");
    return 'ok';
}

function seed_demo(PDO $pdo, string $now): void
{
    $cat = $pdo->prepare('INSERT INTO categories (name, sort) VALUES (?, ?)');
    foreach (['เครื่องดื่ม', 'อาหาร', 'ขนม', 'บริการ'] as $i => $c) $cat->execute([$c, $i]);
    $p = $pdo->prepare('INSERT INTO products (category_id, name, kind, price, cost, track_stock, stock, low_stock, duration_min, commission_type, commission_value, color, active, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?)');
    $items = [
        [1, 'อเมริกาโน่เย็น', 'goods', 55, 18, 0, 0, 0, 0, 'none', 0, '#16a34a'],
        [1, 'ลาเต้เย็น', 'goods', 65, 22, 0, 0, 0, 0, 'none', 0, '#16a34a'],
        [1, 'ชาไทย', 'goods', 50, 15, 0, 0, 0, 0, 'none', 0, '#f97316'],
        [1, 'น้ำดื่ม', 'goods', 10, 4, 1, 48, 12, 0, 'none', 0, '#0ea5e9'],
        [2, 'ข้าวกะเพราหมู', 'goods', 60, 25, 0, 0, 0, 0, 'none', 0, '#dc2626'],
        [2, 'ข้าวผัดกุ้ง', 'goods', 70, 30, 0, 0, 0, 0, 'none', 0, '#dc2626'],
        [3, 'บราวนี่', 'goods', 45, 15, 1, 8, 5, 0, 'none', 0, '#a16207'],
        [3, 'ครัวซองต์', 'goods', 40, 14, 1, 12, 4, 0, 'none', 0, '#a16207'],
        [4, 'ตัดผมชาย', 'service', 150, 0, 0, 0, 0, 30, 'percent', 40, '#7c3aed'],
        [4, 'นวดไทย 60 นาที', 'service', 300, 0, 0, 0, 0, 60, 'fixed', 100, '#7c3aed'],
    ];
    foreach ($items as $it) $p->execute([...$it, $now]);
    $u = $pdo->prepare('INSERT INTO users (name, username, pin_hash, role, active, created_at) VALUES (?,?,?,?,1,?)');
    $u->execute(['สมชาย (ผู้จัดการ)', 'manager', password_hash('2222', PASSWORD_DEFAULT), 'manager', $now]);
    $u->execute(['มาลี (แคชเชียร์)', 'cashier', password_hash('1111', PASSWORD_DEFAULT), 'cashier', $now]);
    $t = $pdo->prepare('INSERT INTO dining_tables (name, zone, token, sort, active) VALUES (?,?,?,?,1)');
    foreach (['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as $i => $n) $t->execute([$n, $i < 4 ? 'ในร้าน' : 'ระเบียง', bin2hex(random_bytes(12)), $i]);
}

/* ---------- CLI ---------- */
if ($cli) {
    $o = [];
    foreach (array_slice($argv, 1) as $a) if (preg_match('/^--([a-z_]+)(?:=(.*))?$/', $a, $m)) $o[$m[1]] = $m[2] ?? '1';
    if (is_file($cfgFile) && empty($o['force'])) exit("ติดตั้งไปแล้ว (ลบ config.php หรือใช้ --force)\n");
    try { do_install($o + ['db' => 'sqlite'], $root); echo "ติดตั้งเสร็จ\n"; } catch (Throwable $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
    exit;
}

/* ---------- Web ---------- */
$msg = '';
if (is_file($cfgFile)) { header('Location: ./'); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try { do_install($_POST, $root); header('Location: ./?installed=1'); exit; }
    catch (Throwable $e) { $msg = $e->getMessage(); @unlink($cfgFile); }
}
$h = fn($s) => htmlspecialchars((string)$s);
?><!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ติดตั้ง NexPOS</title><link rel="stylesheet" href="assets/app.css"></head>
<body class="install"><form method="post" class="card" style="max-width:480px;margin:24px auto">
<h2>ติดตั้ง NexPOS</h2>
<?php if ($msg): ?><div class="alert err"><?= $h($msg) ?></div><?php endif ?>
<label>ชื่อร้าน<input name="shop" required value="<?= $h($_POST['shop'] ?? '') ?>"></label>
<label>ประเภทธุรกิจ<select name="business_type">
  <option value="retail">ร้านค้าปลีก / คาเฟ่</option><option value="restaurant">ร้านอาหาร (มีผังโต๊ะ + QR สั่งเอง)</option><option value="service">สปา / คลินิก / ร้านตัดผม (จองคิว + ค่าคอม)</option>
</select></label>
<label>ฐานข้อมูล<select name="db" onchange="document.getElementById('my').hidden=this.value!=='mysql'">
  <option value="sqlite">SQLite (ไม่ต้องตั้งค่า เหมาะกับร้านเดียว)</option><option value="mysql">MySQL / MariaDB</option></select></label>
<div id="my" hidden>
  <label>Host<input name="host" value="localhost"></label><label>Database<input name="name"></label>
  <label>User<input name="user"></label><label>Password<input name="pass" type="password"></label>
</div>
<hr><label>ชื่อเจ้าของ<input name="owner_name" value="เจ้าของร้าน"></label>
<label>ชื่อผู้ใช้ (ภาษาอังกฤษ)<input name="owner" value="owner" required></label>
<label>PIN 4-8 หลัก<input name="pin" inputmode="numeric" required pattern="\d{4,8}"></label>
<label class="row"><input type="checkbox" name="demo" value="1" checked> ใส่ข้อมูลตัวอย่าง (สินค้า, พนักงาน manager/2222, cashier/1111, โต๊ะ)</label>
<button class="btn primary block">ติดตั้ง</button></form></body></html>
