<?php
// ใบเสร็จออนไลน์: receipt.php?u=<uuid ของบิล>  — ลูกค้าสแกน QR บนใบเสร็จเพื่อเปิดดู
// uuid สุ่ม 122 บิต เดาไม่ได้ จึงเปิดดูได้โดยไม่ต้องเข้าสู่ระบบ (แสดงเฉพาะข้อมูลบนใบเสร็จ)
declare(strict_types=1);
require __DIR__ . '/api/bootstrap.php';

$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$uuid = (string)($_GET['u'] ?? '');
$s = preg_match('/^[0-9a-f-]{36}$/', $uuid) ? row('SELECT * FROM sales WHERE uuid = ?', [$uuid]) : null;
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');
if (!$s) http_response_code(404);
$S = settings();
$vat = $S['vat_registered'] === '1';
$items = $s ? rows('SELECT i.*, u.name AS staff_name FROM sale_items i LEFT JOIN users u ON u.id = i.staff_id WHERE i.sale_id = ? ORDER BY i.id', [$s['id']]) : [];
$cashier = $s ? val('SELECT name FROM users WHERE id = ?', [$s['user_id']]) : '';
$pay = ['cash' => 'เงินสด', 'promptpay' => 'PromptPay', 'transfer' => 'โอน', 'card' => 'บัตร', 'mixed' => 'เงินสด+โอน'];
$d = fn($dt) => $dt ? date('d/m/', strtotime($dt)) . (date('Y', strtotime($dt)) + 543) . date(' H:i', strtotime($dt)) : '';
$q = fn($n) => fmod((float)$n, 1.0) ? number_format((float)$n, 2) : (string)(int)$n;
?><!doctype html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>ใบเสร็จ <?= $h($s['doc_no'] ?? '') ?> · <?= $h($S['shop_name']) ?></title>
<link rel="stylesheet" href="assets/app.css">
<meta name="theme-color" content="#05070d"><style>body{padding:16px}.receipt{box-shadow:0 12px 40px rgba(0,0,0,.6);width:min(80mm,100%);font-size:14px}.actions{text-align:center;margin:14px}@media print{body{padding:0;background:#fff}.actions{display:none}.receipt{box-shadow:none}}</style>
</head><body>
<?php if (!$s): ?>
<div class="card" style="max-width:420px;margin:10vh auto;text-align:center"><h2>ไม่พบใบเสร็จ</h2><p class="mute">บิลอาจยังไม่ได้ส่งขึ้นระบบ (เครื่องขายออฟไลน์อยู่) ลองเปิดใหม่ภายหลัง</p></div>
<?php else: ?>
<div class="receipt">
  <div class="c b" style="font-size:1.15em"><?= $h($S['shop_name']) ?></div>
  <?php if ($S['shop_address']): ?><div class="c"><?= $h($S['shop_address']) ?></div><?php endif ?>
  <?php if ($S['shop_phone']): ?><div class="c">โทร <?= $h($S['shop_phone']) ?></div><?php endif ?>
  <?php if ($vat): ?><div class="c">เลขประจำตัวผู้เสียภาษี <?= $h($S['tax_id']) ?></div><div class="c">สาขา <?= $h($S['branch']) ?></div>
  <?php if ($S['pos_reg_no']): ?><div class="c">POS# <?= $h($S['pos_reg_no']) ?></div><?php endif; endif ?>
  <hr><div class="c b"><?= $vat ? 'ใบกำกับภาษีอย่างย่อ / ใบเสร็จรับเงิน' : 'ใบเสร็จรับเงิน' ?></div>
  <?php if ($s['status'] === 'void'): ?><div class="void">ยกเลิกแล้ว</div><?php endif ?>
  <div>เลขที่ <?= $h($s['doc_no']) ?></div><div>วันที่ <?= $d($s['created_at']) ?></div><div>พนักงาน <?= $h($cashier) ?></div>
  <hr><table>
  <?php foreach ($items as $i): ?>
    <tr><td><?= $h($i['name']) ?><br><?= $q($i['qty']) ?> × <?= baht($i['price']) ?><?= $i['staff_name'] ? ' (' . $h($i['staff_name']) . ')' : '' ?></td><td class="n"><?= baht($i['total']) ?></td></tr>
  <?php endforeach ?>
  </table><hr><table>
    <tr><td>รวม</td><td class="n"><?= baht($s['subtotal']) ?></td></tr>
    <?php if ((float)$s['discount']): ?><tr><td>ส่วนลด</td><td class="n">-<?= baht($s['discount']) ?></td></tr><?php endif ?>
    <?php if ($s['vat_mode'] !== 'none'): ?><tr><td>มูลค่าสินค้า</td><td class="n"><?= baht($s['before_vat']) ?></td></tr><tr><td>VAT <?= (float)$s['vat_rate'] ?>%</td><td class="n"><?= baht($s['vat_amount']) ?></td></tr><?php endif ?>
    <tr class="b"><td>สุทธิ</td><td class="n"><?= baht($s['total']) ?></td></tr>
    <tr><td><?= $h($pay[$s['pay_method']] ?? $s['pay_method']) ?></td><td class="n"><?= baht($s['pay_method'] === 'mixed' ? $s['cash_amount'] : $s['received']) ?></td></tr>
    <?php if ($s['pay_method'] === 'mixed'): ?><tr><td>โอน</td><td class="n"><?= baht($s['transfer_amount']) ?></td></tr><?php endif ?>
    <?php if ((float)$s['change_amount']): ?><tr><td>เงินทอน</td><td class="n"><?= baht($s['change_amount']) ?></td></tr><?php endif ?>
  </table>
  <?php if ($s['vat_mode'] !== 'none'): ?><div class="c">(<?= $s['vat_mode'] === 'include' ? 'ราคารวมภาษีมูลค่าเพิ่มแล้ว' : 'ราคาไม่รวมภาษีมูลค่าเพิ่ม' ?>)</div><?php endif ?>
  <?php if ($s['tax_invoice_no']): ?><div class="c">ออกใบกำกับภาษีเต็มรูปแล้ว เลขที่ <?= $h($s['tax_invoice_no']) ?></div><?php endif ?>
  <hr><div class="c"><?= $h($S['receipt_footer']) ?></div>
</div>
<div class="actions"><button class="btn primary" onclick="print()">🖨 พิมพ์ / บันทึก PDF</button></div>
<?php endif ?>
</body></html>
