<?php
// Mock ของ EasySlip API v2 และ LINE Messaging API สำหรับทดสอบ (php -S 127.0.0.1:8099 tests/mock/server.php)
// บันทึกทุก request ไว้ใน tests/out/mock.log (JSON ทีละบรรทัด)
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
$body = json_decode(file_get_contents('php://input'), true) ?: [];
@mkdir(__DIR__ . '/../out', 0777, true);
file_put_contents(__DIR__ . '/../out/mock.log', json_encode(['path' => $path, 'auth' => $auth, 'body' => $body], JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND);
header('Content-Type: application/json');
$out = function (int $code, array $j) { http_response_code($code); echo json_encode($j, JSON_UNESCAPED_UNICODE); exit; };

if ($path === '/v2/verify/bank') {
    if ($auth !== 'Bearer test-slip-key') $out(401, ['success' => false, 'error' => ['code' => 'INVALID_API_KEY', 'message' => 'Invalid API key']]);
    $p = $body['payload'] ?? '';
    if (!empty($body['base64'])) {
        if (!str_starts_with($body['base64'], 'data:image/')) $out(400, ['success' => false, 'error' => ['code' => 'INVALID_IMAGE_FORMAT', 'message' => 'bad image']]);
        $p = 'OK|' . ($body['matchAmount'] ?? 0) . '|IMG' . substr(md5($body['base64']), 0, 10);
    }
    if ($p === 'NOTFOUND') $out(404, ['success' => false, 'error' => ['code' => 'SLIP_NOT_FOUND', 'message' => 'Slip not found']]);
    if (!preg_match('/^(OK|DUP)\|([\d.]+)\|(\w+)$/', $p, $m)) $out(400, ['success' => false, 'error' => ['code' => 'VALIDATION_ERROR', 'message' => 'payload invalid']]);
    $amt = (float)$m[2];
    $data = [
        'isDuplicate' => $m[1] === 'DUP',
        'matchedAccount' => null,
        'amountInSlip' => $amt,
        'rawSlip' => [
            'payload' => $p, 'transRef' => $m[3], 'date' => '2026-11-29T10:00:00+07:00', 'countryCode' => 'TH',
            'amount' => ['amount' => $amt, 'local' => ['amount' => 0, 'currency' => '']],
            'sender' => ['bank' => ['id' => '004', 'name' => 'กสิกรไทย', 'short' => 'KBANK'], 'account' => ['name' => ['th' => 'นาย ทดสอบ ส', 'en' => 'MR. TEST S'], 'bank' => ['type' => 'BANKAC', 'account' => 'xxx-x-x1234-x']]],
            'receiver' => ['bank' => ['id' => '014', 'name' => 'ไทยพาณิชย์', 'short' => 'SCB'], 'account' => ['name' => ['th' => 'ร้านทดสอบ'], 'bank' => ['type' => 'BANKAC', 'account' => 'xxx-x-x5678-x']]],
        ],
    ];
    if (isset($body['matchAmount'])) { $data['amountInOrder'] = (float)$body['matchAmount']; $data['isAmountMatched'] = abs($data['amountInOrder'] - $amt) < 0.01; }
    $out(200, ['success' => true, 'data' => $data, 'message' => 'Bank slip verified successfully']);
}

if ($path === '/v2/bot/message/push') {
    if ($auth === 'Bearer line-down') $out(500, ['message' => 'Internal error']);
    if ($auth !== 'Bearer test-line-token') $out(401, ['message' => 'Authentication failed']);
    if (empty($body['to']) || empty($body['messages'][0]['text'])) $out(400, ['message' => 'The request body has 1 error(s)']);
    $out(200, ['sentMessages' => [['id' => '1', 'quoteToken' => 'q']]]);
}
$out(404, ['message' => 'not found']);
