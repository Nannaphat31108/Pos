<?php
// ทดสอบ API แบบ end-to-end ผ่าน HTTP (ใช้กับทั้ง SQLite และ PostgreSQL) — รันผ่าน tests/run.sh
// php tests/api_test.php http://127.0.0.1:8088
declare(strict_types=1);

$BASE = rtrim($argv[1] ?? 'http://127.0.0.1:8088', '/');
$OUT = __DIR__ . '/out';
@mkdir($OUT, 0777, true);
$MOCKLOG = "$OUT/mock.log";
$pass = 0; $fail = 0;

function ok(bool $cond, string $name, $extra = null): void
{
    global $pass, $fail;
    if ($cond) { $pass++; echo "  ✔ $name\n"; }
    else { $fail++; echo "  ✘ $name" . ($extra !== null ? ' → ' . json_encode($extra, JSON_UNESCAPED_UNICODE) : '') . "\n"; }
}
function api(string $route, $body = null, ?string $token = null, array $query = []): array
{
    global $BASE;
    $ch = curl_init("$BASE/api/?r=$route" . ($query ? '&' . http_build_query($query) : ''));
    $h = ['Content-Type: application/json'];
    if ($token) $h[] = "Authorization: Bearer $token";
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 30]);
    if ($body !== null) { curl_setopt($ch, CURLOPT_POST, true); curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE)); }
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $type = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    curl_close($ch);
    return ['code' => $code, 'type' => $type, 'raw' => $raw, 'j' => str_contains($type, 'json') ? json_decode($raw, true) : null];
}
function login(string $u, string $pin, string $dev): array { return api('auth/login', ['username' => $u, 'pin' => $pin, 'device_uuid' => $dev])['j']; }
function uuid(): string { $b = random_bytes(16); $b[6] = chr((ord($b[6]) & 0x0f) | 0x40); $b[8] = chr((ord($b[8]) & 0x3f) | 0x80); return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4)); }
function mock_lines(): array { global $MOCKLOG; return is_file($MOCKLOG) ? array_map(fn($l) => json_decode($l, true), file($MOCKLOG, FILE_IGNORE_NEW_LINES)) : []; }
function mock_since(int $n, string $path): array { return array_values(array_filter(array_slice(mock_lines(), $n), fn($r) => $r['path'] === $path)); }
function sale(array $items, array $extra = []): array
{
    static $seq = 0; $seq++;
    return $extra + ['uuid' => uuid(), 'seq' => $seq, 'doc_no' => sprintf('RT%s-%06d', $extra['dev'] ?? '01', $seq), 'items' => $items, 'pay_method' => 'cash', 'created_at' => date('Y-m-d H:i:s')];
}
function product_by_name(array $boot, string $name): array { foreach ($boot['products'] as $p) if ($p['name'] === $name) return $p; throw new RuntimeException("no product $name"); }
date_default_timezone_set('Asia/Bangkok');

echo "== ทดสอบ API ที่ $BASE ==\n";

/* ---------- login ---------- */
echo "[login]\n";
$t0 = microtime(true);
$r = api('auth/login', ['username' => 'owner', 'pin' => '9999']);
ok($r['code'] === 401 && microtime(true) - $t0 >= 0.75, 'PIN ผิด → 401 และหน่วงเวลา ≥ 0.8 วินาที', [$r['code'], round(microtime(true) - $t0, 2)]);
$O = login('owner', '1234', uuid());
$M = login('manager', '2222', uuid());
$C = login('cashier', '1111', $cdev = uuid());
ok(isset($O['token'], $M['token'], $C['token']), 'login owner / manager / cashier ได้ token');
ok(strlen($O['token']) === 64 && $O['user']['role'] === 'owner', 'token 64 hex และ role ถูก');
ok(api('bootstrap', null, 'bogus')['code'] === 401, 'token ปลอม → 401');
ok(api('bootstrap')['code'] === 401, 'ไม่มี token → 401');
$C2 = login('cashier', '1111', $cdev);
ok($C2['device']['code'] === $C['device']['code'], 'login ซ้ำจากเครื่องเดิมได้รหัสเครื่องเดิม');

/* ---------- settings / secrets ---------- */
echo "[settings]\n";
ok(api('settings/save', ['shop_name' => 'x'], $M['token'])['code'] === 403, 'ผู้จัดการแก้การตั้งค่าไม่ได้ (403)');
$r = api('settings/save', ['slip_provider' => 'easyslip', 'slip_api_key' => 'test-slip-key', 'line_token' => 'test-line-token', 'line_to' => 'Uabc123', 'vat_registered' => '1', 'vat_mode' => 'include', 'vat_rate' => '7', 'tax_id' => '0105561234567'], $O['token']);
ok($r['code'] === 200 && in_array('slip_api_key', $r['j']['changed']), 'เจ้าของบันทึกการตั้งค่าได้');
$boot = api('bootstrap', null, $C['token'])['j'];
ok(!isset($boot['settings']['slip_api_key']) && !isset($boot['settings']['line_token']), 'bootstrap ไม่ส่ง API key / LINE token กลับไปที่ client');
ok($boot['settings']['slip_enabled'] === '1', 'bootstrap บอกว่าเปิดตรวจสลิปแล้ว');
$s = api('settings', null, $M['token'])['j'];
ok($s['slip_api_key'] === '********' && $s['line_token'] === '********', 'หน้า settings ปิดบังค่าลับ');
api('settings/save', ['slip_api_key' => '********'], $O['token']);
$r = api('slip/verify', ['payload' => 'OK|1|KEEP0001', 'amount' => 1], $C['token'])['j'];
ok($r['ok'] === true, 'ส่ง ******** กลับมาแล้ว key เดิมไม่ถูกเขียนทับ', $r);

