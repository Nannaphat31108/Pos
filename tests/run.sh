#!/bin/sh
# รันชุดทดสอบ API กับ SQLite และ (ถ้าตั้ง TEST_DATABASE_URL) PostgreSQL
#   sh tests/run.sh
#   TEST_DATABASE_URL=postgres://postgres:@127.0.0.1:5432/kk_test sh tests/run.sh
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd)
OUT="$ROOT/tests/out"; rm -rf "$OUT"; mkdir -p "$OUT"
export EASYSLIP_API_URL=http://127.0.0.1:8099/v2/verify/bank
export LINE_API_URL=http://127.0.0.1:8099/v2/bot/message/push

php -S 127.0.0.1:8099 tests/mock/server.php >"$OUT/mock-server.log" 2>&1 & MOCK=$!
cleanup() { kill $MOCK 2>/dev/null || true; [ -n "$APP" ] && kill $APP 2>/dev/null || true; [ -f "$ROOT/config.php.bak" ] && mv "$ROOT/config.php.bak" "$ROOT/config.php"; true; }
trap cleanup EXIT
[ -f config.php ] && mv config.php config.php.bak
RC=0

run_suite() {   # $1 = label
  php -S 127.0.0.1:8088 -t "$ROOT" >"$OUT/app-$1.log" 2>&1 & APP=$!
  sleep 1
  echo "################ $1 ################"
  php tests/api_test.php http://127.0.0.1:8088 || RC=1
  python3 tests/check_xlsx.py "$OUT" || RC=1
  echo "[cron/daily_summary.php]"
  php cron/daily_summary.php | tee "$OUT/cron-$1.txt"
  grep -q "ส่งแล้ว" "$OUT/cron-$1.txt" && echo "  ✔ cron ส่งสรุปรายวันเข้า LINE ได้" || { echo "  ✘ cron ส่งไม่สำเร็จ"; RC=1; }
  kill $APP; APP=""; sleep 0.3
  mkdir -p "$OUT/$1"; mv "$OUT"/*.xlsx "$OUT/$1/" 2>/dev/null || true
}

# ---- SQLite ----
rm -f data/test.sqlite*
php install.php --sqlite="$ROOT/data/test.sqlite" --shop="ร้านทดสอบ" --owner=owner --pin=1234 --demo --business_type=service >/dev/null
run_suite sqlite
rm -f config.php data/test.sqlite*

# ---- PostgreSQL ----
if [ -n "$TEST_DATABASE_URL" ]; then
  php -r '$u=parse_url(getenv("TEST_DATABASE_URL"));$p=new PDO("pgsql:host={$u["host"]};port=".($u["port"]??5432).";dbname=".ltrim($u["path"],"/"),$u["user"]??"",$u["pass"]??"");$p->exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public");'
  export DATABASE_URL="$TEST_DATABASE_URL"
  php install.php --shop="ร้านทดสอบ" --owner=owner --pin=1234 --demo --business_type=service >/dev/null
  run_suite pgsql
  unset DATABASE_URL
fi
exit $RC
