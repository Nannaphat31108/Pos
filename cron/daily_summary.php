<?php
// ส่งสรุปยอดขายประจำวันเข้า LINE — ตั้ง cron ให้รันทุกวันหลังปิดร้าน เช่น
//   55 22 * * * php /path/to/khaiklong/cron/daily_summary.php
// ใช้ --date=2026-11-28 เพื่อส่งย้อนหลัง
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require dirname(__DIR__) . '/api/bootstrap.php';
require dirname(__DIR__) . '/api/lib/line.php';

$date = date('Y-m-d');
foreach ($argv as $a) if (preg_match('/^--date=(\d{4}-\d{2}-\d{2})$/', $a, $m)) $date = $m[1];
$text = daily_summary_text($date);
$r = line_push($text);
echo $r['ok'] ? "ส่งแล้ว\n" : ('ส่งไม่สำเร็จ: ' . $r['message'] . "\n");