/* ---------- shift + sales ---------- */
echo "[ขาย + VAT]\n";
$r = api('shift/open', ['opening_cash' => 500], $C['token']);
ok($r['code'] === 200 && $r['j']['shift']['opening_cash'] == 500, 'แคชเชียร์เปิดกะ เงินตั้งต้น 500');
ok(api('shift/open', ['opening_cash' => 1], $C['token'])['code'] === 400, 'เปิดกะซ้ำไม่ได้');
$shiftId = $r['j']['shift']['id'];
$latte = product_by_name($boot, 'ลาเต้เย็น'); $water = product_by_name($boot, 'น้ำดื่ม');

// VAT รวมใน: 107 → VAT 7.00 ก่อน VAT 100.00
api('settings/save', ['vat_mode' => 'include'], $O['token']);
$s1 = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 107, 'qty' => 1]], ['vat_mode' => 'include', 'vat_rate' => 7, 'total' => 107, 'vat_amount' => 7, 'received' => 200, 'shift_id' => $shiftId]);
$r = api('sync', ['sales' => [$s1]], $C['token'])['j'];
ok($r['results'][0]['ok'] === true, 'sync บิลเงินสดสำเร็จ', $r);
$g = api('sales/get', null, $C['token'], ['uuid' => $s1['uuid']])['j'];
ok((float)$g['vat_amount'] === 7.0 && (float)$g['before_vat'] === 100.0 && (float)$g['total'] === 107.0, 'VAT แบบรวมใน: 107 → ก่อน VAT 100.00, VAT 7.00', $g);
ok((float)$g['change_amount'] === 93.0, 'เงินทอน 93.00');
// ตัวอย่างที่ปัดเศษ: 100 รวม VAT → 6.54 / 93.46
$s1b = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 50, 'qty' => 2]], ['vat_mode' => 'include', 'vat_rate' => 7]);
api('sync', ['sales' => [$s1b]], $C['token']);
$g = api('sales/get', null, $C['token'], ['uuid' => $s1b['uuid']])['j'];
ok((float)$g['vat_amount'] === 6.54 && (float)$g['before_vat'] === 93.46, 'VAT แบบรวมใน: 100 → 93.46 + 6.54', $g);
// VAT แยก: 100 + ส่วนลด 10 → 90 + 6.30 = 96.30
$s2 = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 50, 'qty' => 2]], ['vat_mode' => 'exclude', 'vat_rate' => 7, 'discount' => 10, 'pay_method' => 'promptpay']);
api('sync', ['sales' => [$s2]], $C['token']);
$g = api('sales/get', null, $C['token'], ['uuid' => $s2['uuid']])['j'];
ok((float)$g['vat_amount'] === 6.3 && (float)$g['total'] === 96.3 && (float)$g['transfer_amount'] === 96.3 && (float)$g['cash_amount'] === 0.0, 'VAT แบบแยก: (100−10)×7% = 6.30 รวม 96.30 จ่ายโอนทั้งหมด', $g);
// client ส่งยอดผิด → server ใช้ค่าของตัวเองและบันทึก audit
$s3 = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 65, 'qty' => 1]], ['vat_mode' => 'include', 'vat_rate' => 7, 'total' => 1, 'vat_amount' => 0]);
api('sync', ['sales' => [$s3]], $C['token']);
$g = api('sales/get', null, $C['token'], ['uuid' => $s3['uuid']])['j'];
ok((float)$g['total'] === 65.0, 'client ส่งยอดผิด → server คำนวณใหม่เป็น 65.00');

