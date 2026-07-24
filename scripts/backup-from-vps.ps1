<#
.SYNOPSIS
  ดึง full backup (DB dump + .env) จาก VPS มาเก็บที่เครื่อง Windows นี้

.DESCRIPTION
  รัน scripts/backup-full.sh บน VPS แล้ว scp ไฟล์ .tar.gz กลับมาที่เครื่องนี้
  เก็บไว้ในโฟลเดอร์ backups\ (ถูก .gitignore แล้ว ห้าม commit)

  ต้องพิมพ์รหัสผ่าน SSH เอง (ปลอดภัย ไม่ผ่านสคริปต์)

.EXAMPLE
  pwsh scripts/backup-from-vps.ps1
#>

param(
  [string]$VpsUser = "pg77admin",
  [string]$VpsHost = "23.100.88.80",
  [string]$AppDir  = "~/apps/PG77-real-core-v2",
  [string]$LocalDir = "$PSScriptRoot/../backups"
)

$ErrorActionPreference = "Stop"

# โฟลเดอร์เก็บ backup ในเครื่อง
$LocalDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..")).Path + "\backups"
if (-not (Test-Path $LocalDir)) { New-Item -ItemType Directory -Path $LocalDir | Out-Null }

Write-Host "== 1) สั่ง backup บน VPS ==" -ForegroundColor Cyan
# รัน backup-full.sh บน VPS แล้วให้มัน echo path ของไฟล์ผลลัพธ์
$remoteCmd = "cd $AppDir && bash scripts/backup-full.sh 2>&1 | tail -20"
ssh "$VpsUser@$VpsHost" $remoteCmd

Write-Host "`n== 2) หา path ไฟล์ backup ล่าสุดบน VPS ==" -ForegroundColor Cyan
$latest = ssh "$VpsUser@$VpsHost" "ls -1t ~/pg77-backups/pg77-full-backup-*.tar.gz | head -1"
$latest = $latest.Trim()
if (-not $latest) { throw "ไม่พบไฟล์ backup บน VPS" }
Write-Host "ไฟล์ล่าสุด: $latest"

Write-Host "`n== 3) ดาวน์โหลดมาที่เครื่องนี้ ==" -ForegroundColor Cyan
$fileName = Split-Path $latest -Leaf
$dest = Join-Path $LocalDir $fileName
scp "${VpsUser}@${VpsHost}:$latest" $dest

if (Test-Path $dest) {
  $size = (Get-Item $dest).Length / 1MB
  Write-Host "`n======================================================" -ForegroundColor Green
  Write-Host " ✅ BACKUP บันทึกที่เครื่องแล้ว" -ForegroundColor Green
  Write-Host "    $dest  ($([math]::Round($size,2)) MB)"
  Write-Host "======================================================" -ForegroundColor Green
  Write-Host " ⚠️  ไฟล์นี้มี secret (APP_SECRET_KEY/.env) — เก็บให้ปลอดภัย ห้าม commit" -ForegroundColor Yellow
} else {
  throw "ดาวน์โหลดไม่สำเร็จ"
}
