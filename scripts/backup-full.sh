#!/usr/bin/env bash
#
# backup-full.sh — สำรองข้อมูลทั้งชุดสำหรับกู้/ย้าย VPS
# --------------------------------------------------------------------------
# สร้าง 1 ไฟล์ .tar.gz ที่ประกอบด้วย:
#   1) db.dump   — PostgreSQL dump (custom format, บีบอัด, กู้ด้วย pg_restore)
#   2) .env      — ตัวแปรลับทั้งหมด (APP_SECRET_KEY, JWT_SECRET, DB, provider)
#   3) MANIFEST  — git commit + วันที่ + ชื่อ DB เพื่ออ้างอิงตอนกู้
#
# ⚠️ ไฟล์ผลลัพธ์มี "ความลับ" (secret ทั้งหมด) — เก็บในที่ปลอดภัยเท่านั้น
#    (เช่น password manager / cloud ส่วนตัว) ห้าม commit ขึ้น git เด็ดขาด
#
# ใช้บน VPS:  bash scripts/backup-full.sh
# --------------------------------------------------------------------------
set -euo pipefail

APP_DIR="${APP_DIR:-$HOME/apps/PG77-real-core-v2}"
cd "$APP_DIR"

if [[ ! -f .env ]]; then
  echo "ERROR: ไม่พบไฟล์ .env ใน $APP_DIR" >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_DIR="${BACKUP_DIR:-$HOME/pg77-backups}"
WORK="$(mktemp -d)"
mkdir -p "$OUT_DIR"

# --- 1) อ่าน DATABASE_URL (ตัด ?schema=... ที่ pg_dump ไม่รับ) ---
DBURL="$(grep -oP '(?<=^DATABASE_URL=).+' .env | tr -d '"' | head -1)"
DBURL="${DBURL%%\?*}"

echo "[1/4] dump database ..."
pg_dump -Fc "$DBURL" -f "$WORK/db.dump"

# --- 2) สำเนา .env ---
echo "[2/4] copy .env ..."
cp .env "$WORK/.env"

# --- 3) เขียน MANIFEST เพื่ออ้างอิงตอนกู้ ---
echo "[3/4] write manifest ..."
{
  echo "backup_at=$STAMP"
  echo "git_commit=$(git rev-parse HEAD 2>/dev/null || echo unknown)"
  echo "git_branch=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
  echo "db_name=$(basename "${DBURL##*/}")"
  echo "node_version=$(node -v 2>/dev/null || echo unknown)"
  echo "host=$(hostname)"
} > "$WORK/MANIFEST.txt"

# --- 4) รวมเป็น tar.gz เดียว ---
ARCHIVE="$OUT_DIR/pg77-full-backup-$STAMP.tar.gz"
echo "[4/4] archive ..."
tar -czf "$ARCHIVE" -C "$WORK" db.dump .env MANIFEST.txt
chmod 600 "$ARCHIVE"    # อ่านได้เฉพาะเจ้าของ (มี secret)
rm -rf "$WORK"

echo ""
echo "======================================================"
echo " ✅ BACKUP DONE"
echo "    $ARCHIVE"
ls -lh "$ARCHIVE"
echo "======================================================"
echo " กู้/ย้าย: ดูวิธีใน scripts/restore-full.sh"
echo " ⚠️  ไฟล์นี้มี secret — เก็บในที่ปลอดภัย ห้าม commit ขึ้น git"