echo "[sync idempotent]\n";
$r1 = api('sync', ['sales' => [$s1]], $C['token'])['j'];
ok($r1['results'][0]['dup'] === true && $r1['results'][0]['doc_no'] === $s1['doc_no'], 'ส่ง uuid เดิมซ้ำ → dup=true ไม่สร้างบิลใหม่');
$list = api('sales', null, $O['token'])['j'];
ok(count(array_filter($list, fn($x) => $x['uuid'] === $s1['uuid'])) === 1, 'ในฐานข้อมูลมีบิลนี้ใบเดียว');
// sync บิลซ้ำพร้อมกัน 3 ครั้งในคำขอเดียว
$s4 = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 65, 'qty' => 1]]);
$r = api('sync', ['sales' => [$s4, $s4, $s4]], $C['token'])['j'];
ok(count(array_filter($r['results'], fn($x) => !empty($x['dup']))) === 2, 'บิลเดียวกัน 3 ครั้งในคำขอเดียว → บันทึก 1 dup 2');
$dev = api('bootstrap', null, $C['token'])['j']['device'];
ok((int)$dev['last_seq'] >= $s4['seq'], 'server จำเลขลำดับล่าสุดของเครื่อง (last_seq) ไว้ให้ตอน login ใหม่', $dev);
$bad = sale([]);
ok(api('sync', ['sales' => [$bad]], $C['token'])['j']['results'][0]['ok'] === false, 'บิลไม่มีรายการ → ปฏิเสธ แต่ไม่ล้มทั้งคำขอ');

echo "[สต็อก + แจ้ง LINE สต็อกใกล้หมด]\n";
$n0 = count(mock_lines());
$sw = sale([['product_id' => $water['id'], 'name' => 'น้ำดื่ม', 'price' => 10, 'qty' => 37]]);
api('sync', ['sales' => [$sw]], $C['token']);
$pw = array_values(array_filter(api('products', null, $M['token'])['j']['products'], fn($p) => $p['id'] == $water['id']))[0];
ok((float)$pw['stock'] === 11.0, 'ขายน้ำ 37 ขวด สต็อก 48 → 11', $pw['stock']);
$push = mock_since($n0, '/v2/bot/message/push');
ok(count($push) === 1 && str_contains($push[0]['body']['messages'][0]['text'], 'สต็อกใกล้หมด') && $push[0]['auth'] === 'Bearer test-line-token' && $push[0]['body']['to'] === 'Uabc123', 'ส่ง LINE แจ้งสต็อกใกล้หมดทันที (token + to ถูกต้อง)', $push);

echo "[ยกเลิกบิล]\n";
$sid = api('sales/get', null, $C['token'], ['uuid' => $sw['uuid']])['j']['id'];
ok(api('sales/void', ['id' => $sid, 'reason' => ''], $C['token'])['code'] === 400, 'ไม่ใส่เหตุผล → ปฏิเสธ');
$r = api('sales/void', ['id' => $sid, 'reason' => 'ลูกค้าเปลี่ยนใจ'], $C['token']);
ok($r['code'] === 403 && $r['j']['error'] === 'need_approval', 'แคชเชียร์ยกเลิกเอง → ต้องให้ผู้จัดการอนุมัติ');
$r = api('sales/void', ['id' => $sid, 'reason' => 'ลูกค้าเปลี่ยนใจ', 'approver_username' => 'manager', 'approver_pin' => '0000'], $C['token']);
ok($r['code'] === 403, 'PIN ผู้อนุมัติผิด → ปฏิเสธ');
$r = api('sales/void', ['id' => $sid, 'reason' => 'ลูกค้าเปลี่ยนใจ', 'approver_username' => 'cashier', 'approver_pin' => '1111'], $C['token']);
ok($r['code'] === 403, 'แคชเชียร์อนุมัติให้ตัวเองไม่ได้');
$n0 = count(mock_lines());
$r = api('sales/void', ['id' => $sid, 'reason' => 'ลูกค้าเปลี่ยนใจ', 'approver_username' => 'manager', 'approver_pin' => '2222'], $C['token']);
ok($r['code'] === 200, 'ผู้จัดการใส่ PIN อนุมัติ → ยกเลิกได้');
$pw = array_values(array_filter(api('products', null, $M['token'])['j']['products'], fn($p) => $p['id'] == $water['id']))[0];
ok((float)$pw['stock'] === 48.0, 'ยกเลิกแล้วคืนสต็อก 11 → 48');
$push = mock_since($n0, '/v2/bot/message/push');
ok(count($push) === 1 && str_contains($push[0]['body']['messages'][0]['text'], 'ยกเลิกบิล') && str_contains($push[0]['body']['messages'][0]['text'], 'อนุมัติโดย'), 'ส่ง LINE แจ้งยกเลิกบิลพร้อมผู้อนุมัติ');
ok(api('sales/void', ['id' => $sid, 'reason' => 'ซ้ำ'], $M['token'])['code'] === 400, 'ยกเลิกบิลที่ยกเลิกแล้วซ้ำไม่ได้');
$aud = api('audit', null, $O['token'])['j'];
$acts = array_column($aud, 'action');
ok(in_array('void', $acts) && in_array('void_denied', $acts) && in_array('login_failed', $acts) && in_array('total_mismatch', $acts) && in_array('settings', $acts), 'audit_log บันทึก void, void_denied, login_failed, total_mismatch, settings');
ok(api('audit', null, $M['token'])['code'] === 403, 'ผู้จัดการดู audit log ไม่ได้ (เจ้าของเท่านั้น)');

