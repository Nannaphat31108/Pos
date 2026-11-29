<?php
// ตรวจสลิปโอนเงินผ่าน EasySlip API v2  (https://document.easyslip.com)
// รับได้ทั้ง payload (ข้อความใน QR บนสลิป) หรือรูปสลิปแบบ base64

function slip_verify(array $in): array
{
    if (setting('slip_provider') !== 'easyslip' || setting('slip_api_key') === '') {
        return ['ok' => false, 'code' => 'not_configured', 'message' => 'ยังไม่ได้ตั้งค่า API ตรวจสลิป ให้แคชเชียร์ตรวจด้วยตาแทน'];
    }
    $amount = money($in['amount'] ?? 0);
    $body = ['checkDuplicate' => true, 'matchAmount' => $amount];
    if (!empty($in['sale_uuid'])) $body['remark'] = substr((string)$in['sale_uuid'], 0, 255);
    if (setting('slip_match_account') === '1') $body['matchAccount'] = true;
    if (!empty($in['payload'])) {
        $body['payload'] = substr((string)$in['payload'], 0, 128);
    } elseif (!empty($in['base64'])) {
        // ตามตัวอย่างในเอกสาร v2 ส่งแบบ data URL (data:image/jpeg;base64,...)
        $b64 = (string)$in['base64'];
        $body['base64'] = str_starts_with($b64, 'data:image/') ? $b64 : 'data:image/jpeg;base64,' . $b64;
    } else {
        return ['ok' => false, 'code' => 'no_input', 'message' => 'ไม่พบข้อมูลสลิป'];
    }

    $ch = curl_init(getenv('EASYSLIP_API_URL') ?: 'https://api.easyslip.com/v2/verify/bank');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 20,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . setting('slip_api_key')],
        CURLOPT_POSTFIELDS => json_encode($body),
    ]);
    $res = curl_exec($ch);
    $err = curl_error($ch);
    curl_close($ch);
    if ($res === false) return ['ok' => false, 'code' => 'network', 'message' => 'เชื่อมต่อระบบตรวจสลิปไม่ได้: ' . $err];

    $j = json_decode($res, true) ?: [];
    if (empty($j['success'])) {
        $code = $j['error']['code'] ?? 'unknown';
        $msg = [
            'SLIP_NOT_FOUND' => 'ไม่พบสลิปนี้ในระบบธนาคาร (อาจเป็นสลิปปลอม)',
            'SLIP_PENDING' => 'สลิปเพิ่งโอน ระบบธนาคารยังตรวจไม่ได้ ลองใหม่ใน 5 นาที',
            'VALIDATION_ERROR' => 'อ่าน QR บนสลิปไม่ได้',
            'INVALID_IMAGE_FORMAT' => 'ไฟล์รูปสลิปไม่ถูกต้อง',
            'IMAGE_SIZE_TOO_LARGE' => 'รูปสลิปใหญ่เกิน 4 MB',
            'MISSING_API_KEY' => 'API key ตรวจสลิปไม่ถูกต้อง (ตรวจในหน้าตั้งค่า)',
            'INVALID_API_KEY' => 'API key ตรวจสลิปไม่ถูกต้อง (ตรวจในหน้าตั้งค่า)',
            'QUOTA_EXCEEDED' => 'โควตาตรวจสลิปของร้านหมดแล้ว',
            'RATE_LIMIT_EXCEEDED' => 'ตรวจสลิปถี่เกินไป รอสักครู่แล้วลองใหม่',
        ][$code] ?? ($j['error']['message'] ?? 'ตรวจสลิปไม่สำเร็จ');
        return ['ok' => false, 'code' => $code, 'message' => $msg];
    }

    $d = $j['data'];
    $slip = $d['rawSlip'] ?? [];
    $ref = (string)($slip['transRef'] ?? '');
    $slipAmount = money($slip['amount']['amount'] ?? 0);
    $result = [
        'trans_ref' => $ref,
        'amount' => $slipAmount,
        'date' => $slip['date'] ?? null,
        'sender' => $slip['sender']['account']['name']['th'] ?? ($slip['sender']['account']['name']['en'] ?? ''),
        'receiver' => $slip['receiver']['account']['name']['th'] ?? '',
        'receiver_bank' => $slip['receiver']['bank']['short'] ?? '',
    ];

    // ป้องกันสลิปซ้ำทั้งจากฝั่ง EasySlip และฐานข้อมูลร้านเอง
    $local = $ref !== '' ? row('SELECT sale_uuid FROM slip_checks WHERE trans_ref = ?', [$ref]) : null;
    if (!empty($d['isDuplicate']) || ($local && $local['sale_uuid'] !== ($in['sale_uuid'] ?? null))) {
        return ['ok' => false, 'code' => 'duplicate', 'message' => 'สลิปนี้เคยใช้ไปแล้ว!', 'slip' => $result];
    }
    if ((isset($d['isAmountMatched']) && $d['isAmountMatched'] === false) || abs($slipAmount - $amount) > 0.009) {
        return ['ok' => false, 'code' => 'amount_mismatch', 'message' => 'ยอดในสลิป ' . baht($slipAmount) . ' ไม่ตรงกับยอดบิล ' . baht($amount), 'slip' => $result];
    }
    if (isset($d['matchedAccount']) && $d['matchedAccount'] === null && setting('slip_match_account') === '1') {
        return ['ok' => false, 'code' => 'wrong_account', 'message' => 'บัญชีผู้รับในสลิปไม่ใช่บัญชีของร้าน', 'slip' => $result];
    }

    if ($ref !== '' && !$local) {
        insert('slip_checks', ['trans_ref' => $ref, 'sale_uuid' => $in['sale_uuid'] ?? null, 'amount' => $slipAmount, 'raw' => $res, 'created_at' => now()]);
    }
    return ['ok' => true, 'slip' => $result];
}
