#!/usr/bin/env bash
#
# restore-full.sh — กู้/ย้ายระบบจากไฟล์ backup ของ backup-full.sh
# --------------------------------------------------------------------------
# ใช้บน VPS เครื่องใหม่ (หลังติดตั้ง Node.js + PostgreSQL + pm2 + clone โค้ดแล้ว):
#
#   bash scripts/restore-full.sh /path/to/pg77-full-backup-XXXX.tar.gz
#
# สิ่งที่สคริปต์ทำ:
#   1) แตกไฟล์ backup
#   2) วาง .env กลับ (มี APP_SECRET_KEY เดิม -> provider keys ถอดรหัสได้)
#   3) สร้าง DB (ถ้ายังไม่มี) แล้ว pg_restore จาก db.dump
#   4) npx prisma generate
#
# ⚠️ ขั้นตอนนี้จะ "เขียนทับ" .env และข้อมูลใน DB ปลายทาง — ใช้กับเครื่องใหม่
#    หรือเครื่องที่ยืนยันแล้วว่าต้องการกู้เท่านั้น
# --------------------------------------------------------------------------
set -euo pipefail

ARCHIVE="${1:-}"
APP_DIR="${APP_DIR:-$HOME/apps/PG77-real-core-v2}"

if [[ -z "$ARCHIVE" || ! -f "$ARCHIVE" ]]; then
  echo "ใช้: bash scripts/restore-full.sh /path/to/pg77-full-backup-XXXX.tar.gz" >&2
  exit 1
fi

cd "$APP_DIR"
WORK="$(mktemp -d)"
tar -xzf "$ARCHIVE" -C "$WORK"

echo "---- MANIFEST ----"
cat "$WORK/MANIFEST.txt" || true
echo "------------------"
read -r -p "ยืนยันกู้ทับ .env + DB ที่เครื่องนี้? (พิมพ์ yes): " CONFIRM
if [[ "$CONFIRM" != "yes" ]]; then
  echo "ยกเลิก"; rm -rf "$WORK"; exit 0
fi

# --- 1) วาง .env ---
echo "[1/3] restore .env ..."
cp "$WORK/.env" "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"

# --- 2) สร้าง DB (ถ้ายังไม่มี) + pg_restore ---
DBURL="$(grep -oP '(?<=^DATABASE_URL=).+' "$APP_DIR/.env" | tr -d '"' | head -1)"
DBURL="${DBURL%%\?*}"
DBNAME="$(basename "${DBURL##*/}")"
echo "[2/3] restore database '$DBNAME' ..."
# createdb อาจ error ถ้ามีอยู่แล้ว — ข้ามได้
createdb "$DBNAME" 2>/dev/null || echo "  (DB '$DBNAME' มีอยู่แล้ว, ข้าม createdb)"
# --clean ลบ object เดิมก่อน restore เพื่อกันชนกัน
pg_restore --clean --if-exists --no-owner -d "$DBURL" "$WORK/db.dump" || {
  echo "  pg_restore มี warning บางรายการ (มักปกติสำหรับ --clean บน DB ว่าง)"
}

# --- 3) prisma generate ---
echo "[3/3] prisma generate ..."
npx prisma generate

rm -rf "$WORK"
echo ""
echo "======================================================"
echo " ✅ RESTORE DONE"
echo "    ต่อไป: npx prisma migrate deploy && pm2 start src/server.js --name pg77-api-v2"
echo "======================================================"