echo "[ตรวจสลิป EasySlip]\n";
$ps = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 65, 'qty' => 1]], ['pay_method' => 'promptpay']);
$n0 = count(mock_lines());
$r = api('slip/verify', ['payload' => 'OK|65|SLIP0001', 'amount' => 65, 'sale_uuid' => $ps['uuid']], $C['token'])['j'];
ok($r['ok'] === true && $r['slip']['trans_ref'] === 'SLIP0001' && $r['slip']['sender'] === 'นาย ทดสอบ ส', 'สลิปถูกต้อง → ok พร้อม transRef / ชื่อผู้โอน', $r);
$req = mock_since($n0, '/v2/verify/bank')[0];
ok($req['auth'] === 'Bearer test-slip-key' && $req['body']['checkDuplicate'] === true && $req['body']['matchAmount'] == 65 && $req['body']['payload'] === 'OK|65|SLIP0001', 'ส่ง Bearer token, payload, matchAmount, checkDuplicate=true ไปที่ EasySlip', $req);
$ps += ['slip_ref' => 'SLIP0001', 'slip_verified' => 1];
api('sync', ['sales' => [$ps]], $C['token']);
$g = api('sales/get', null, $C['token'], ['uuid' => $ps['uuid']])['j'];
ok((int)$g['slip_verified'] === 1 && $g['slip_ref'] === 'SLIP0001', 'บิลบันทึก slip_verified=1 และ slip_ref');
$r = api('slip/verify', ['payload' => 'OK|65|SLIP0001', 'amount' => 65, 'sale_uuid' => uuid()], $C['token'])['j'];
ok($r['ok'] === false && $r['code'] === 'duplicate', 'สลิปเดิมใช้กับบิลอื่น → กันซ้ำด้วยตาราง slip_checks ของร้าน', $r);
$r = api('slip/verify', ['payload' => 'OK|65|SLIP0001', 'amount' => 65, 'sale_uuid' => $ps['uuid']], $C['token'])['j'];
ok($r['ok'] === true, 'ตรวจสลิปเดิมซ้ำกับบิลเดิม (เช่นกดซ้ำ) → ยังผ่าน');
$r = api('slip/verify', ['payload' => 'DUP|50|SLIP0002', 'amount' => 50, 'sale_uuid' => uuid()], $C['token'])['j'];
ok($r['ok'] === false && $r['code'] === 'duplicate', 'EasySlip ตอบ isDuplicate=true → ไม่ผ่าน', $r);
$r = api('slip/verify', ['payload' => 'OK|60|SLIP0003', 'amount' => 65, 'sale_uuid' => uuid()], $C['token'])['j'];
ok($r['ok'] === false && $r['code'] === 'amount_mismatch' && str_contains($r['message'], '60.00'), 'ยอดในสลิปไม่ตรงบิล → ไม่ผ่าน', $r);
$r = api('slip/verify', ['payload' => 'NOTFOUND', 'amount' => 65], $C['token'])['j'];
ok($r['ok'] === false && $r['code'] === 'SLIP_NOT_FOUND' && str_contains($r['message'], 'สลิปปลอม'), 'SLIP_NOT_FOUND → ข้อความภาษาไทย', $r);
$n0 = count(mock_lines());
$r = api('slip/verify', ['base64' => base64_encode('fake-jpeg-bytes'), 'amount' => 30, 'sale_uuid' => uuid()], $C['token'])['j'];
$req = mock_since($n0, '/v2/verify/bank')[0];
ok($r['ok'] === true && str_starts_with($req['body']['base64'], 'data:image/jpeg;base64,'), 'ส่งรูปสลิปแบบ base64 (ใส่ data URL prefix)', [$r, substr($req['body']['base64'] ?? '', 0, 30)]);
ok(api('slip/verify', ['amount' => 1], $C['token'])['j']['code'] === 'no_input', 'ไม่มีข้อมูลสลิป → no_input');
api('settings/save', ['slip_api_key' => 'wrong-key'], $O['token']);
$r = api('slip/verify', ['payload' => 'OK|1|X1', 'amount' => 1], $C['token'])['j'];
ok($r['ok'] === false && $r['code'] === 'INVALID_API_KEY', 'API key ผิด → แจ้งให้ตรวจหน้าตั้งค่า', $r);
api('settings/save', ['slip_provider' => 'none'], $O['token']);
$r = api('slip/verify', ['payload' => 'OK|1|X1', 'amount' => 1], $C['token'])['j'];
ok($r['ok'] === false && $r['code'] === 'not_configured', 'ปิดตรวจสลิป → not_configured (ให้ตรวจด้วยตา)');
// ยืนยันรับเงินด้วยตา: บิลบันทึก slip_verified = 0
$pe = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 65, 'qty' => 1]], ['pay_method' => 'transfer', 'slip_verified' => 0]);
api('sync', ['sales' => [$pe]], $C['token']);
ok((int)api('sales/get', null, $C['token'], ['uuid' => $pe['uuid']])['j']['slip_verified'] === 0, 'ยืนยันด้วยตา → บันทึกว่ายังไม่ได้ตรวจสลิป');
api('settings/save', ['slip_provider' => 'easyslip', 'slip_api_key' => 'test-slip-key'], $O['token']);

