#!/bin/sh
# เริ่ม container: ตั้งพอร์ตตาม $PORT (Render กำหนดให้), รัน migration แล้วเปิด Apache
set -e
PORT="${PORT:-10000}"
sed -ri "s/^Listen .*/Listen ${PORT}/" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:[0-9]+>/<VirtualHost *:${PORT}>/" /etc/apache2/sites-available/000-default.conf
# ส่ง env ให้ PHP ภายใต้ Apache (getenv) — Apache ล้าง env ของ process ลูก จึงต้อง PassEnv
{
  for v in RENDER DATABASE_URL DB_SCHEMA PGSSLMODE OWNER_USERNAME OWNER_PIN OWNER_NAME SHOP_NAME BUSINESS_TYPE SEED_DEMO \
           EASYSLIP_API_KEY EASYSLIP_API_URL LINE_CHANNEL_ACCESS_TOKEN LINE_TO LINE_API_URL; do
    if env | grep -q "^${v}="; then echo "PassEnv ${v}"; fi
  done
} > /etc/apache2/conf-enabled/khaiklong-env.conf
php /var/www/html/bin/migrate.php || echo "migration ล้มเหลว — ตรวจ DATABASE_URL"
exec "$@"
