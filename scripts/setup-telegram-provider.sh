#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# setup-telegram-provider.sh
# Configure + activate the Telegram login provider for a tenant via the admin
# API. Run this ON THE VPS (or anywhere that can reach the API).
#
# The Bot Token is a SECRET: this script PROMPTS for it (hidden input) and sends
# it directly to the API over HTTPS. It is never printed, logged, or committed.
#
# Usage:
#   BASE_URL=https://staging-api.bn9.one \
#   SITE_CODE=PG77 \
#   ADMIN_USER=admin ADMIN_PASS='Admin1234!' \
#   BOT_USERNAME=ob1125001_bot \
#   bash scripts/setup-telegram-provider.sh
#
# You will be prompted to paste the Bot Token (input hidden).
# ---------------------------------------------------------------------------
set -euo pipefail

BASE_URL="${BASE_URL:-https://staging-api.bn9.one}"
SITE_CODE="${SITE_CODE:-PG77}"
ADMIN_USER="${ADMIN_USER:-admin}"
ADMIN_PASS="${ADMIN_PASS:-}"
BOT_USERNAME="${BOT_USERNAME:-ob1125001_bot}"
CALLBACK_URL="${CALLBACK_URL:-${BASE_URL}/member/}"

hdr=(-H "Content-Type: application/json" -H "X-Site-Code: ${SITE_CODE}")

echo "== Telegram provider setup =="
echo "  base:     ${BASE_URL}"
echo "  site:     ${SITE_CODE}"
echo "  bot:      @${BOT_USERNAME}"
echo "  callback: ${CALLBACK_URL}"
echo

# 0. Admin password (prompt if not provided via env).
if [ -z "${ADMIN_PASS}" ]; then
  read -rs -p "Admin password for '${ADMIN_USER}': " ADMIN_PASS; echo
fi

# 1. Admin login -> token.
echo "1) admin login..."
TOKEN=$(curl -sS -k "${BASE_URL}/api/admin/auth/login" "${hdr[@]}" \
  -d "{\"username\":\"${ADMIN_USER}\",\"password\":\"${ADMIN_PASS}\"}" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["data"]["token"])')
[ -n "${TOKEN}" ] || { echo "admin login failed"; exit 1; }
auth=(-H "Authorization: Bearer ${TOKEN}")
echo "   ok"

# 2. Set public (non-secret) config.
echo "2) set public config (botUsername/clientId/callbackUrl)..."
curl -sS -k -X PUT "${BASE_URL}/api/admin/auth/providers/telegram" "${hdr[@]}" "${auth[@]}" \
  -d "{\"environment\":\"live\",\"publicConfig\":{\"botUsername\":\"${BOT_USERNAME}\",\"clientId\":\"${BOT_USERNAME}\",\"callbackUrl\":\"${CALLBACK_URL}\"}}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print("   status:", d.get("data",{}).get("status"))'

# 3. Set the Bot Token (SECRET) — prompted, hidden input.
echo "3) set Bot Token (input hidden, paste then Enter)..."
read -rs -p "   Bot Token: " BOT_TOKEN; echo
BOT_TOKEN="$(printf '%s' "${BOT_TOKEN}" | tr -d '[:space:]')"  # strip stray spaces/newlines
if [ -z "${BOT_TOKEN}" ]; then echo "   ERROR: no token entered (input was empty). Re-run and paste the token."; exit 1; fi
echo "   (token length: ${#BOT_TOKEN})"
# Build the JSON body safely with python so special chars (:, /, etc.) can't
# break it. The token is passed via env var, never on the command line.
SECRET_BODY="$(BOT_TOKEN="${BOT_TOKEN}" python3 -c 'import json,os; print(json.dumps({"secret": os.environ["BOT_TOKEN"]}))')"
curl -sS -k -X PUT "${BASE_URL}/api/admin/auth/providers/telegram/secret" "${hdr[@]}" "${auth[@]}" \
  --data-binary "${SECRET_BODY}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print("   hasSecret:", d.get("data",{}).get("hasSecret"), "hint:", d.get("data",{}).get("secretHint"), d.get("message") or "")'
unset BOT_TOKEN SECRET_BODY

# 4. Connection test (must PASS before activate).
echo "4) test connection..."
curl -sS -k -X POST "${BASE_URL}/api/admin/auth/providers/telegram/test" "${hdr[@]}" "${auth[@]}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin).get("data",{}); print("   lastTestStatus:", d.get("lastTestStatus"), d.get("lastTestError") or "")'

# 5. Activate.
echo "5) activate..."
curl -sS -k -X POST "${BASE_URL}/api/admin/auth/providers/telegram/activate" "${hdr[@]}" "${auth[@]}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print("   status:", d.get("data",{}).get("status") or d.get("message"))'

# 6. Enable telegram in the tenant auth policy (member-facing gate).
echo "6) enable telegram in auth policy..."
curl -sS -k -X PUT "${BASE_URL}/api/admin/auth/policy" "${hdr[@]}" "${auth[@]}" \
  -d '{"telegramEnabled":true}' \
  | python3 -c 'import json,sys; d=json.load(sys.stdin).get("data",{}); print("   telegramEnabled:", d.get("telegramEnabled"))'

echo
echo "== done. Verify: =="
echo "   curl -sS -k ${BASE_URL}/api/public/auth/config -H 'X-Site-Code: ${SITE_CODE}'"
echo
echo "IMPORTANT: In BotFather, run /setdomain for @${BOT_USERNAME} and set it to"
echo "the site domain (e.g. staging-api.bn9.one) or the Telegram Login Widget"
echo "will refuse to render on the member page."