echo "[เงินสด+โอน]\n";
$pm = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 100, 'qty' => 1]], ['pay_method' => 'mixed', 'cash_amount' => 40, 'received' => 50, 'vat_mode' => 'none']);
api('sync', ['sales' => [$pm]], $C['token']);
$g = api('sales/get', null, $C['token'], ['uuid' => $pm['uuid']])['j'];
ok((float)$g['cash_amount'] === 40.0 && (float)$g['transfer_amount'] === 60.0 && (float)$g['change_amount'] === 10.0, 'เงินสด 40 + โอน 60, รับเงินสด 50 ทอน 10', $g);

echo "[ปิดกะ]\n";
api('shift/cash', ['type' => 'in', 'amount' => 100, 'reason' => 'แลกเหรียญ'], $C['token']);
api('shift/cash', ['type' => 'out', 'amount' => 30, 'reason' => 'ซื้อน้ำแข็ง'], $C['token']);
ok(api('shift/cash', ['type' => 'out', 'amount' => 30, 'reason' => ''], $C['token'])['code'] === 400, 'เงินออกไม่ใส่เหตุผล → ปฏิเสธ');
$cur = api('shift/current', null, $C['token'])['j']['shift'];
$expected = 500 + $cur['cash_sales'] + 100 - 30;
ok(abs($cur['expected_cash'] - $expected) < 0.01, "เงินสดที่ควรมี = ตั้งต้น + ขายเงินสด + เข้า − ออก = $expected", $cur);
$n0 = count(mock_lines());
// นับได้น้อยกว่า 20 บาท (ใช้แบงก์ย่อยทีละชนิด)
$target = $expected - 20; $bd = []; $left = $target;
foreach ([1000, 500, 100, 50, 20, 10, 5, 2, 1] as $d) { $n = intdiv((int)round($left * 100), $d * 100); if ($n) { $bd[$d] = $n; $left -= $n * $d; } }
$left = round($left, 2);
$r = api('shift/close', ['breakdown' => $bd, 'note' => 'ทดสอบขาด'], $C['token'])['j'];
ok(abs($r['shift']['diff'] + 20 + $left) < 0.01 && $r['shift']['status'] === 'closed', 'ปิดกะนับแบงก์/เหรียญ เงินขาด 20 บาท', $r);
$push = mock_since($n0, '/v2/bot/message/push');
ok(count($push) === 1 && str_contains($push[0]['body']['messages'][0]['text'], 'เงินขาด'), 'ส่ง LINE แจ้งปิดกะเงินขาด');
// กะของผู้จัดการ เงินเกิน
api('shift/open', ['opening_cash' => 1000], $M['token']);
$sm = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้', 'price' => 65, 'qty' => 1]], ['vat_mode' => 'include', 'vat_rate' => 7]);
api('sync', ['sales' => [$sm]], $M['token']);
$n0 = count(mock_lines());
$r = api('shift/close', ['breakdown' => ['1000' => 1, '50' => 1, '20' => 1, '5' => 1]], $M['token'])['j'];
ok((float)$r['shift']['diff'] === 10.0, 'กะผู้จัดการ ควรมี 1065 นับได้ 1075 → เงินเกิน 10', $r['shift']);
ok(str_contains(mock_since($n0, '/v2/bot/message/push')[0]['body']['messages'][0]['text'] ?? '', 'เงินเกิน'), 'ส่ง LINE แจ้งเงินเกิน');
$hist = api('shifts', null, $O['token'])['j'];
ok(count($hist) >= 2 && count(array_unique(array_column($hist, 'user_name'))) >= 2, 'ประวัติกะแสดงแยกตามพนักงาน');
ok(count(api('shifts', null, $C['token'])['j']) === 1, 'แคชเชียร์เห็นเฉพาะกะของตัวเอง');

