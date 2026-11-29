<?php
// LINE Messaging API (push message). LINE Notify ปิดบริการไปแล้ว จึงใช้ Messaging API แทน
// ตั้งค่า: line_token = Channel access token (long-lived), line_to = userId / groupId ของเจ้าของ

function line_push(string $text, ?string $token = null, ?string $to = null): array
{
    $token = $token ?? setting('line_token');
    $to = $to ?? setting('line_to');
    if ($token === '' || $to === '') return ['ok' => false, 'message' => 'ยังไม่ได้ตั้งค่า LINE'];

    $ch = curl_init(getenv('LINE_API_URL') ?: 'https://api.line.me/v2/bot/message/push');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $token],
        CURLOPT_POSTFIELDS => json_encode([
            'to' => $to,
            'messages' => [['type' => 'text', 'text' => mb_substr($text, 0, 4900)]],
        ], JSON_UNESCAPED_UNICODE),
    ]);
    $res = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($code === 200) return ['ok' => true];
    return ['ok' => false, 'message' => $err ?: ('LINE ตอบกลับ ' . $code . ': ' . $res)];
}

/** Fire-and-forget: never break a sale because LINE is down. */
function line_notify_safe(string $text): void
{
    try { line_push($text); } catch (Throwable $e) { /* ignore */ }
}

function daily_summary_text(string $date): string
{
    $s = row("SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total, COALESCE(SUM(vat_amount),0) AS vat,
              COALESCE(SUM(cash_amount),0) AS cash, COALESCE(SUM(transfer_amount),0) AS transfer
              FROM sales WHERE status = 'paid' AND created_at >= ? AND created_at < ?",
        [$date . ' 00:00:00', date('Y-m-d', strtotime($date . ' +1 day')) . ' 00:00:00']);
    $voids = (int)val("SELECT COUNT(*) FROM sales WHERE status = 'void' AND created_at >= ? AND created_at < ?",
        [$date . ' 00:00:00', date('Y-m-d', strtotime($date . ' +1 day')) . ' 00:00:00']);
    $top = rows("SELECT i.name, SUM(i.qty) AS qty FROM sale_items i JOIN sales s ON s.id = i.sale_id
                 WHERE s.status = 'paid' AND s.created_at >= ? AND s.created_at < ?
                 GROUP BY i.name ORDER BY qty DESC LIMIT 5",
        [$date . ' 00:00:00', date('Y-m-d', strtotime($date . ' +1 day')) . ' 00:00:00']);
    $low = rows('SELECT name, stock FROM products WHERE active = 1 AND track_stock = 1 AND stock <= low_stock ORDER BY stock LIMIT 10');

    $t = "📊 สรุปยอดขาย " . setting('shop_name') . "\nวันที่ " . date('d/m/Y', strtotime($date)) . "\n\n";
    $t .= "ยอดขาย: " . baht($s['total']) . " บาท\nจำนวนบิล: {$s['bills']} บิล\n";
    $t .= "เงินสด: " . baht($s['cash']) . "\nโอน/PromptPay: " . baht($s['transfer']) . "\n";
    if (setting('vat_registered') === '1') $t .= "VAT: " . baht($s['vat']) . "\n";
    if ($voids) $t .= "⚠️ ยกเลิกบิล: $voids บิล\n";
    if ($top) {
        $t .= "\n🏆 ขายดี\n";
        foreach ($top as $i => $r) $t .= ($i + 1) . ". {$r['name']} × " . (float)$r['qty'] . "\n";
    }
    if ($low) {
        $t .= "\n📦 สต็อกใกล้หมด\n";
        foreach ($low as $r) $t .= "• {$r['name']} เหลือ " . (float)$r['stock'] . "\n";
    }
    return rtrim($t);
}
