<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Bangkok');

const ROLE_LEVEL = ['cashier' => 1, 'manager' => 2, 'owner' => 3];
const ROLE_NAME = ['cashier' => 'แคชเชียร์', 'manager' => 'ผู้จัดการ', 'owner' => 'เจ้าของ'];

function app_config(): array
{
    static $cfg = null;
    if ($cfg === null) {
        // บน Render/คลาวด์: ใช้ PostgreSQL จาก DATABASE_URL เสมอ (ไม่ต้องมี config.php)
        $url = getenv('DATABASE_URL');
        if ($url) return $cfg = ['db' => 'pgsql', 'pgsql' => parse_database_url($url)];
        $file = dirname(__DIR__) . '/config.php';
        if (!is_file($file)) {
            return [];
        }
        $cfg = require $file;
    }
    return $cfg;
}

/** postgres://user:pass@host:5432/dbname?sslmode=require → array */
function parse_database_url(string $url): array
{
    $u = parse_url($url);
    if (!$u || !in_array($u['scheme'] ?? '', ['postgres', 'postgresql'], true)) {
        throw new RuntimeException('DATABASE_URL ต้องขึ้นต้นด้วย postgres:// หรือ postgresql://');
    }
    parse_str($u['query'] ?? '', $qs);
    return [
        'host' => $u['host'] ?? 'localhost',
        'port' => (int)($u['port'] ?? 5432),
        'name' => ltrim(rawurldecode($u['path'] ?? ''), '/'),
        'user' => rawurldecode($u['user'] ?? ''),
        'pass' => rawurldecode($u['pass'] ?? ''),
        'sslmode' => $qs['sslmode'] ?? getenv('PGSSLMODE') ?: 'prefer',
    ];
}

/** Open a PDO connection from a config array (shared by the API, install.php and bin/migrate.php). */
function db_connect(array $c): PDO
{
    $driver = $c['db'] ?? 'sqlite';
    if ($driver === 'pgsql') {
        $p = $c['pgsql'];
        $dsn = "pgsql:host={$p['host']};port=" . ($p['port'] ?? 5432) . ";dbname={$p['name']};sslmode=" . ($p['sslmode'] ?? 'prefer');
        $pdo = new PDO($dsn, $p['user'], $p['pass']);
        $pdo->exec("SET TIME ZONE 'Asia/Bangkok'");
        // DB_SCHEMA: แยกตารางไว้ใน schema ของตัวเอง เมื่อใช้ฐานข้อมูลร่วมกับโปรเจกต์อื่น
        $schema = $p['schema'] ?? (getenv('DB_SCHEMA') ?: '');
        if ($schema !== '' && $schema !== 'public') {
            if (!preg_match('/^[a-z_][a-z0-9_]{0,62}$/', $schema)) throw new RuntimeException('DB_SCHEMA ต้องเป็น a-z, 0-9, _');
            $pdo->exec("CREATE SCHEMA IF NOT EXISTS $schema");
            $pdo->exec("SET search_path TO $schema");
        }
    } elseif ($driver === 'mysql') {
        $dsn = "mysql:host={$c['mysql']['host']};port=" . ($c['mysql']['port'] ?? 3306) . ";dbname={$c['mysql']['name']};charset=utf8mb4";
        $pdo = new PDO($dsn, $c['mysql']['user'], $c['mysql']['pass']);
        $pdo->exec("SET time_zone = '+07:00'");
    } else {
        $pdo = new PDO('sqlite:' . $c['sqlite_path']);
        $pdo->exec('PRAGMA journal_mode = WAL');
        $pdo->exec('PRAGMA busy_timeout = 5000');
    }
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    return $pdo;
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = app_config();
    if (!$c) json_error('ระบบยังไม่ได้ติดตั้ง กรุณาเปิด install.php', 503, 'not_installed');
    return $pdo = db_connect($c);
}

function db_driver(): string { return db()->getAttribute(PDO::ATTR_DRIVER_NAME); }