echo "[LINE]\n";
$n0 = count(mock_lines());
$r = api('line/test', [], $O['token'])['j'];
ok($r['ok'] === true, 'ปุ่มทดสอบ LINE ส่งได้');
$r = api('line/summary', ['date' => date('Y-m-d')], $M['token'])['j'];
$txt = mock_since($n0, '/v2/bot/message/push')[1]['body']['messages'][0]['text'] ?? '';
ok($r['ok'] === true && str_contains($txt, 'ยอดขาย') && str_contains($txt, 'จำนวนบิล') && str_contains($txt, 'ขายดี') && str_contains($txt, 'VAT') && str_contains($txt, 'ยกเลิกบิล'), 'ปุ่ม "ส่งสรุปตอนนี้" ส่งยอดขาย/บิล/VAT/ขายดี/ยกเลิก', $txt);
ok(api('line/summary', [], $C['token'])['code'] === 403, 'แคชเชียร์ส่งสรุปไม่ได้');
// LINE ล่ม → การขายต้องไม่ล้ม
api('settings/save', ['line_token' => 'line-down'], $O['token']);
$r = api('line/test', [], $O['token'])['j'];
ok($r['ok'] === false && str_contains($r['message'], '500'), 'LINE ตอบ 500 → แจ้งว่าส่งไม่สำเร็จ', $r);
api('shift/open', ['opening_cash' => 0], $C['token']);
$sl = sale([['product_id' => $water['id'], 'name' => 'น้ำดื่ม', 'price' => 10, 'qty' => 40]]);
$r = api('sync', ['sales' => [$sl]], $C['token'])['j'];
ok($r['results'][0]['ok'] === true, 'LINE ล่มระหว่างแจ้งสต็อกใกล้หมด → การขายยังสำเร็จ');
$slid = api('sales/get', null, $C['token'], ['uuid' => $sl['uuid']])['j']['id'];
ok(api('sales/void', ['id' => $slid, 'reason' => 'ทดสอบ LINE ล่ม'], $M['token'])['code'] === 200, 'LINE ล่มระหว่างแจ้งยกเลิกบิล → ยกเลิกยังสำเร็จ');
api('settings/save', ['line_token' => 'test-line-token'], $O['token']);

echo "[ใบกำกับภาษีเต็มรูป]\n";
$sid1 = api('sales/get', null, $C['token'], ['uuid' => $s1['uuid']])['j']['id'];
ok(api('sales/tax_invoice', ['id' => $sid1, 'buyer' => ['name' => 'บจก.ทดสอบ', 'address' => 'กทม.', 'tax_id' => '123']], $C['token'])['code'] === 400, 'เลขผู้เสียภาษีไม่ครบ 13 หลัก → ปฏิเสธ');
$r = api('sales/tax_invoice', ['id' => $sid1, 'buyer' => ['name' => 'บจก.ทดสอบ', 'address' => 'กทม.', 'tax_id' => '0105500000001']], $C['token'])['j'];
ok(preg_match('/^INV\d{4}-00001$/', $r['tax_invoice_no'] ?? '') === 1 && $r['buyer']['name'] === 'บจก.ทดสอบ', 'ออกใบกำกับเต็มรูป ใช้เลขชุดแยก INVyymm-00001', $r['tax_invoice_no'] ?? $r);
$r2 = api('sales/tax_invoice', ['id' => $sid1, 'buyer' => ['name' => 'บจก.ทดสอบ', 'address' => 'กทม.', 'tax_id' => '0105500000001']], $C['token'])['j'];
ok($r2['tax_invoice_no'] === $r['tax_invoice_no'], 'ออกซ้ำบิลเดิมได้เลขเดิม');

echo "[ร้านอาหาร: QR สั่งเอง]\n";
api('settings/save', ['mod_tables' => '1'], $O['token']);
$tables = api('tables', null, $C['token'])['j'];
$t1 = $tables[0];
$menu = api('public/menu', null, null, ['t' => $t1['token']]);
ok($menu['code'] === 200 && !isset($menu['j']['products'][0]['cost']), 'ลูกค้าเปิดเมนูด้วย token โต๊ะ (ไม่เห็นต้นทุน)');
ok(api('public/menu', null, null, ['t' => 'wrong'])['code'] === 404, 'token โต๊ะผิด → 404');
api('public/order', ['t' => $t1['token'], 'items' => [['product_id' => $latte['id'], 'qty' => 2, 'price' => 1, 'note' => 'หวานน้อย']]]);
$o = api('tables/order', null, $C['token'], ['table_id' => $t1['id']])['j'];
ok(count($o['items']) === 1 && (float)$o['items'][0]['price'] === 65.0 && $o['items'][0]['status'] === 'new' && $o['items'][0]['source'] === 'customer', 'ลูกค้าส่งราคา 1 บาท → server ใช้ราคาจริง 65 และสถานะ "ใหม่" รอพนักงานรับ', $o['items']);
api('tables/accept_all', ['order_id' => $o['order']['id']], $C['token']);
api('tables/add', ['table_id' => $t1['id'], 'items' => [['product_id' => $water['id'], 'qty' => 1]]], $C['token']);
$o = api('tables/order', null, $C['token'], ['table_id' => $t1['id']])['j'];
ok($o['items'][0]['status'] === 'sent' && count($o['items']) === 2, 'พนักงานกดรับ → ส่งครัว และเพิ่มรายการได้');
api('tables/item', ['id' => $o['items'][0]['id'], 'action' => 'served'], $C['token']);
// ย้ายโต๊ะ T1 → T2
ok(api('tables/move', ['from' => $t1['id'], 'to' => $tables[1]['id']], $C['token'])['code'] === 200, 'ย้ายโต๊ะ T1 → T2');
$o = api('tables/order', null, $C['token'], ['table_id' => $tables[1]['id']])['j'];
// แยกจ่าย: จ่ายเฉพาะรายการแรก
$sp = sale([['product_id' => $latte['id'], 'name' => 'ลาเต้เย็น', 'price' => 65, 'qty' => 2]], ['table_id' => $tables[1]['id'], 'table_item_ids' => [$o['items'][0]['id']]]);
api('sync', ['sales' => [$sp]], $C['token']);
$tl = array_values(array_filter(api('tables', null, $C['token'])['j'], fn($t) => $t['id'] == $tables[1]['id']))[0];
ok($tl['order_id'] && (float)$tl['unpaid'] === 10.0, 'แยกจ่ายรายการแรก โต๊ะยังเปิดอยู่ ค้างจ่าย 10 บาท', $tl);
$sp2 = sale([['product_id' => $water['id'], 'name' => 'น้ำดื่ม', 'price' => 10, 'qty' => 1]], ['table_id' => $tables[1]['id'], 'table_item_ids' => [$o['items'][1]['id']]]);
api('sync', ['sales' => [$sp2]], $C['token']);
$tl = array_values(array_filter(api('tables', null, $C['token'])['j'], fn($t) => $t['id'] == $tables[1]['id']))[0];
ok(!$tl['order_id'], 'จ่ายครบ → โต๊ะว่างอัตโนมัติ');

