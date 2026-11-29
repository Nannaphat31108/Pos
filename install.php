<?php
// ติดตั้ง ขายคล่อง POS: เปิดไฟล์นี้ในเบราว์เซอร์ครั้งแรก หรือรันผ่าน CLI:
// php install.php --db=sqlite|pgsql|mysql [--url=postgres://...] --shop="ร้านทดสอบ" --owner=owner --pin=1234 [--demo]
declare(strict_types=1);
date_default_timezone_set('Asia/Bangkok');

$root = __DIR__;
$cfgFile = "$root/config.php";
$cli = PHP_SAPI === 'cli';

require __DIR__ . '/api/bootstrap.php';
require __DIR__ . '/api/lib/migrate.php';

/** ระบบติดตั้งแล้วหรือยัง: มี config.php หรือ (ใช้ DATABASE_URL และมีเจ้าของแล้ว) */
function is_installed(string $cfgFile): bool
{
    if (is_file($cfgFile)) return true;
    if (!getenv('DATABASE_URL')) return false;
    try {
        $pdo = db_connect(app_config());
        return table_exists($pdo, 'users') && (int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'owner'")->fetchColumn() > 0;
    } catch (Throwable) { return false; }
}

function do_install(array $o, string $root): string
{
    $useEnv = (bool)getenv('DATABASE_URL');
    $driver = $useEnv ? 'pgsql' : (in_array($o['db'] ?? '', ['mysql', 'pgsql'], true) ? $o['db'] : 'sqlite');
    // --sqlite=path ใช้ได้เฉพาะ CLI (เช่นชุดทดสอบ) ผ่านเว็บใช้ data/khaiklong.sqlite เสมอ
    $sqlitePath = PHP_SAPI === 'cli' && !empty($o['sqlite']) ? $o['sqlite'] : "$root/data/khaiklong.sqlite";
    $cfg = ['db' => $driver, 'sqlite_path' => $sqlitePath];
    if ($driver === 'mysql') {
        $cfg['mysql'] = ['host' => $o['host'] ?? 'localhost', 'port' => (int)($o['port'] ?? 0) ?: 3306, 'name' => $o['name'] ?? '', 'user' => $o['user'] ?? '', 'pass' => $o['pass'] ?? ''];
    } elseif ($driver === 'pgsql') {
        $cfg['pgsql'] = $useEnv ? app_config()['pgsql'] : (!empty($o['url']) ? parse_database_url($o['url'])
            : ['host' => $o['host'] ?? 'localhost', 'port' => (int)($o['port'] ?? 0) ?: 5432, 'name' => $o['name'] ?? '', 'user' => $o['user'] ?? '', 'pass' => $o['pass'] ?? '', 'sslmode' => $o['sslmode'] ?? 'prefer']);
    }
    if (!preg_match('/^[a-z0-9_.]{2,30}$/', $o['owner'] ?? '')) throw new RuntimeException('ชื่อผู้ใช้เจ้าของต้องเป็นภาษาอังกฤษ/ตัวเลข');
    if (!preg_match('/^\d{4,8}$/', $o['pin'] ?? '')) throw new RuntimeException('PIN ต้องเป็นตัวเลข 4-8 หลัก');

    if ($driver === 'sqlite') @mkdir("$root/data", 0775, true);
    $pdo = db_connect($cfg);
    run_migrations($pdo);
    if ((int)$pdo->query("SELECT COUNT(*) FROM users WHERE role = 'owner'")->fetchColumn() > 0) {
        throw new RuntimeException('ฐานข้อมูลนี้มีบัญชีเจ้าของอยู่แล้ว');
    }

    $now = date('Y-m-d H:i:s');
    create_owner($pdo, $o['owner'], $o['pin'], $o['owner_name'] ?? 'เจ้าของร้าน');
    save_initial_settings($pdo, $o['shop'] ?? 'ร้านของฉัน', $o['business_type'] ?? 'retail');
    if (!empty($o['demo'])) seed_demo($pdo, $now);

    // DATABASE_URL มาจาก environment อยู่แล้ว ไม่ต้องเขียนรหัสผ่านลงไฟล์
    if (!$useEnv) file_put_contents("$root/config.php", "<?php\n// สร้างโดย install.php — อย่าเผยแพร่ไฟล์นี้\nreturn " . var_export($cfg, true) . ";\n");
    return 'ok';
}

/* ---------- CLI ---------- */
if ($cli) {
    $o = [];
    foreach (array_slice($argv, 1) as $a) if (preg_match('/^--([a-z_]+)(?:=(.*))?$/', $a, $m)) $o[$m[1]] = $m[2] ?? '1';
    if (is_installed($cfgFile) && empty($o['force'])) exit("ติดตั้งไปแล้ว (ลบ config.php หรือใช้ --force)\n");
    try { do_install($o + ['db' => 'sqlite'], $root); echo "ติดตั้งเสร็จ\n"; } catch (Throwable $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
    exit;
}

/* ---------- Web ---------- */
// บน Render ดิสก์ไม่ถาวร: ห้ามติดตั้งแบบ SQLite ผ่านเว็บ (กันคนอื่นเข้ามาตั้งตัวเป็นเจ้าของก่อน และข้อมูลหายตอน restart)
if (getenv('RENDER') && !getenv('DATABASE_URL')) {
    http_response_code(503);
    header('Content-Type: text/html; charset=utf-8');
    exit('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ยังไม่ได้ตั้งค่าฐานข้อมูล</title>'
        . '<div style="font-family:sans-serif;max-width:520px;margin:10vh auto;padding:16px"><h2>ยังไม่ได้ตั้งค่าฐานข้อมูล</h2>'
        . '<p>ใน Render Dashboard เปิด service นี้ → <b>Environment</b> แล้วเพิ่ม <code>DATABASE_URL</code> (External Database URL ของ Postgres) และ <code>OWNER_PIN</code> จากนั้นกด Save, rebuild and deploy</p></div>');
}
$msg = '';
if (is_installed($cfgFile)) { header('Location: ./'); exit; }
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    try { do_install($_POST, $root); header('Location: ./?installed=1'); exit; }
    catch (Throwable $e) { $msg = $e->getMessage(); }
}
$h = fn($s) => htmlspecialchars((string)$s);
?><!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ติดตั้ง ขายคล่อง POS</title><link rel="stylesheet" href="assets/app.css"></head>
<body class="install"><form method="post" class="card" style="max-width:480px;margin:24px auto">
<h2>ติดตั้ง ขายคล่อง POS</h2>
<?php if ($msg): ?><div class="alert err"><?= $h($msg) ?></div><?php endif ?>
<label>ชื่อร้าน<input name="shop" required value="<?= $h($_POST['shop'] ?? '') ?>"></label>
<label>ประเภทธุรกิจ<select name="business_type">
  <option value="retail">ร้านค้าปลีก / คาเฟ่</option><option value="restaurant">ร้านอาหาร (มีผังโต๊ะ + QR สั่งเอง)</option><option value="service">สปา / คลินิก / ร้านตัดผม (จองคิว + ค่าคอม)</option>
</select></label>
<?php if (getenv('DATABASE_URL')): ?>
<div class="alert ok">ใช้ PostgreSQL จาก DATABASE_URL (ตั้งค่าใน environment แล้ว)</div>
<?php else: ?>
<label>ฐานข้อมูล<select name="db" onchange="document.getElementById('my').hidden=this.value==='sqlite';document.getElementById('port').placeholder=this.value==='pgsql'?'5432':'3306'">
  <option value="sqlite">SQLite (ไม่ต้องตั้งค่า เหมาะกับร้านเดียว)</option><option value="pgsql">PostgreSQL</option><option value="mysql">MySQL / MariaDB</option></select></label>
<div id="my" hidden>
  <label>Host<input name="host" value="localhost"></label><label>Port<input name="port" id="port" inputmode="numeric" placeholder="3306"></label>
  <label>Database<input name="name"></label>
  <label>User<input name="user"></label><label>Password<input name="pass" type="password"></label>
</div>
<?php endif ?>
<hr><label>ชื่อเจ้าของ<input name="owner_name" value="เจ้าของร้าน"></label>
<label>ชื่อผู้ใช้ (ภาษาอังกฤษ)<input name="owner" value="owner" required></label>
<label>PIN 4-8 หลัก<input name="pin" inputmode="numeric" required pattern="\d{4,8}"></label>
<label class="row"><input type="checkbox" name="demo" value="1" checked> ใส่ข้อมูลตัวอย่าง (สินค้า, พนักงาน manager/2222, cashier/1111, โต๊ะ)</label>
<button class="btn primary block">ติดตั้ง</button></form></body></html>
