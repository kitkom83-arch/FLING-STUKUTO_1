# release.ps1 — tag a tested version so we know exactly what production runs.
#
# WHY: we develop on `main` continuously, but production should run a KNOWN,
# TESTED version — not "whatever is latest". This script stamps the current
# commit with a version tag (v<major.minor.patch>), pushes the tag to both
# remotes, and prints the deploy command that pins the VPS to that tag.
#
# USAGE (from repo root):
#   ./scripts/release.ps1 -Bump patch     # 1.0.0 -> 1.0.1 (bug fix)
#   ./scripts/release.ps1 -Bump minor     # 1.0.1 -> 1.1.0 (new feature)
#   ./scripts/release.ps1 -Bump major     # 1.1.0 -> 2.0.0 (big/breaking)
#   ./scripts/release.ps1 -Version 1.2.3  # set an exact version
#
# After it prints the deploy command, run that command yourself (it asks for
# the ssh password). The VPS then checks out the exact tag, so production is
# always a pinned, tested version — never accidental in-progress code.

param(
  [ValidateSet("patch", "minor", "major")]
  [string]$Bump = "patch",
  [string]$Version = "",
  [string]$Message = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

# 1) Resolve the next version.
$current = (Get-Content "VERSION" -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
if (-not $current) { $current = "0.0.0" }

if ($Version) {
  if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must be X.Y.Z, got '$Version'" }
  $next = $Version
} else {
  $parts = $current.Split(".")
  $maj = [int]$parts[0]; $min = [int]$parts[1]; $pat = [int]$parts[2]
  switch ($Bump) {
    "major" { $maj++; $min = 0; $pat = 0 }
    "minor" { $min++; $pat = 0 }
    "patch" { $pat++ }
  }
  $next = "$maj.$min.$pat"
}
$tag = "v$next"

Write-Host "Current version : $current" -ForegroundColor Cyan
Write-Host "New version     : $next  (tag $tag)" -ForegroundColor Green

# 2) Guard: working tree must be clean (don't tag half-finished work).
$dirty = git status --porcelain
if ($dirty) {
  Write-Host "Working tree is not clean. Commit or stash first:" -ForegroundColor Yellow
  git status --short
  throw "Refusing to tag a dirty tree."
}

# 3) Guard: tag must not already exist.
$exists = git tag --list $tag
if ($exists) { throw "Tag $tag already exists. Pick a new version." }

# 4) Write VERSION file + commit it.
Set-Content -Path "VERSION" -Value $next -NoNewline
git add VERSION
git commit -q -m "release: $tag"

# 5) Tag + push (both remotes).
if (-not $Message) { $Message = "Release $tag" }
git tag -a $tag -m $Message
git push origin main -q
git push origin $tag -q
git push gitlab main -q 2>$null
git push gitlab $tag -q 2>$null

Write-Host ""
Write-Host "Tagged + pushed $tag." -ForegroundColor Green
Write-Host ""
Write-Host "Now DEPLOY this exact version to production (run this yourself, type the ssh password):" -ForegroundColor Cyan
Write-Host ""
$deploy = "ssh pg77admin@23.100.88.80 `"cd ~/apps/PG77-real-core-v2 && git fetch origin --tags -q && git checkout -q $tag && git log --oneline -1 && pm2 restart pg77-api-v2 --update-env && sleep 2 && curl -s -o /dev/null -w 'HEALTH-%{http_code}' http://127.0.0.1:4001/api/health`""
Write-Host $deploy -ForegroundColor White
Write-Host ""
Write-Host "To go back to live development after deploying, run:  git checkout main" -ForegroundColor DarkGray