echo "[จองคิว + ค่าคอม]\n";
$svc = product_by_name($boot, 'นวดไทย 60 นาที'); $hair = product_by_name($boot, 'ตัดผมชาย');
$staffId = $M['user']['id'];
$d = date('Y-m-d', strtotime('+1 day'));
ok(api('appointments/save', ['customer_name' => 'คุณเอ', 'phone' => '0812345678', 'product_id' => $svc['id'], 'staff_id' => $staffId, 'start_at' => "$d 10:00", 'duration_min' => 60], $C['token'])['code'] === 200, 'จองคิว 10:00-11:00');
$r = api('appointments/save', ['customer_name' => 'คุณบี', 'product_id' => $svc['id'], 'staff_id' => $staffId, 'start_at' => "$d 10:30", 'duration_min' => 60], $C['token']);
ok($r['code'] === 409 && $r['j']['error'] === 'overlap', 'จอง 10:30 พนักงานคนเดิม → คิวชน', $r['j']);
ok(api('appointments/save', ['customer_name' => 'คุณซี', 'product_id' => $svc['id'], 'staff_id' => $staffId, 'start_at' => "$d 11:00", 'duration_min' => 30], $C['token'])['code'] === 200, 'จอง 11:00 ต่อคิวพอดี → ไม่ชน');
$ap = api('appointments', null, $C['token'], ['date' => $d])['j'][0];
$sa = sale([['product_id' => $svc['id'], 'name' => $svc['name'], 'price' => 300, 'qty' => 1, 'staff_id' => $staffId], ['product_id' => $hair['id'], 'name' => $hair['name'], 'price' => 150, 'qty' => 1, 'staff_id' => $C['user']['id']]], ['appointment_id' => $ap['id']]);
api('sync', ['sales' => [$sa]], $C['token']);
$g = api('sales/get', null, $C['token'], ['uuid' => $sa['uuid']])['j'];
ok((float)$g['items'][0]['commission'] === 100.0 && (float)$g['items'][1]['commission'] === 60.0, 'ค่าคอม: นวด 100 บาท/ครั้ง, ตัดผม 40% ของ 150 = 60 คิดให้พนักงานแต่ละรายการ', array_column($g['items'], 'commission'));
ok(api('appointments', null, $C['token'], ['date' => $d])['j'][0]['status'] === 'done', 'ชำระจากคิว → สถานะเสร็จ');

echo "[สินค้า / สต็อก / สิทธิ์]\n";
ok(api('products/save', ['name' => 'x', 'price' => 1], $C['token'])['code'] === 403, 'แคชเชียร์แก้สินค้าไม่ได้');
ok(api('reports/summary', null, $C['token'])['code'] === 403, 'แคชเชียร์ดูรายงานไม่ได้');
ok(api('users/save', ['name' => 'x', 'username' => 'xx', 'pin' => '1234'], $M['token'])['code'] === 403, 'ผู้จัดการเพิ่มผู้ใช้ไม่ได้');
$np = api('products/save', ['name' => 'สินค้าใหม่', 'price' => 20, 'cost' => 8, 'track_stock' => 1, 'stock' => 10, 'low_stock' => 2, 'barcode' => '1234567890123'], $M['token'])['j'];
api('products/save', ['id' => $np['id'], 'name' => 'สินค้าใหม่', 'price' => 25, 'cost' => 8, 'track_stock' => 1, 'low_stock' => 2, 'barcode' => '1234567890123'], $M['token']);
api('products/stock', ['product_id' => $np['id'], 'type' => 'in', 'qty' => 5, 'note' => 'รับของ'], $M['token']);
api('products/stock', ['product_id' => $np['id'], 'type' => 'out', 'qty' => 2], $M['token']);
$r = api('products/stock', ['product_id' => $np['id'], 'type' => 'adjust', 'qty' => 12], $M['token'])['j'];
ok((float)$r['stock'] === 12.0 && (float)$r['price'] === 25.0, 'รับเข้า 5 เบิก 2 ปรับยอดเป็น 12');
$mv = api('products/moves', null, $M['token'], ['id' => $np['id']])['j'];
ok(count($mv) === 4 && (float)$mv[0]['qty'] === -1.0, 'ประวัติสต็อก 4 รายการ (ยกมา/รับ/เบิก/ปรับ −1)', array_column($mv, 'qty'));
ok(in_array('price_change', array_column(api('audit', null, $O['token'])['j'], 'action')), 'เปลี่ยนราคาถูกบันทึกใน audit log');

