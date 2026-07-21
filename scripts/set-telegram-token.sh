#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# set-telegram-token.sh
# Just set the Telegram Bot Token, then test + activate. Use this when the
# public config + policy are already set (e.g. setup script ran but the token
# step was skipped/empty).
#
# The Bot Token is a SECRET: prompted with hidden input, sent over HTTPS,
# never printed/logged/committed.
#
# Usage (on VPS):
#   BASE_URL=https://staging-api.bn9.one SITE_CODE=PG77 ADMIN_USER=admin \
#   bash scripts/set-telegram-token.sh
# ---------------------------------------------------------------------------
set -euo pipefail

BASE_URL="${BASE_URL:-https://staging-api.bn9.one}"
SITE_CODE="${SITE_CODE:-PG77}"
ADMIN_USER="${ADMIN_USER:-admin}"
ADMIN_PASS="${ADMIN_PASS:-}"

hdr=(-H "Content-Type: application/json" -H "X-Site-Code: ${SITE_CODE}")

if [ -z "${ADMIN_PASS}" ]; then
  read -rs -p "Admin password for '${ADMIN_USER}': " ADMIN_PASS; echo
fi

echo "1) admin login..."
TOKEN=$(curl -sS -k "${BASE_URL}/api/admin/auth/login" "${hdr[@]}" \
  -d "{\"username\":\"${ADMIN_USER}\",\"password\":\"${ADMIN_PASS}\"}" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["token"])')
[ -n "${TOKEN}" ] || { echo "admin login failed"; exit 1; }
auth=(-H "Authorization: Bearer ${TOKEN}")
echo "   ok"

echo "2) paste Bot Token (input hidden, then Enter)..."
read -rs -p "   Bot Token: " BOT_TOKEN; echo
BOT_TOKEN="$(printf '%s' "${BOT_TOKEN}" | tr -d '[:space:]')"
if [ -z "${BOT_TOKEN}" ]; then echo "   ERROR: empty token. Re-run and paste it."; exit 1; fi
echo "   (token length: ${#BOT_TOKEN})"

SECRET_BODY="$(BOT_TOKEN="${BOT_TOKEN}" python3 -c 'import json,os; print(json.dumps({"secret": os.environ["BOT_TOKEN"]}))')"
curl -sS -k -X PUT "${BASE_URL}/api/admin/auth/providers/telegram/secret" "${hdr[@]}" "${auth[@]}" \
  --data-binary "${SECRET_BODY}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print("   hasSecret:", d.get("data",{}).get("hasSecret"), "hint:", d.get("data",{}).get("secretHint"), d.get("message") or "")'
unset BOT_TOKEN SECRET_BODY

echo "3) test connection..."
curl -sS -k -X POST "${BASE_URL}/api/admin/auth/providers/telegram/test" "${hdr[@]}" "${auth[@]}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin).get("data",{}); print("   lastTestStatus:", d.get("lastTestStatus"), d.get("lastTestError") or "")'

echo "4) activate..."
curl -sS -k -X POST "${BASE_URL}/api/admin/auth/providers/telegram/activate" "${hdr[@]}" "${auth[@]}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print("   status:", d.get("data",{}).get("status") or d.get("message"))'

echo
echo "== verify member config =="
curl -sS -k "${BASE_URL}/api/public/auth/config" -H "X-Site-Code: ${SITE_CODE}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin)["data"]; print("   telegram:", d["providers"]["telegram"], "| bot:", (d.get("telegram") or {}).get("botUsername"))'
echo
echo "If telegram=True -> the member page now shows a real Telegram login button."
echo "Remember: BotFather /setdomain -> staging-api.bn9.one (or widget won't render)."
