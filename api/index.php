<?php
declare(strict_types=1);
require __DIR__ . '/bootstrap.php';
require __DIR__ . '/lib/line.php';
require __DIR__ . '/lib/slip.php';

set_exception_handler(function (Throwable $e) {
    error_log((string)$e);
    json_error('เกิดข้อผิดพลาดในระบบ: ' . $e->getMessage(), 500, 'server_error');
});

$route = trim($_GET['r'] ?? '', '/');
$method = $_SERVER['REQUEST_METHOD'];
$in = input();

/* =====================================================================
   PUBLIC (no login) — customer self-ordering by table QR
   ===================================================================== */

if ($route === 'public/menu') {
    $t = row('SELECT * FROM dining_tables WHERE token = ? AND active = 1', [$_GET['t'] ?? '']);
    if (!$t || setting('mod_tables') !== '1') json_error('ไม่พบโต๊ะนี้ หรือร้านปิดระบบสั่งอาหาร', 404);
    $order = row("SELECT id FROM table_orders WHERE table_id = ? AND status = 'open'", [$t['id']]);
    json_out([
        'shop' => setting('shop_name'),
        'table' => ['name' => $t['name'], 'zone' => $t['zone']],
        'categories' => rows('SELECT id, name FROM categories ORDER BY sort, name'),
        'products' => rows("SELECT id, category_id, name, price, color, track_stock, stock FROM products WHERE active = 1 AND kind = 'goods' ORDER BY name"),
        'ordered' => $order ? rows('SELECT name, qty, price, status, note FROM table_order_items WHERE order_id = ? ORDER BY id', [$order['id']]) : [],
    ]);
}

if ($route === 'public/order' && $method === 'POST') {
    $t = row('SELECT * FROM dining_tables WHERE token = ? AND active = 1', [$in['t'] ?? '']);
    if (!$t || setting('mod_tables') !== '1') json_error('ไม่พบโต๊ะนี้', 404);
    $items = array_slice((array)($in['items'] ?? []), 0, 30);
    if (!$items) json_error('ยังไม่ได้เลือกรายการ');
    db()->beginTransaction();
    $orderId = open_table_order((int)$t['id']);
    foreach ($items as $it) {
        $p = row("SELECT * FROM products WHERE id = ? AND active = 1 AND kind = 'goods'", [(int)($it['product_id'] ?? 0)]);
        $qty = max(1, min(50, (int)($it['qty'] ?? 1)));
        if (!$p) continue;
        insert('table_order_items', [
            'order_id' => $orderId, 'product_id' => $p['id'], 'name' => $p['name'], 'price' => $p['price'],
            'qty' => $qty, 'note' => mb_substr((string)($it['note'] ?? ''), 0, 200), 'source' => 'customer',
            'status' => 'new', 'created_at' => now(),
        ]);
    }
    db()->commit();
    json_out(['ok' => true]);
}

/* =====================================================================
   AUTH
   ===================================================================== */

if ($route === 'auth/login' && $method === 'POST') {
    $u = row('SELECT * FROM users WHERE username = ? AND active = 1', [trim((string)($in['username'] ?? ''))]);
    if (!$u || !password_verify((string)($in['pin'] ?? ''), $u['pin_hash'])) {
        usleep(800000);
        audit($u['id'] ?? null, 'login_failed', 'user', $in['username'] ?? '');
        json_error('ชื่อผู้ใช้หรือ PIN ไม่ถูกต้อง', 401, 'bad_login');
    }
    $devUuid = substr(preg_replace('/[^a-zA-Z0-9-]/', '', (string)($in['device_uuid'] ?? '')), 0, 64) ?: uuid4();
    $dev = row('SELECT * FROM devices WHERE device_uuid = ?', [$devUuid]);
    if (!$dev) {
        $n = (int)val('SELECT COUNT(*) FROM devices') + 1;
        $id = insert('devices', ['device_uuid' => $devUuid, 'code' => sprintf('%02d', $n), 'name' => mb_substr((string)($in['device_name'] ?? 'เครื่อง ' . $n), 0, 100), 'created_at' => now(), 'last_seen' => now()]);
        $dev = row('SELECT * FROM devices WHERE id = ?', [$id]);
    }
    $token = bin2hex(random_bytes(32));
    insert('tokens', ['token' => hash('sha256', $token), 'user_id' => $u['id'], 'device_id' => $dev['id'], 'created_at' => now(), 'last_used' => now()]);
    audit((int)$u['id'], 'login', 'device', $dev['code']);
    json_out([
        'token' => $token,
        'user' => ['id' => (int)$u['id'], 'name' => $u['name'], 'username' => $u['username'], 'role' => $u['role']],
        'device' => ['id' => (int)$dev['id'], 'uuid' => $dev['device_uuid'], 'code' => $dev['code'], 'last_seq' => (int)$dev['last_seq']],
    ]);
}

if ($route === 'auth/logout') {
    $u = current_user();
    q('DELETE FROM tokens WHERE token = ?', [$u['token']]);
    json_out(['ok' => true]);
}

/* ---------- everything below requires login ---------- */
$user = current_user();
$uid = (int)$user['id'];