echo "[หมวดหมู่]\n";
$r = api('categories/save', ['name' => 'ของหวาน'], $M['token']);
$cats = $r['j']['categories'] ?? [];
ok($r['code'] === 200 && $r['j']['id'] > 0 && end($cats)['name'] === 'ของหวาน', 'ผู้จัดการเพิ่มหมวดใหม่ได้ และต่อท้ายรายการ', $r['j']);
ok(api('categories/save', ['name' => ' ของหวาน '], $M['token'])['code'] === 400, 'ชื่อหมวดซ้ำ → ปฏิเสธ');
ok(api('categories/save', ['name' => 'x'], $C['token'])['code'] === 403, 'แคชเชียร์เพิ่มหมวดไม่ได้');
$cid = $r['j']['id'];
$r = api('categories/save', ['id' => $cid, 'name' => 'ของหวานเย็น', 'sort' => 0], $M['token'])['j'];
ok(in_array('ของหวานเย็น', array_column($r['categories'], 'name')), 'เปลี่ยนชื่อหมวดได้');
$r = api('categories/delete', ['id' => $cid], $M['token'])['j'];
ok(!in_array($cid, array_column($r['categories'], 'id')), 'ลบหมวดได้');

echo "[รายงาน]\n";
$rep = api('reports/summary', null, $M['token'])['j'];
ok($rep['totals']['bills'] > 5 && $rep['voids']['bills'] == 2 && count($rep['commission']) === 2 && $rep['cost'] > 0, 'รายงาน: ยอดขาย, บิลยกเลิก 2, ค่าคอม 2 คน, ต้นทุน', ['bills' => $rep['totals']['bills'], 'voids' => $rep['voids'], 'cost' => $rep['cost']]);
ok(count($rep['by_method']) >= 3 && count($rep['by_cashier']) >= 2 && count($rep['top']) > 0 && count($rep['by_day']) === 1, 'รายงานแยกวิธีชำระ / แคชเชียร์ / ขายดี / รายวัน');

echo "[Export Excel]\n";
ok(api('export', null, $C['token'], ['type' => 'all'])['code'] === 403, 'แคชเชียร์ export ไม่ได้');
foreach (['all', 'sales', 'shifts', 'commission', 'stock'] as $type) {
    $r = api('export', null, null, ['type' => $type, 'token' => $M['token'], 'from' => date('Y-m-d', strtotime('-1 day')), 'to' => date('Y-m-d')]);
    file_put_contents("$OUT/export_$type.xlsx", $r['raw']);
    ok($r['code'] === 200 && str_contains($r['type'], 'spreadsheetml') && str_starts_with($r['raw'], "PK"), "export type=$type ได้ไฟล์ .xlsx");
}
ok(api('export', null, $M['token'], ['type' => 'xxx'])['code'] === 400, 'ประเภทรายงานไม่รู้จัก → 400');

echo "[อื่น ๆ]\n";
$rc = file_get_contents("{$GLOBALS['BASE']}/receipt.php?u={$s1['uuid']}");
ok(str_contains($rc, $s1['doc_no']) && str_contains($rc, 'ใบกำกับภาษีอย่างย่อ') && str_contains($rc, '0105561234567'), 'receipt.php?u=uuid แสดงใบกำกับภาษีอย่างย่อ + เลขผู้เสียภาษี');
$h = @get_headers("{$GLOBALS['BASE']}/receipt.php?u=00000000-0000-4000-8000-000000000000");
ok(str_contains($h[0] ?? '', '404'), 'receipt.php uuid ไม่มีจริง → 404');
$x = api('sales/get', null, $C['token'], ['uuid' => "' OR 1=1 --"]);
ok($x['code'] === 404, 'SQL injection ผ่าน uuid ไม่ได้ผล (prepared statement)');
$lo = api('auth/logout', [], $C2['token']);
ok(api('bootstrap', null, $C2['token'])['code'] === 401, 'logout แล้ว token ใช้ไม่ได้');

echo "\nผ่าน $pass / " . ($pass + $fail) . ($fail ? " — ล้มเหลว $fail" : '') . "\n";
exit($fail ? 1 : 0);
