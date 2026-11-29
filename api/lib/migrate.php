<?php
// ระบบ migration ที่ใช้ร่วมกันระหว่าง install.php และ bin/migrate.php (Render รันตอน container เริ่ม)
// - api/schema.sql คือ migration แรก (001_schema)
// - ไฟล์ใน api/migrations/*.sql จะรันตามลำดับชื่อไฟล์ และบันทึกไว้ในตาราง schema_migrations
// placeholder ในไฟล์ SQL: {PK} = primary key อัตโนมัติ, {TBL} = ตัวเลือกตาราง (MySQL), DATETIME → TIMESTAMP บน PostgreSQL

function sql_for_driver(string $sql, string $driver): string
{
    $map = [
        'sqlite' => ['{PK}' => 'INTEGER PRIMARY KEY AUTOINCREMENT', '{TBL}' => ''],
        'mysql' => ['{PK}' => 'INT AUTO_INCREMENT PRIMARY KEY', '{TBL}' => ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'],
        'pgsql' => ['{PK}' => 'SERIAL PRIMARY KEY', '{TBL}' => ''],
    ][$driver] ?? throw new RuntimeException("ไม่รองรับฐานข้อมูล $driver");
    $sql = strtr($sql, $map);
    if ($driver === 'pgsql') $sql = preg_replace('/\bDATETIME\b/', 'TIMESTAMP(0)', $sql);
    return preg_replace('/^\s*--.*$/m', '', $sql);
}

function table_exists(PDO $pdo, string $table): bool
{
    try { $pdo->query("SELECT 1 FROM $table LIMIT 1"); return true; } catch (PDOException) { return false; }
}

/** @return string[] versions applied in this run */
function run_migrations(PDO $pdo): array
{
    $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    $root = dirname(__DIR__);
    if (!table_exists($pdo, 'schema_migrations')) {
        $pdo->exec('CREATE TABLE schema_migrations (version VARCHAR(100) NOT NULL PRIMARY KEY, applied_at VARCHAR(20))');
        // ฐานข้อมูลที่ติดตั้งก่อนมีระบบ migration: ถือว่า schema หลักรันแล้ว
        if (table_exists($pdo, 'settings')) {
            $pdo->prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')->execute(['001_schema', date('Y-m-d H:i:s')]);
        }
    }
    $done = $pdo->query('SELECT version FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN);
    $files = ['001_schema' => "$root/schema.sql"];
    foreach (glob("$root/migrations/*.sql") ?: [] as $f) $files[basename($f, '.sql')] = $f;
    ksort($files);

    $applied = [];
    foreach ($files as $ver => $file) {
        if (in_array($ver, $done, true)) continue;
        $sql = sql_for_driver(file_get_contents($file), $driver);
        $pdo->beginTransaction();
        try {
            foreach (array_filter(array_map('trim', explode(';', $sql))) as $stmt) $pdo->exec($stmt);
            $pdo->prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')->execute([$ver, date('Y-m-d H:i:s')]);
            if ($pdo->inTransaction()) $pdo->commit();   // MySQL commits DDL implicitly
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw new RuntimeException("migration $ver ล้มเหลว: " . $e->getMessage(), 0, $e);
        }
        $applied[] = $ver;
    }
    return $applied;
}

function create_owner(PDO $pdo, string $username, string $pin, string $name = 'เจ้าของร้าน'): void
{
    if (!preg_match('/^[a-z0-9_.]{2,30}$/', $username)) throw new RuntimeException('ชื่อผู้ใช้เจ้าของต้องเป็นภาษาอังกฤษ/ตัวเลข');
    if (!preg_match('/^\d{4,8}$/', $pin)) throw new RuntimeException('PIN ต้องเป็นตัวเลข 4-8 หลัก');
    $pdo->prepare('INSERT INTO users (name, username, pin_hash, role, active, created_at) VALUES (?,?,?,?,1,?)')
        ->execute([$name, $username, password_hash($pin, PASSWORD_DEFAULT), 'owner', date('Y-m-d H:i:s')]);
}

function save_initial_settings(PDO $pdo, string $shop, string $type): void
{
    $up = function (string $k, string $v) use ($pdo) {
        $pdo->prepare('DELETE FROM settings WHERE k = ?')->execute([$k]);
        $pdo->prepare('INSERT INTO settings (k, v) VALUES (?, ?)')->execute([$k, $v]);
    };
    $type = in_array($type, ['retail', 'restaurant', 'service'], true) ? $type : 'retail';
    $up('shop_name', $shop);
    $up('business_type', $type);
    $up('mod_tables', $type === 'restaurant' ? '1' : '0');
    $up('mod_appointments', $type === 'service' ? '1' : '0');
}

function seed_demo(PDO $pdo, string $now): void
{
    $cat = $pdo->prepare('INSERT INTO categories (name, sort) VALUES (?, ?)');
    foreach (['เครื่องดื่ม', 'อาหาร', 'ขนม', 'บริการ'] as $i => $c) $cat->execute([$c, $i]);
    $catIds = $pdo->query('SELECT id FROM categories ORDER BY id')->fetchAll(PDO::FETCH_COLUMN);
    $p = $pdo->prepare('INSERT INTO products (category_id, name, kind, price, cost, barcode, track_stock, stock, low_stock, duration_min, commission_type, commission_value, color, active, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)');
    $items = [
        [1, 'อเมริกาโน่เย็น', 'goods', 55, 18, null, 0, 0, 0, 0, 'none', 0, '#3b82f6'],
        [1, 'ลาเต้เย็น', 'goods', 65, 22, null, 0, 0, 0, 0, 'none', 0, '#3b82f6'],
        [1, 'ชาไทย', 'goods', 50, 15, null, 0, 0, 0, 0, 'none', 0, '#f59e0b'],
        [1, 'น้ำดื่ม', 'goods', 10, 4, '8851234567890', 1, 48, 12, 0, 'none', 0, '#22d3ee'],
        [2, 'ข้าวกะเพราหมู', 'goods', 60, 25, null, 0, 0, 0, 0, 'none', 0, '#f43f5e'],
        [2, 'ข้าวผัดกุ้ง', 'goods', 70, 30, null, 0, 0, 0, 0, 'none', 0, '#f43f5e'],
        [3, 'บราวนี่', 'goods', 45, 15, null, 1, 8, 5, 0, 'none', 0, '#a78bfa'],
        [3, 'ครัวซองต์', 'goods', 40, 14, null, 1, 12, 4, 0, 'none', 0, '#a78bfa'],
        [4, 'ตัดผมชาย', 'service', 150, 0, null, 0, 0, 0, 30, 'percent', 40, '#818cf8'],
        [4, 'นวดไทย 60 นาที', 'service', 300, 0, null, 0, 0, 0, 60, 'fixed', 100, '#818cf8'],
    ];
    foreach ($items as $it) { $it[0] = $catIds[$it[0] - 1]; $p->execute([...$it, $now]); }
    $u = $pdo->prepare('INSERT INTO users (name, username, pin_hash, role, active, created_at) VALUES (?,?,?,?,1,?)');
    $u->execute(['สมชาย (ผู้จัดการ)', 'manager', password_hash('2222', PASSWORD_DEFAULT), 'manager', $now]);
    $u->execute(['มาลี (แคชเชียร์)', 'cashier', password_hash('1111', PASSWORD_DEFAULT), 'cashier', $now]);
    $t = $pdo->prepare('INSERT INTO dining_tables (name, zone, token, sort, active) VALUES (?,?,?,?,1)');
    foreach (['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as $i => $n) $t->execute([$n, $i < 4 ? 'ในร้าน' : 'ระเบียง', bin2hex(random_bytes(12)), $i]);
}