switch ($route) {

/* =====================================================================
   BOOTSTRAP — data the PWA caches for offline use
   ===================================================================== */
case 'bootstrap':
    $s = settings();
    foreach (SECRET_SETTINGS as $k) unset($s[$k]);
    $s['slip_enabled'] = setting('slip_provider') !== 'none' && setting('slip_api_key') !== '' ? '1' : '0';
    $dev = row('SELECT id, code, last_seq FROM devices WHERE id = ?', [$user['device_id']]);
    json_out([
        'user' => ['id' => $uid, 'name' => $user['name'], 'username' => $user['username'], 'role' => $user['role']],
        'device' => $dev,
        'settings' => $s,
        'categories' => rows('SELECT * FROM categories ORDER BY sort, name'),
        'products' => rows('SELECT * FROM products WHERE active = 1 ORDER BY name'),
        'staff' => rows('SELECT id, name, role FROM users WHERE active = 1 ORDER BY name'),
        'shift' => current_shift($uid),
        'server_time' => now(),
    ]);

/* =====================================================================
   SALES — offline-first sync (idempotent by uuid)
   ===================================================================== */
case 'sync':
    $results = [];
    foreach ((array)($in['sales'] ?? []) as $s) {
        try {
            $results[] = ['uuid' => $s['uuid'] ?? null] + save_sale($s, $user);
        } catch (Throwable $e) {
            if (db()->inTransaction()) db()->rollBack();
            $results[] = ['uuid' => $s['uuid'] ?? null, 'ok' => false, 'message' => $e->getMessage()];
        }
    }
    json_out(['results' => $results, 'products' => rows('SELECT id, stock FROM products WHERE track_stock = 1')]);

case 'sales':
    $from = ($_GET['from'] ?? date('Y-m-d')) . ' 00:00:00';
    $to = date('Y-m-d', strtotime(($_GET['to'] ?? date('Y-m-d')) . ' +1 day')) . ' 00:00:00';
    $where = 's.created_at >= ? AND s.created_at < ?';
    $p = [$from, $to];
    if (ROLE_LEVEL[$user['role']] < 2) { $where .= ' AND s.user_id = ?'; $p[] = $uid; }
    if (!empty($_GET['q'])) { $where .= ' AND s.doc_no LIKE ?'; $p[] = '%' . $_GET['q'] . '%'; }
    json_out(rows("SELECT s.id, s.uuid, s.doc_no, s.total, s.pay_method, s.status, s.created_at, s.slip_verified, u.name AS cashier
        FROM sales s LEFT JOIN users u ON u.id = s.user_id WHERE $where ORDER BY s.created_at DESC LIMIT 300", $p));

case 'sales/get':
    $s = isset($_GET['uuid'])
        ? row('SELECT * FROM sales WHERE uuid = ?', [$_GET['uuid']])
        : row('SELECT * FROM sales WHERE id = ?', [(int)($_GET['id'] ?? 0)]);
    if (!$s) json_error('ไม่พบบิล', 404);
    json_out(sale_full($s));

case 'sales/void':
    $s = row('SELECT * FROM sales WHERE id = ?', [(int)($in['id'] ?? 0)]);
    if (!$s) json_error('ไม่พบบิล', 404);
    if ($s['status'] === 'void') json_error('บิลนี้ถูกยกเลิกไปแล้ว');
    $reason = trim((string)($in['reason'] ?? ''));
    if (mb_strlen($reason) < 3) json_error('ต้องระบุเหตุผลการยกเลิกบิล');
    $approver = null;
    if (ROLE_LEVEL[$user['role']] < 2 && setting('void_needs_approval') === '1') {
        $approver = verify_approver((string)($in['approver_username'] ?? ''), (string)($in['approver_pin'] ?? ''));
        if (!$approver) {
            audit($uid, 'void_denied', 'sale', $s['doc_no'], ['reason' => $reason]);
            json_error('ต้องให้ผู้จัดการหรือเจ้าของใส่ PIN อนุมัติ', 403, 'need_approval');
        }
    }
    db()->beginTransaction();
    update('sales', ['status' => 'void', 'void_reason' => $reason, 'void_by' => $uid, 'void_approved_by' => $approver['id'] ?? $uid, 'voided_at' => now()], 'id = ?', [$s['id']]);
    foreach (rows('SELECT i.*, p.track_stock FROM sale_items i JOIN products p ON p.id = i.product_id WHERE i.sale_id = ?', [$s['id']]) as $it) {
        if ($it['track_stock']) {
            q('UPDATE products SET stock = stock + ? WHERE id = ?', [$it['qty'], $it['product_id']]);
            insert('stock_moves', ['product_id' => $it['product_id'], 'qty' => $it['qty'], 'type' => 'void', 'ref' => $s['doc_no'], 'user_id' => $uid, 'created_at' => now()]);
        }
    }
    audit($uid, 'void', 'sale', $s['doc_no'], ['total' => (float)$s['total'], 'reason' => $reason, 'approved_by' => $approver['name'] ?? $user['name']]);
    db()->commit();
    if (setting('line_notify_void') === '1') {
        line_notify_safe("⚠️ ยกเลิกบิล {$s['doc_no']}\nยอด " . baht($s['total']) . " บาท\nโดย {$user['name']}" . ($approver ? " (อนุมัติโดย {$approver['name']})" : '') . "\nเหตุผล: $reason");
    }
    json_out(['ok' => true]);

case 'sales/tax_invoice':
    $s = row('SELECT * FROM sales WHERE id = ?', [(int)($in['id'] ?? 0)]);
    if (!$s || $s['status'] !== 'paid') json_error('ไม่พบบิล');
    if (setting('vat_registered') !== '1') json_error('ร้านยังไม่ได้ตั้งค่าเป็นผู้จดทะเบียน VAT');
    $b = (array)($in['buyer'] ?? []);
    $buyer = ['name' => trim((string)($b['name'] ?? '')), 'tax_id' => preg_replace('/\D/', '', (string)($b['tax_id'] ?? '')), 'branch' => trim((string)($b['branch'] ?? 'สำนักงานใหญ่')), 'address' => trim((string)($b['address'] ?? ''))];
    if ($buyer['name'] === '' || $buyer['address'] === '') json_error('ต้องกรอกชื่อและที่อยู่ผู้ซื้อ');
    if ($buyer['tax_id'] !== '' && strlen($buyer['tax_id']) !== 13) json_error('เลขประจำตัวผู้เสียภาษีต้องมี 13 หลัก');
    db()->beginTransaction();
    $no = $s['tax_invoice_no'];
    if (!$no) {
        $seq = (int)setting('inv_seq') + 1;
        set_setting('inv_seq', $seq);
        $no = 'INV' . date('ym') . '-' . sprintf('%05d', $seq);
    }
    update('sales', ['tax_invoice_no' => $no, 'buyer' => json_encode($buyer, JSON_UNESCAPED_UNICODE)], 'id = ?', [$s['id']]);
    audit($uid, 'tax_invoice', 'sale', $s['doc_no'], ['invoice' => $no, 'buyer' => $buyer['name']]);
    db()->commit();
    json_out(sale_full(row('SELECT * FROM sales WHERE id = ?', [$s['id']])));

/* =====================================================================
   SLIP VERIFY
   ===================================================================== */
case 'slip/verify':
    $r = slip_verify($in);
    audit($uid, $r['ok'] ? 'slip_ok' : 'slip_fail', 'sale', $in['sale_uuid'] ?? '', ['amount' => $in['amount'] ?? null, 'code' => $r['code'] ?? 'ok', 'ref' => $r['slip']['trans_ref'] ?? null]);
    json_out($r);

/* =====================================================================
   SHIFTS — open / cash in-out / close with counted cash
   ===================================================================== */
case 'shift/current':
    json_out(['shift' => current_shift($uid)]);

case 'shift/open':
    if (current_shift($uid)) json_error('คุณมีกะที่เปิดอยู่แล้ว');
    $id = insert('shifts', ['user_id' => $uid, 'device_id' => $user['device_id'], 'status' => 'open', 'opened_at' => now(), 'opening_cash' => money($in['opening_cash'] ?? 0)]);
    audit($uid, 'shift_open', 'shift', $id, ['opening_cash' => money($in['opening_cash'] ?? 0)]);
    json_out(['shift' => current_shift($uid)]);

case 'shift/cash':
    $sh = current_shift($uid) ?: json_error('ยังไม่ได้เปิดกะ');
    $type = ($in['type'] ?? '') === 'out' ? 'out' : 'in';
    $amt = money($in['amount'] ?? 0);
    $reason = trim((string)($in['reason'] ?? ''));
    if ($amt <= 0 || $reason === '') json_error('กรอกจำนวนเงินและเหตุผล');
    insert('cash_moves', ['shift_id' => $sh['id'], 'type' => $type, 'amount' => $amt, 'reason' => $reason, 'user_id' => $uid, 'created_at' => now()]);
    audit($uid, 'cash_' . $type, 'shift', $sh['id'], ['amount' => $amt, 'reason' => $reason]);
    json_out(['shift' => current_shift($uid)]);

case 'shift/close':
    $sh = current_shift($uid) ?: json_error('ยังไม่ได้เปิดกะ');
    $breakdown = (array)($in['breakdown'] ?? []);
    $counted = 0.0;
    foreach ($breakdown as $den => $n) $counted += (float)$den * (int)$n;
    if (isset($in['counted_cash']) && !$breakdown) $counted = (float)$in['counted_cash'];
    $counted = money($counted);
    $diff = money($counted - $sh['expected_cash']);
    update('shifts', ['status' => 'closed', 'closed_at' => now(), 'expected_cash' => $sh['expected_cash'], 'counted_cash' => $counted, 'diff' => $diff, 'breakdown' => json_encode($breakdown), 'note' => mb_substr((string)($in['note'] ?? ''), 0, 255)], 'id = ?', [$sh['id']]);
    audit($uid, 'shift_close', 'shift', $sh['id'], ['expected' => $sh['expected_cash'], 'counted' => $counted, 'diff' => $diff]);
    if (setting('line_notify_shift') === '1') {
        $flag = $diff == 0 ? '✅ ตรง' : ($diff > 0 ? '🔼 เงินเกิน ' . baht($diff) : '🔻 เงินขาด ' . baht(-$diff));
        line_notify_safe("🧾 ปิดกะ: {$user['name']}\nยอดขาย " . baht($sh['sales_total']) . " ({$sh['bills']} บิล)\nเงินสดที่ควรมี " . baht($sh['expected_cash']) . "\nนับได้ " . baht($counted) . "\n$flag");
    }
    json_out(['shift' => shift_summary((int)$sh['id'])]);

case 'shifts':
    $from = ($_GET['from'] ?? date('Y-m-d', strtotime('-7 days'))) . ' 00:00:00';
    $to = date('Y-m-d', strtotime(($_GET['to'] ?? date('Y-m-d')) . ' +1 day')) . ' 00:00:00';
    $p = [$from, $to];
    $w = '';
    if (ROLE_LEVEL[$user['role']] < 2) { $w = ' AND s.user_id = ?'; $p[] = $uid; }
    $list = rows("SELECT s.id FROM shifts s WHERE s.opened_at >= ? AND s.opened_at < ? $w ORDER BY s.opened_at DESC LIMIT 200", $p);
    json_out(array_map(fn($r) => shift_summary((int)$r['id']), $list));

/* =====================================================================
   PRODUCTS & STOCK
   ===================================================================== */
case 'products':
    require_role('manager');
    json_out(['products' => rows('SELECT * FROM products ORDER BY active DESC, name'), 'categories' => rows('SELECT * FROM categories ORDER BY sort, name')]);

case 'products/save':
    require_role('manager');
    $d = [
        'category_id' => ($in['category_id'] ?? '') === '' ? null : (int)$in['category_id'],
        'name' => trim((string)($in['name'] ?? '')),
        'kind' => ($in['kind'] ?? 'goods') === 'service' ? 'service' : 'goods',
        'price' => money($in['price'] ?? 0), 'cost' => money($in['cost'] ?? 0),
        'barcode' => trim((string)($in['barcode'] ?? '')) ?: null,
        'track_stock' => !empty($in['track_stock']) ? 1 : 0,
        'low_stock' => money($in['low_stock'] ?? 0),
        'duration_min' => (int)($in['duration_min'] ?? 0),
        'commission_type' => in_array($in['commission_type'] ?? '', ['percent', 'fixed'], true) ? $in['commission_type'] : 'none',
        'commission_value' => money($in['commission_value'] ?? 0),
        'color' => preg_match('/^#[0-9a-f]{6}$/i', (string)($in['color'] ?? '')) ? $in['color'] : null,
        'active' => isset($in['active']) ? (int)!!$in['active'] : 1,
        'updated_at' => now(),
    ];
    if ($d['name'] === '') json_error('กรอกชื่อสินค้า');
    if (!empty($in['id'])) {
        $old = row('SELECT price FROM products WHERE id = ?', [(int)$in['id']]);
        update('products', $d, 'id = ?', [(int)$in['id']]);
        if ($old && (float)$old['price'] !== $d['price']) audit($uid, 'price_change', 'product', $in['id'], ['from' => (float)$old['price'], 'to' => $d['price'], 'name' => $d['name']]);
        $id = (int)$in['id'];
    } else {
        $d['stock'] = money($in['stock'] ?? 0);
        $id = insert('products', $d);
        if ($d['stock'] != 0) insert('stock_moves', ['product_id' => $id, 'qty' => $d['stock'], 'type' => 'in', 'note' => 'ยอดยกมา', 'user_id' => $uid, 'created_at' => now()]);
    }
    json_out(row('SELECT * FROM products WHERE id = ?', [$id]));

case 'products/stock':
    require_role('manager');
    $p = row('SELECT * FROM products WHERE id = ?', [(int)($in['product_id'] ?? 0)]) ?: json_error('ไม่พบสินค้า');
    $type = $in['type'] ?? 'in';
    $qty = money($in['qty'] ?? 0);
    $delta = match ($type) { 'in' => $qty, 'out' => -$qty, 'adjust' => money($qty - $p['stock']), default => json_error('ประเภทไม่ถูกต้อง') };
    q('UPDATE products SET stock = stock + ?, track_stock = 1, updated_at = ? WHERE id = ?', [$delta, now(), $p['id']]);
    insert('stock_moves', ['product_id' => $p['id'], 'qty' => $delta, 'type' => $type, 'note' => mb_substr((string)($in['note'] ?? ''), 0, 255), 'user_id' => $uid, 'created_at' => now()]);
    audit($uid, 'stock_' . $type, 'product', $p['id'], ['name' => $p['name'], 'delta' => $delta, 'note' => $in['note'] ?? '']);
    json_out(row('SELECT * FROM products WHERE id = ?', [$p['id']]));

case 'products/moves':
    require_role('manager');
    json_out(rows('SELECT m.*, u.name AS user_name FROM stock_moves m LEFT JOIN users u ON u.id = m.user_id WHERE m.product_id = ? ORDER BY m.id DESC LIMIT 100', [(int)($_GET['id'] ?? 0)]));

case 'categories/save':
    require_role('manager');
    $name = mb_substr(trim((string)($in['name'] ?? '')), 0, 100) ?: json_error('กรอกชื่อหมวด');
    $id = (int)($in['id'] ?? 0);
    if (val('SELECT id FROM categories WHERE LOWER(name) = LOWER(?) AND id <> ?', [$name, $id])) json_error('มีหมวด "' . $name . '" อยู่แล้ว');
    if ($id) {
        update('categories', ['name' => $name, 'sort' => (int)($in['sort'] ?? 0)], 'id = ?', [$id]);
    } else {
        // หมวดใหม่ต่อท้ายรายการเสมอ
        $sort = ($in['sort'] ?? '') === '' ? (int)val('SELECT COALESCE(MAX(sort), -1) FROM categories') + 1 : (int)$in['sort'];
        $id = insert('categories', ['name' => $name, 'sort' => $sort]);
    }
    json_out(['id' => $id, 'categories' => rows('SELECT * FROM categories ORDER BY sort, name')]);

case 'categories/delete':
    require_role('manager');
    q('UPDATE products SET category_id = NULL WHERE category_id = ?', [(int)($in['id'] ?? 0)]);
    q('DELETE FROM categories WHERE id = ?', [(int)($in['id'] ?? 0)]);
    json_out(['categories' => rows('SELECT * FROM categories ORDER BY sort, name')]);

/* =====================================================================
   USERS & ROLES
   ===================================================================== */
case 'users':
    require_role('manager');
    json_out(rows('SELECT id, name, username, role, active, created_at FROM users ORDER BY active DESC, role DESC, name'));

case 'users/save':
    require_role('owner');
    $role = array_key_exists($in['role'] ?? '', ROLE_LEVEL) ? $in['role'] : 'cashier';
    $d = ['name' => trim((string)($in['name'] ?? '')), 'username' => strtolower(trim((string)($in['username'] ?? ''))), 'role' => $role, 'active' => isset($in['active']) ? (int)!!$in['active'] : 1];
    if ($d['name'] === '' || !preg_match('/^[a-z0-9_.]{2,30}$/', $d['username'])) json_error('กรอกชื่อ และชื่อผู้ใช้เป็นภาษาอังกฤษ/ตัวเลข 2-30 ตัว');
    $pin = (string)($in['pin'] ?? '');
    if ($pin !== '' && !preg_match('/^\d{4,8}$/', $pin)) json_error('PIN ต้องเป็นตัวเลข 4-8 หลัก');
    $dup = val('SELECT id FROM users WHERE username = ? AND id <> ?', [$d['username'], (int)($in['id'] ?? 0)]);
    if ($dup) json_error('ชื่อผู้ใช้นี้มีแล้ว');
    if (!empty($in['id'])) {
        $id = (int)$in['id'];
        $old = row('SELECT * FROM users WHERE id = ?', [$id]);
        if ($old['role'] === 'owner' && ($role !== 'owner' || !$d['active']) && (int)val("SELECT COUNT(*) FROM users WHERE role = 'owner' AND active = 1") <= 1) {
            json_error('ต้องมีเจ้าของอย่างน้อย 1 คน');
        }
        if ($pin !== '') $d['pin_hash'] = password_hash($pin, PASSWORD_DEFAULT);
        update('users', $d, 'id = ?', [$id]);
        if ($pin !== '' || !$d['active']) q('DELETE FROM tokens WHERE user_id = ? AND token <> ?', [$id, $user['token']]);
        audit($uid, 'user_update', 'user', $id, ['username' => $d['username'], 'role' => ['from' => $old['role'], 'to' => $role], 'active' => $d['active'], 'pin_changed' => $pin !== '']);
    } else {
        if ($pin === '') json_error('กรอก PIN');
        $d['pin_hash'] = password_hash($pin, PASSWORD_DEFAULT);
        $d['created_at'] = now();
        $id = insert('users', $d);
        audit($uid, 'user_create', 'user', $id, ['username' => $d['username'], 'role' => $role]);
    }
    json_out(['ok' => true, 'id' => $id]);

/* =====================================================================
   SETTINGS
   ===================================================================== */
case 'settings':
    require_role('manager');
    $s = settings();
    foreach (SECRET_SETTINGS as $k) $s[$k] = $s[$k] !== '' ? '********' : '';
    json_out($s);

case 'settings/save':
    require_role('owner');
    $changed = [];
    foreach ($in as $k => $v) {
        if (!array_key_exists($k, SETTING_DEFAULTS) || $k === 'inv_seq') continue;
        if (in_array($k, SECRET_SETTINGS, true) && $v === '********') continue;
        if ((string)$v !== setting($k)) { set_setting($k, is_bool($v) ? (int)$v : $v); $changed[] = $k; }
    }
    if ($changed) audit($uid, 'settings', 'settings', '', ['changed' => $changed]);
    json_out(['ok' => true, 'changed' => $changed]);

case 'line/test':
    require_role('owner');
    json_out(line_push('✅ ทดสอบการแจ้งเตือนจาก ขายคล่อง POS (' . setting('shop_name') . ')'));

case 'line/summary':
    require_role('manager');
    json_out(line_push(daily_summary_text($in['date'] ?? date('Y-m-d'))));

/* =====================================================================
   TABLES (restaurant module)
   ===================================================================== */
case 'tables':
    json_out(rows("SELECT t.id, t.name, t.zone, t.token, t.sort, o.id AS order_id, o.guests, o.opened_at,
        (SELECT COALESCE(SUM(i.price*i.qty),0) FROM table_order_items i WHERE i.order_id = o.id AND i.sale_id IS NULL) AS unpaid,
        (SELECT COUNT(*) FROM table_order_items i WHERE i.order_id = o.id AND i.status = 'new') AS new_items
        FROM dining_tables t LEFT JOIN table_orders o ON o.table_id = t.id AND o.status = 'open'
        WHERE t.active = 1 ORDER BY t.zone, t.sort, t.name"));

case 'tables/save':
    require_role('manager');
    $name = trim((string)($in['name'] ?? '')) ?: json_error('กรอกชื่อโต๊ะ');
    if (!empty($in['id'])) update('dining_tables', ['name' => $name, 'zone' => $in['zone'] ?? '', 'sort' => (int)($in['sort'] ?? 0)], 'id = ?', [(int)$in['id']]);
    else insert('dining_tables', ['name' => $name, 'zone' => $in['zone'] ?? '', 'sort' => (int)($in['sort'] ?? 0), 'token' => bin2hex(random_bytes(12))]);
    json_out(['ok' => true]);

case 'tables/delete':
    require_role('manager');
    if (val("SELECT id FROM table_orders WHERE table_id = ? AND status = 'open'", [(int)$in['id']])) json_error('โต๊ะนี้ยังมีออเดอร์ค้างอยู่');
    update('dining_tables', ['active' => 0], 'id = ?', [(int)$in['id']]);
    json_out(['ok' => true]);

case 'tables/regen':
    require_role('manager');
    update('dining_tables', ['token' => bin2hex(random_bytes(12))], 'id = ?', [(int)$in['id']]);
    json_out(['ok' => true]);

case 'tables/order':
    $t = row('SELECT * FROM dining_tables WHERE id = ?', [(int)($_GET['table_id'] ?? 0)]) ?: json_error('ไม่พบโต๊ะ', 404);
    $o = row("SELECT * FROM table_orders WHERE table_id = ? AND status = 'open'", [$t['id']]);
    json_out(['table' => $t, 'order' => $o, 'items' => $o ? rows('SELECT * FROM table_order_items WHERE order_id = ? ORDER BY id', [$o['id']]) : []]);

case 'tables/add':
    $t = row('SELECT * FROM dining_tables WHERE id = ?', [(int)($in['table_id'] ?? 0)]) ?: json_error('ไม่พบโต๊ะ');
    db()->beginTransaction();
    $oid = open_table_order((int)$t['id'], (int)($in['guests'] ?? 0));
    foreach ((array)($in['items'] ?? []) as $it) {
        $p = row('SELECT * FROM products WHERE id = ?', [(int)($it['product_id'] ?? 0)]);
        if (!$p) continue;
        insert('table_order_items', ['order_id' => $oid, 'product_id' => $p['id'], 'name' => $p['name'], 'price' => $p['price'], 'qty' => max(0.01, (float)($it['qty'] ?? 1)), 'note' => mb_substr((string)($it['note'] ?? ''), 0, 200), 'source' => 'staff', 'status' => 'sent', 'created_at' => now()]);
    }
    db()->commit();
    json_out(['ok' => true, 'order_id' => $oid]);

case 'tables/item':
    $it = row('SELECT * FROM table_order_items WHERE id = ?', [(int)($in['id'] ?? 0)]) ?: json_error('ไม่พบรายการ');
    if ($it['sale_id']) json_error('รายการนี้ชำระเงินแล้ว');
    $action = $in['action'] ?? '';
    if ($action === 'remove') {
        $reason = trim((string)($in['reason'] ?? ''));
        if ($it['status'] !== 'new' && $reason === '') json_error('ต้องระบุเหตุผลการลบรายการที่ส่งครัวแล้ว');
        q('DELETE FROM table_order_items WHERE id = ?', [$it['id']]);
        audit($uid, 'table_item_remove', 'table_order', $it['order_id'], ['name' => $it['name'], 'qty' => (float)$it['qty'], 'reason' => $reason]);
    } elseif (in_array($action, ['sent', 'served'], true)) {
        update('table_order_items', ['status' => $action], 'id = ?', [$it['id']]);
    }
    json_out(['ok' => true]);

case 'tables/accept_all':
    q("UPDATE table_order_items SET status = 'sent' WHERE status = 'new' AND order_id = ?", [(int)($in['order_id'] ?? 0)]);
    json_out(['ok' => true]);

case 'tables/move':
    $from = (int)($in['from'] ?? 0); $to = (int)($in['to'] ?? 0);
    if (val("SELECT id FROM table_orders WHERE table_id = ? AND status = 'open'", [$to])) json_error('โต๊ะปลายทางมีลูกค้าอยู่แล้ว');
    q("UPDATE table_orders SET table_id = ? WHERE table_id = ? AND status = 'open'", [$to, $from]);
    audit($uid, 'table_move', 'table', $from, ['to' => $to]);
    json_out(['ok' => true]);

case 'tables/close':
    $o = row("SELECT * FROM table_orders WHERE table_id = ? AND status = 'open'", [(int)($in['table_id'] ?? 0)]) ?: json_error('ไม่มีออเดอร์');
    $unpaid = (int)val('SELECT COUNT(*) FROM table_order_items WHERE order_id = ? AND sale_id IS NULL', [$o['id']]);
    if ($unpaid) {
        require_role('manager');
        audit($uid, 'table_cancel', 'table_order', $o['id'], ['unpaid_items' => $unpaid, 'reason' => $in['reason'] ?? '']);
    }
    update('table_orders', ['status' => 'closed', 'closed_at' => now()], 'id = ?', [$o['id']]);
    json_out(['ok' => true]);

/* =====================================================================
   APPOINTMENTS (spa / clinic / barber module)
   ===================================================================== */
case 'appointments':
    $d = $_GET['date'] ?? date('Y-m-d');
    json_out(rows("SELECT a.*, p.name AS service_name, p.price AS service_price, u.name AS staff_name
        FROM appointments a LEFT JOIN products p ON p.id = a.product_id LEFT JOIN users u ON u.id = a.staff_id
        WHERE a.start_at >= ? AND a.start_at < ? ORDER BY a.start_at",
        [$d . ' 00:00:00', date('Y-m-d', strtotime($d . ' +1 day')) . ' 00:00:00']));

case 'appointments/save':
    $d = [
        'customer_name' => trim((string)($in['customer_name'] ?? '')),
        'phone' => trim((string)($in['phone'] ?? '')),
        'product_id' => ($in['product_id'] ?? '') === '' ? null : (int)$in['product_id'],
        'staff_id' => ($in['staff_id'] ?? '') === '' ? null : (int)$in['staff_id'],
        'start_at' => date('Y-m-d H:i:s', strtotime((string)($in['start_at'] ?? ''))),
        'duration_min' => max(5, (int)($in['duration_min'] ?? 60)),
        'note' => mb_substr((string)($in['note'] ?? ''), 0, 255),
    ];
    if ($d['customer_name'] === '' || empty($in['start_at'])) json_error('กรอกชื่อลูกค้าและเวลา');
    if ($d['staff_id'] && empty($in['force'])) {
        $end = date('Y-m-d H:i:s', strtotime($d['start_at']) + $d['duration_min'] * 60);
        foreach (rows("SELECT id, customer_name, start_at, duration_min FROM appointments WHERE staff_id = ? AND status IN ('booked','arrived') AND id <> ? AND start_at < ? AND start_at >= ?",
            [$d['staff_id'], (int)($in['id'] ?? 0), $end, date('Y-m-d H:i:s', strtotime($d['start_at']) - 12 * 3600)]) as $o) {
            if (strtotime($o['start_at']) + $o['duration_min'] * 60 > strtotime($d['start_at'])) {
                json_error('พนักงานคนนี้มีคิวชนกับ ' . $o['customer_name'] . ' เวลา ' . substr($o['start_at'], 11, 5), 409, 'overlap');
            }
        }
    }
    if (!empty($in['id'])) update('appointments', $d, 'id = ?', [(int)$in['id']]);
    else { $d += ['status' => 'booked', 'created_by' => $uid, 'created_at' => now()]; insert('appointments', $d); }
    json_out(['ok' => true]);

case 'appointments/status':
    $st = $in['status'] ?? '';
    if (!in_array($st, ['booked', 'arrived', 'done', 'cancelled', 'noshow'], true)) json_error('สถานะไม่ถูกต้อง');
    update('appointments', ['status' => $st], 'id = ?', [(int)($in['id'] ?? 0)]);
    if ($st === 'cancelled') audit($uid, 'appointment_cancel', 'appointment', $in['id']);
    json_out(['ok' => true]);

/* =====================================================================
   REPORTS
   ===================================================================== */
case 'reports/summary':
    require_role('manager');
    [$from, $to] = date_range();
    $p = [$from, $to];
    $paid = "s.status = 'paid' AND s.created_at >= ? AND s.created_at < ?";
    json_out([
        'totals' => row("SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total, COALESCE(SUM(vat_amount),0) AS vat, COALESCE(SUM(before_vat),0) AS before_vat,
            COALESCE(SUM(discount),0) AS discount, COALESCE(SUM(cash_amount),0) AS cash, COALESCE(SUM(transfer_amount),0) AS transfer FROM sales s WHERE $paid", $p),
        'cost' => (float)val("SELECT COALESCE(SUM(i.qty * COALESCE(pr.cost,0)),0) FROM sale_items i JOIN sales s ON s.id = i.sale_id LEFT JOIN products pr ON pr.id = i.product_id WHERE $paid", $p),
        'voided' => rows("SELECT s.id, s.uuid, s.doc_no, s.total, s.void_reason, s.voided_at, u.name AS void_by FROM sales s LEFT JOIN users u ON u.id = s.void_by WHERE s.status = 'void' AND s.created_at >= ? AND s.created_at < ? ORDER BY s.voided_at DESC LIMIT 50", $p),
        'voids' => row("SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total FROM sales s WHERE s.status = 'void' AND s.created_at >= ? AND s.created_at < ?", $p),
        'by_method' => rows("SELECT pay_method, COUNT(*) AS bills, SUM(total) AS total FROM sales s WHERE $paid GROUP BY pay_method", $p),
        'by_day' => rows("SELECT DATE(s.created_at) AS d, COUNT(*) AS bills, SUM(total) AS total FROM sales s WHERE $paid GROUP BY DATE(s.created_at) ORDER BY d", $p),
        'top' => rows("SELECT i.name, SUM(i.qty) AS qty, SUM(i.total) AS total, SUM(i.qty * COALESCE(pr.cost,0)) AS cost
            FROM sale_items i JOIN sales s ON s.id = i.sale_id LEFT JOIN products pr ON pr.id = i.product_id WHERE $paid GROUP BY i.name ORDER BY total DESC LIMIT 15", $p),
        'by_cashier' => rows("SELECT u.name, COUNT(*) AS bills, SUM(s.total) AS total FROM sales s LEFT JOIN users u ON u.id = s.user_id WHERE $paid GROUP BY u.name ORDER BY total DESC", $p),
        'commission' => commission_rows($from, $to),
        'low_stock' => rows('SELECT id, name, stock, low_stock FROM products WHERE active = 1 AND track_stock = 1 AND stock <= low_stock ORDER BY stock'),
    ]);

case 'export':
    require_role('manager');
    require __DIR__ . '/lib/xlsx.php';
    [$from, $to] = date_range();
    $label = substr($from, 0, 10) . '_' . date('Y-m-d', strtotime($to . ' -1 day'));
    $type = $_GET['type'] ?? 'sales';
    audit($uid, 'export', 'report', $type, ['from' => $from, 'to' => $to]);
    if (!in_array($type, ['all', 'sales', 'shifts', 'commission', 'stock'], true)) json_error('ไม่รู้จักประเภทรายงาน');
    $sheets = [];
    if ($type === 'sales' || $type === 'all') {
        $bills = [['วันที่', 'เวลา', 'เลขที่บิล', 'เลขใบกำกับเต็มรูป', 'ผู้ซื้อ', 'เลขผู้เสียภาษีผู้ซื้อ', 'มูลค่าก่อน VAT', 'VAT', 'ส่วนลด', 'ยอดรวม', 'ชำระโดย', 'เงินสด', 'โอน', 'ตรวจสลิป', 'แคชเชียร์', 'สถานะ', 'เหตุผลยกเลิก']];
        foreach (rows("SELECT s.*, u.name AS cashier FROM sales s LEFT JOIN users u ON u.id = s.user_id WHERE s.created_at >= ? AND s.created_at < ? ORDER BY s.created_at", [$from, $to]) as $s) {
            $b = $s['buyer'] ? json_decode($s['buyer'], true) : [];
            $bills[] = [date('d/m/Y', strtotime($s['created_at'])), substr($s['created_at'], 11, 5), $s['doc_no'], $s['tax_invoice_no'] ?? '', $b['name'] ?? '', $b['tax_id'] ?? '',
                (float)$s['before_vat'], (float)$s['vat_amount'], (float)$s['discount'], (float)$s['total'], pay_label($s['pay_method']), (float)$s['cash_amount'], (float)$s['transfer_amount'],
                $s['slip_verified'] ? 'ผ่าน' : '', $s['cashier'], $s['status'] === 'paid' ? 'ปกติ' : 'ยกเลิก', $s['void_reason'] ?? ''];
        }
        $items = [['วันที่', 'เลขที่บิล', 'สินค้า/บริการ', 'จำนวน', 'ราคา', 'รวม', 'พนักงานผู้ให้บริการ', 'ค่าคอม']];
        foreach (rows("SELECT s.created_at, s.doc_no, i.*, u.name AS staff FROM sale_items i JOIN sales s ON s.id = i.sale_id LEFT JOIN users u ON u.id = i.staff_id
            WHERE s.status = 'paid' AND s.created_at >= ? AND s.created_at < ? ORDER BY s.created_at", [$from, $to]) as $i) {
            $items[] = [date('d/m/Y H:i', strtotime($i['created_at'])), $i['doc_no'], $i['name'], (float)$i['qty'], (float)$i['price'], (float)$i['total'], $i['staff'] ?? '', (float)$i['commission']];
        }
        $vat = [['วันที่', 'เลขที่เอกสาร (จาก-ถึง)', 'จำนวนบิล', 'มูลค่าสินค้า/บริการ', 'ภาษีมูลค่าเพิ่ม', 'รวม']];
        foreach (rows("SELECT DATE(created_at) AS d, MIN(doc_no) AS f, MAX(doc_no) AS l, COUNT(*) AS n, SUM(before_vat) AS bv, SUM(vat_amount) AS v, SUM(total) AS t
            FROM sales WHERE status = 'paid' AND created_at >= ? AND created_at < ? GROUP BY DATE(created_at) ORDER BY d", [$from, $to]) as $r) {
            $vat[] = [date('d/m/Y', strtotime($r['d'])), $r['f'] . ' - ' . $r['l'], (int)$r['n'], (float)$r['bv'], (float)$r['v'], (float)$r['t']];
        }
        $sheets['sales'] = [
            ['name' => 'บิลขาย', 'rows' => $bills, 'widths' => [11, 7, 16, 16, 20, 15, 14, 10, 10, 12, 12, 11, 11, 9, 14, 8, 24]],
            ['name' => 'รายการสินค้า', 'rows' => $items, 'widths' => [16, 16, 28, 8, 10, 12, 18, 10]],
            ['name' => 'ภาษีขายรายวัน', 'rows' => $vat, 'widths' => [11, 34, 10, 18, 14, 14]],
        ];
    }
    if ($type === 'shifts' || $type === 'all') {
        $r = [['พนักงาน', 'เปิดกะ', 'ปิดกะ', 'เงินทอนตั้งต้น', 'ยอดขายเงินสด', 'เงินเข้า', 'เงินออก', 'เงินสดที่ควรมี', 'นับได้จริง', 'ขาด/เกิน', 'หมายเหตุ']];
        foreach (rows('SELECT id FROM shifts WHERE opened_at >= ? AND opened_at < ? ORDER BY opened_at', [$from, $to]) as $x) {
            $s = shift_summary((int)$x['id']);
            $r[] = [$s['user_name'], $s['opened_at'], $s['closed_at'] ?? 'ยังไม่ปิด', $s['opening_cash'], $s['cash_sales'], $s['cash_in'], $s['cash_out'], $s['expected_cash'], $s['counted_cash'] ?? '', $s['diff'] ?? '', $s['note'] ?? ''];
        }
        $sheets['shifts'] = [['name' => 'กะการทำงาน', 'rows' => $r, 'widths' => [16, 18, 18, 12, 12, 10, 10, 14, 12, 10, 24]]];
    }
    if ($type === 'commission' || $type === 'all') {
        $r = [['พนักงาน', 'จำนวนรายการ', 'ยอดขายที่ให้บริการ', 'ค่าคอมมิชชั่น']];
        foreach (commission_rows($from, $to) as $c) $r[] = [$c['name'], (float)$c['items'], (float)$c['sales'], (float)$c['commission']];
        $sheets['commission'] = [['name' => 'ค่าคอมพนักงาน', 'rows' => $r, 'widths' => [20, 12, 18, 14]]];
    }
    if ($type === 'stock' || $type === 'all') {
        $r = [['สินค้า', 'บาร์โค้ด', 'คงเหลือ', 'จุดแจ้งเตือน', 'ต้นทุน/หน่วย', 'มูลค่าคงเหลือ']];
        foreach (rows('SELECT * FROM products WHERE active = 1 AND track_stock = 1 ORDER BY name') as $p) $r[] = [$p['name'], $p['barcode'] ?? '', (float)$p['stock'], (float)$p['low_stock'], (float)$p['cost'], money($p['stock'] * $p['cost'])];
        $sheets['stock'] = [['name' => 'สต็อกคงเหลือ', 'rows' => $r, 'widths' => [28, 16, 10, 12, 12, 14]]];
    }
    xlsx_download(($type === 'all' ? 'report' : $type) . "_$label.xlsx", array_merge(...array_values($sheets)));
    json_error('ไม่รู้จักประเภทรายงาน');

case 'audit':
    require_role('owner');
    [$from, $to] = date_range();
    json_out(rows('SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE a.created_at >= ? AND a.created_at < ? ORDER BY a.id DESC LIMIT 500', [$from, $to]));

default:
    json_error('ไม่พบ API: ' . $route, 404, 'not_found');
}

/* =====================================================================
   HELPERS
   ===================================================================== */

function date_range(): array
{
    $f = preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['from'] ?? '') ? $_GET['from'] : date('Y-m-d');
    $t = preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['to'] ?? '') ? $_GET['to'] : $f;
    return [$f . ' 00:00:00', date('Y-m-d', strtotime($t . ' +1 day')) . ' 00:00:00'];
}

function pay_label(string $m): string
{
    return ['cash' => 'เงินสด', 'promptpay' => 'PromptPay', 'transfer' => 'โอน', 'card' => 'บัตร', 'mixed' => 'เงินสด+โอน'][$m] ?? $m;
}

function current_shift(int $userId): ?array
{
    $id = val("SELECT id FROM shifts WHERE user_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", [$userId]);
    return $id ? shift_summary((int)$id) : null;
}

function shift_summary(int $id): array
{
    $s = row('SELECT s.*, u.name AS user_name FROM shifts s LEFT JOIN users u ON u.id = s.user_id WHERE s.id = ?', [$id]);
    $sales = row("SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total, COALESCE(SUM(cash_amount),0) AS cash, COALESCE(SUM(transfer_amount),0) AS transfer
        FROM sales WHERE shift_id = ? AND status = 'paid'", [$id]);
    $in = (float)val("SELECT COALESCE(SUM(amount),0) FROM cash_moves WHERE shift_id = ? AND type = 'in'", [$id]);
    $out = (float)val("SELECT COALESCE(SUM(amount),0) FROM cash_moves WHERE shift_id = ? AND type = 'out'", [$id]);
    $voids = (int)val("SELECT COUNT(*) FROM sales WHERE shift_id = ? AND status = 'void'", [$id]);
    $expected = money($s['opening_cash'] + $sales['cash'] + $in - $out);
    return [
        'id' => (int)$s['id'], 'user_id' => (int)$s['user_id'], 'user_name' => $s['user_name'], 'status' => $s['status'],
        'opened_at' => $s['opened_at'], 'closed_at' => $s['closed_at'],
        'opening_cash' => (float)$s['opening_cash'], 'bills' => (int)$sales['bills'], 'sales_total' => (float)$sales['total'],
        'cash_sales' => (float)$sales['cash'], 'transfer_sales' => (float)$sales['transfer'], 'cash_in' => $in, 'cash_out' => $out, 'voids' => $voids,
        'expected_cash' => $s['status'] === 'closed' ? (float)$s['expected_cash'] : $expected,
        'counted_cash' => $s['counted_cash'] === null ? null : (float)$s['counted_cash'],
        'diff' => $s['diff'] === null ? null : (float)$s['diff'], 'note' => $s['note'],
        'moves' => rows('SELECT type, amount, reason, created_at FROM cash_moves WHERE shift_id = ? ORDER BY id', [$id]),
    ];
}

function open_table_order(int $tableId, int $guests = 0): int
{
    $o = val("SELECT id FROM table_orders WHERE table_id = ? AND status = 'open'", [$tableId]);
    if ($o) return (int)$o;
    return insert('table_orders', ['table_id' => $tableId, 'status' => 'open', 'guests' => $guests, 'opened_at' => now()]);
}

function commission_rows(string $from, string $to): array
{
    return rows("SELECT u.name, COUNT(*) AS items, SUM(i.total) AS sales, SUM(i.commission) AS commission
        FROM sale_items i JOIN sales s ON s.id = i.sale_id JOIN users u ON u.id = i.staff_id
        WHERE s.status = 'paid' AND s.created_at >= ? AND s.created_at < ? GROUP BY u.name ORDER BY commission DESC", [$from, $to]);
}

function sale_full(array $s): array
{
    $s['items'] = rows('SELECT i.*, u.name AS staff_name FROM sale_items i LEFT JOIN users u ON u.id = i.staff_id WHERE i.sale_id = ? ORDER BY i.id', [$s['id']]);
    $s['cashier'] = val('SELECT name FROM users WHERE id = ?', [$s['user_id']]);
    $s['buyer'] = $s['buyer'] ? json_decode($s['buyer'], true) : null;
    if ($s['status'] === 'void') $s['void_by_name'] = val('SELECT name FROM users WHERE id = ?', [$s['void_by']]);
    return $s;
}

/** Save one sale coming from the PWA (online or from the offline outbox). Idempotent on uuid. */
function save_sale(array $s, array $user): array
{
    $uuid = (string)($s['uuid'] ?? '');
    if (!preg_match('/^[0-9a-f-]{36}$/', $uuid)) throw new RuntimeException('uuid ไม่ถูกต้อง');
    if ($ex = row('SELECT id, doc_no FROM sales WHERE uuid = ?', [$uuid])) return ['ok' => true, 'id' => (int)$ex['id'], 'doc_no' => $ex['doc_no'], 'dup' => true];

    $items = (array)($s['items'] ?? []);
    if (!$items) throw new RuntimeException('บิลไม่มีรายการ');

    $createdAt = !empty($s['created_at']) && strtotime($s['created_at']) ? date('Y-m-d H:i:s', strtotime($s['created_at'])) : now();
    $subtotal = 0.0;
    foreach ($items as $it) $subtotal += money((float)$it['price'] * (float)$it['qty']);
    $vatMode = in_array($s['vat_mode'] ?? 'none', ['include', 'exclude'], true) ? $s['vat_mode'] : 'none';
    $rate = $vatMode === 'none' ? 0.0 : (float)($s['vat_rate'] ?? 7);
    $discount = min(money($s['discount'] ?? 0), $subtotal);
    $t = calc_totals($subtotal, $discount, $vatMode, $rate);

    $method = in_array($s['pay_method'] ?? '', ['cash', 'promptpay', 'transfer', 'card', 'mixed'], true) ? $s['pay_method'] : 'cash';
    $cash = match ($method) { 'cash' => $t['total'], 'mixed' => min($t['total'], money($s['cash_amount'] ?? 0)), default => 0.0 };
    $received = money($s['received'] ?? $t['total']);

    // shift: use the one the client had, else the user's currently open shift
    $shiftId = null;
    if (!empty($s['shift_id']) && val('SELECT id FROM shifts WHERE id = ? AND user_id = ?', [(int)$s['shift_id'], $user['id']])) $shiftId = (int)$s['shift_id'];
    if (!$shiftId) $shiftId = val("SELECT id FROM shifts WHERE user_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", [$user['id']]);

    $docNo = substr((string)($s['doc_no'] ?? ''), 0, 26) ?: ('X' . substr($uuid, 0, 8));
    if (val('SELECT id FROM sales WHERE doc_no = ?', [$docNo])) $docNo .= '-' . substr($uuid, 0, 4);

    db()->beginTransaction();
    $saleId = insert('sales', [
        'uuid' => $uuid, 'doc_no' => $docNo, 'device_id' => $user['device_id'], 'shift_id' => $shiftId, 'user_id' => $user['id'],
        'table_id' => !empty($s['table_id']) ? (int)$s['table_id'] : null,
        'appointment_id' => !empty($s['appointment_id']) ? (int)$s['appointment_id'] : null,
        'subtotal' => money($subtotal), 'discount' => $discount, 'vat_mode' => $vatMode, 'vat_rate' => $rate,
        'before_vat' => $t['before_vat'], 'vat_amount' => $t['vat_amount'], 'total' => $t['total'],
        'pay_method' => $method, 'cash_amount' => $cash, 'transfer_amount' => money($t['total'] - $cash),
        'received' => $received, 'change_amount' => $method === 'cash' || $method === 'mixed' ? max(0, money($received - ($method === 'mixed' ? $cash : $t['total']))) : 0,
        'slip_ref' => $s['slip_ref'] ?? null, 'slip_verified' => !empty($s['slip_verified']) ? 1 : 0,
        'status' => 'paid', 'note' => mb_substr((string)($s['note'] ?? ''), 0, 255),
        'created_at' => $createdAt, 'synced_at' => now(),
    ]);

    $lowAlerts = [];
    foreach ($items as $it) {
        $p = !empty($it['product_id']) ? row('SELECT * FROM products WHERE id = ?', [(int)$it['product_id']]) : null;
        $lineTotal = money((float)$it['price'] * (float)$it['qty']);
        $commission = 0.0;
        $staff = !empty($it['staff_id']) ? (int)$it['staff_id'] : null;
        if ($p && $staff) {
            if ($p['commission_type'] === 'percent') $commission = money($lineTotal * $p['commission_value'] / 100);
            if ($p['commission_type'] === 'fixed') $commission = money($p['commission_value'] * (float)$it['qty']);
        }
        insert('sale_items', ['sale_id' => $saleId, 'product_id' => $p['id'] ?? null, 'name' => mb_substr((string)($it['name'] ?? $p['name'] ?? '?'), 0, 150),
            'price' => money($it['price']), 'qty' => (float)$it['qty'], 'total' => $lineTotal, 'staff_id' => $staff, 'commission' => $commission]);
        if ($p && $p['track_stock']) {
            q('UPDATE products SET stock = stock - ? WHERE id = ?', [(float)$it['qty'], $p['id']]);
            insert('stock_moves', ['product_id' => $p['id'], 'qty' => -(float)$it['qty'], 'type' => 'sale', 'ref' => $docNo, 'user_id' => $user['id'], 'created_at' => $createdAt]);
            $after = (float)$p['stock'] - (float)$it['qty'];
            if ((float)$p['stock'] > (float)$p['low_stock'] && $after <= (float)$p['low_stock']) $lowAlerts[] = "• {$p['name']} เหลือ " . $after;
        }
    }

    if (!empty($s['table_item_ids']) && !empty($s['table_id'])) {
        $ids = array_map('intval', (array)$s['table_item_ids']);
        $order = val("SELECT id FROM table_orders WHERE table_id = ? AND status = 'open'", [(int)$s['table_id']]);
        if ($order && $ids) {
            q('UPDATE table_order_items SET sale_id = ? WHERE order_id = ? AND sale_id IS NULL AND id IN (' . implode(',', $ids) . ')', [$saleId, $order]);
            if (!(int)val('SELECT COUNT(*) FROM table_order_items WHERE order_id = ? AND sale_id IS NULL', [$order])) {
                update('table_orders', ['status' => 'closed', 'closed_at' => now()], 'id = ?', [$order]);
            }
        }
    }
    if (!empty($s['appointment_id'])) update('appointments', ['status' => 'done', 'sale_id' => $saleId], 'id = ?', [(int)$s['appointment_id']]);
    if (!empty($s['slip_ref'])) q('UPDATE slip_checks SET sale_uuid = ? WHERE trans_ref = ?', [$uuid, $s['slip_ref']]);
    if (!empty($s['seq'])) q('UPDATE devices SET last_seq = ?, last_seen = ? WHERE id = ? AND last_seq < ?', [(int)$s['seq'], now(), $user['device_id'], (int)$s['seq']]);
    if (!empty($s['offline'])) audit((int)$user['id'], 'offline_sale_synced', 'sale', $docNo, ['created_at' => $createdAt]);
    // ตรวจว่าเครื่องลูกคำนวณยอด/VAT ตรงกับ server (server ใช้ค่าของตัวเองเสมอ)
    if (isset($s['total']) && (abs(money($s['total']) - $t['total']) > 0.009 || abs(money($s['vat_amount'] ?? 0) - $t['vat_amount']) > 0.009)) {
        audit((int)$user['id'], 'total_mismatch', 'sale', $docNo, ['client' => ['total' => $s['total'], 'vat' => $s['vat_amount'] ?? null], 'server' => $t]);
    }
    db()->commit();

    if ($lowAlerts && setting('line_notify_low_stock') === '1') line_notify_safe("📦 สต็อกใกล้หมด\n" . implode("\n", $lowAlerts));
    return ['ok' => true, 'id' => $saleId, 'doc_no' => $docNo];
}
