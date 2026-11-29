#!/bin/sh
# ทดสอบหน้าเว็บด้วย Playwright บนฐานข้อมูล SQLite ใหม่ (โหมดร้านอาหาร + ข้อมูลตัวอย่าง)
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd); OUT="$ROOT/tests/out"; mkdir -p "$OUT"; rm -f "$OUT/mock.log"
export EASYSLIP_API_URL=http://127.0.0.1:8099/v2/verify/bank LINE_API_URL=http://127.0.0.1:8099/v2/bot/message/push
[ -f config.php ] && mv config.php config.php.bak
rm -f data/e2e.sqlite*
php install.php --sqlite="$ROOT/data/e2e.sqlite" --shop="ร้านทดสอบ E2E" --owner=owner --pin=1234 --demo --business_type=restaurant >/dev/null
php -S 127.0.0.1:8099 tests/mock/server.php >/dev/null 2>&1 & MOCK=$!
php -S 127.0.0.1:8088 -t "$ROOT" >"$OUT/app-e2e.log" 2>&1 & APP=$!
trap 'kill $MOCK $APP 2>/dev/null; rm -f config.php data/e2e.sqlite*; [ -f config.php.bak ] && mv config.php.bak config.php; true' EXIT
sleep 1
node tests/e2e.js http://127.0.0.1:8088/