function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}
function row(string $sql, array $p = []): ?array { $r = q($sql, $p)->fetch(); return $r ?: null; }
function rows(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
function val(string $sql, array $p = []) { $r = q($sql, $p)->fetchColumn(); return $r === false ? null : $r; }

const NO_ID_TABLES = ['settings', 'tokens', 'schema_migrations'];

function insert(string $table, array $data): int
{
    $cols = array_keys($data);
    $sql = "INSERT INTO $table (" . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')';
    // PostgreSQL: lastInsertId() ต้องรู้ชื่อ sequence จึงใช้ RETURNING id แทน (ตารางที่ไม่มีคอลัมน์ id ข้ามไป)
    if (db_driver() === 'pgsql') {
        if (in_array($table, NO_ID_TABLES, true)) { q($sql, array_values($data)); return 0; }
        return (int)q($sql . ' RETURNING id', array_values($data))->fetchColumn();
    }
    q($sql, array_values($data));
    return (int)db()->lastInsertId();
}
function update(string $table, array $data, string $where, array $wp = []): void
{
    $set = implode(',', array_map(fn($c) => "$c = ?", array_keys($data)));
    q("UPDATE $table SET $set WHERE $where", array_merge(array_values($data), $wp));
}

function now(): string { return date('Y-m-d H:i:s'); }
function money($n): float { return round((float)$n, 2); }

function json_out($data, int $code = 200): never
{
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    exit;
}
function json_error(string $msg, int $code = 400, string $err = 'error'): never
{
    json_out(['error' => $err, 'message' => $msg], $code);
}

function input(): array
{
    static $in = null;
    if ($in === null) {
        $raw = file_get_contents('php://input');
        $in = $raw ? (json_decode($raw, true) ?: []) : [];
        $in = array_merge($_POST, $in);
    }
    return $in;
}

function uuid4(): string
{
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

/* ---------- settings ---------- */

const SETTING_DEFAULTS = [
    'shop_name' => 'ร้านของฉัน',
    'shop_address' => '',
    'shop_phone' => '',
    'tax_id' => '',
    'branch' => 'สำนักงานใหญ่',
    'vat_registered' => '0',
    'vat_rate' => '7',
    'vat_mode' => 'include',      // include = ราคารวม VAT แล้ว, exclude = บวก VAT เพิ่ม
    'pos_reg_no' => '',           // เลขที่อนุญาตเครื่อง POS จากกรมสรรพากร
    'doc_prefix' => 'R',
    'inv_seq' => '0',
    'receipt_width' => '58',
    'receipt_footer' => 'ขอบคุณที่ใช้บริการ',
    'promptpay_id' => '',
    'promptpay_name' => '',
    'slip_provider' => 'none',    // none | easyslip
    'slip_api_key' => '',
    'slip_match_account' => '0',
    'line_token' => '',
    'line_to' => '',
    'line_notify_void' => '1',
    'line_notify_low_stock' => '1',
    'line_notify_shift' => '1',
    'mod_tables' => '0',
    'mod_appointments' => '0',
    'business_type' => 'retail',
    'void_needs_approval' => '1',
];
const SECRET_SETTINGS = ['slip_api_key', 'line_token'];
// ค่าลับอ่านจาก environment ได้ (เช่นบน Render) ถ้าในหน้าตั้งค่ายังว่างอยู่
const SETTING_ENV = ['slip_api_key' => 'EASYSLIP_API_KEY', 'line_token' => 'LINE_CHANNEL_ACCESS_TOKEN', 'line_to' => 'LINE_TO'];

function settings(): array
{
    static $s = null;
    if ($s === null) {
        $s = SETTING_DEFAULTS;
        foreach (rows('SELECT k, v FROM settings') as $r) $s[$r['k']] = $r['v'];
        foreach (SETTING_ENV as $k => $env) if (($s[$k] ?? '') === '' && getenv($env)) $s[$k] = getenv($env);
        if (getenv('EASYSLIP_API_KEY') && $s['slip_provider'] === 'none' && !rows("SELECT k FROM settings WHERE k = 'slip_provider'")) $s['slip_provider'] = 'easyslip';
    }
    return $s;
}
function setting(string $k): string { return (string)(settings()[$k] ?? ''); }
function set_setting(string $k, $v): void
{
    if (val('SELECT COUNT(*) FROM settings WHERE k = ?', [$k])) {
        q('UPDATE settings SET v = ? WHERE k = ?', [(string)$v, $k]);
    } else {
        q('INSERT INTO settings (k, v) VALUES (?, ?)', [$k, (string)$v]);
    }
}

/* ---------- auth ---------- */

function bearer_token(): ?string
{
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/Bearer\s+(\S+)/', $h, $m)) return $m[1];
    return $_GET['token'] ?? null;   // for download links (Excel)
}

function current_user(bool $required = true): ?array
{
    static $u = false;
    if ($u === false) {
        $u = null;
        $t = bearer_token();
        if ($t) {
            $u = row('SELECT u.id, u.name, u.username, u.role, t.device_id, t.token FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.token = ? AND u.active = 1', [hash('sha256', $t)]);
            if ($u) q('UPDATE tokens SET last_used = ? WHERE token = ?', [now(), $u['token']]);
        }
    }
    if (!$u && $required) json_error('กรุณาเข้าสู่ระบบใหม่', 401, 'unauthorized');
    return $u;
}

function require_role(string $min): array
{
    $u = current_user();
    if (ROLE_LEVEL[$u['role']] < ROLE_LEVEL[$min]) {
        json_error('สิทธิ์ไม่พอ ต้องเป็น' . ROLE_NAME[$min] . 'ขึ้นไป', 403, 'forbidden');
    }
    return $u;
}

/** Check a manager/owner PIN for approval (e.g. void by cashier). Returns approver user or null. */
function verify_approver(string $username, string $pin, string $min = 'manager'): ?array
{
    $a = row('SELECT * FROM users WHERE username = ? AND active = 1', [$username]);
    if (!$a || !password_verify($pin, $a['pin_hash'])) return null;
    if (ROLE_LEVEL[$a['role']] < ROLE_LEVEL[$min]) return null;
    return $a;
}

function audit(?int $userId, string $action, string $entity = '', $entityId = '', $detail = null): void
{
    insert('audit_log', [
        'user_id' => $userId,
        'action' => $action,
        'entity' => $entity,
        'entity_id' => (string)$entityId,
        'detail' => $detail === null ? null : json_encode($detail, JSON_UNESCAPED_UNICODE),
        'ip' => $_SERVER['REMOTE_ADDR'] ?? 'cli',
        'created_at' => now(),
    ]);
}

/* ---------- money / VAT ---------- */

/** Compute totals the same way as the client (assets/app.js calcTotals). */
function calc_totals(float $subtotal, float $discount, string $vatMode, float $rate): array
{
    $net = money(max(0, $subtotal - $discount));
    if ($vatMode === 'include') {
        $vat = money($net * $rate / (100 + $rate));
        return ['before_vat' => money($net - $vat), 'vat_amount' => $vat, 'total' => $net];
    }
    if ($vatMode === 'exclude') {
        $vat = money($net * $rate / 100);
        return ['before_vat' => $net, 'vat_amount' => $vat, 'total' => money($net + $vat)];
    }
    return ['before_vat' => $net, 'vat_amount' => 0.0, 'total' => $net];
}

function baht($n): string { return number_format((float)$n, 2); }
