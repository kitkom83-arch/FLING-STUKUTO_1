#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# setup-telegram-webhook.sh
# Register the Telegram webhook so /start deep-links reach the API, and set the
# matching TELEGRAM_WEBHOOK_SECRET in the app .env. Run ON THE VPS.
#
# The Bot Token is a SECRET: prompted (hidden). Never printed/committed.
#
# Usage (on VPS, in the app dir):
#   BASE_URL=https://staging-api.bn9.one bash scripts/setup-telegram-webhook.sh
# ---------------------------------------------------------------------------
set -euo pipefail

BASE_URL="${BASE_URL:-https://staging-api.bn9.one}"
ENV_FILE="${ENV_FILE:-.env}"
WEBHOOK_URL="${BASE_URL}/api/auth/telegram/webhook"

echo "== Telegram webhook setup =="
echo "  webhook: ${WEBHOOK_URL}"
echo "  env:     ${ENV_FILE}"
echo

# 1. Ensure a TELEGRAM_WEBHOOK_SECRET exists in .env (generate if missing).
if grep -q "^TELEGRAM_WEBHOOK_SECRET=.\+" "${ENV_FILE}" 2>/dev/null; then
  SECRET="$(grep -oP '(?<=^TELEGRAM_WEBHOOK_SECRET=).+' "${ENV_FILE}" | head -1)"
  echo "1) using existing TELEGRAM_WEBHOOK_SECRET"
else
  SECRET="$(openssl rand -hex 32)"
  if grep -q "^TELEGRAM_WEBHOOK_SECRET=" "${ENV_FILE}" 2>/dev/null; then
    sed -i "s|^TELEGRAM_WEBHOOK_SECRET=.*|TELEGRAM_WEBHOOK_SECRET=${SECRET}|" "${ENV_FILE}"
  else
    echo "TELEGRAM_WEBHOOK_SECRET=${SECRET}" >> "${ENV_FILE}"
  fi
  echo "1) generated + wrote TELEGRAM_WEBHOOK_SECRET to ${ENV_FILE}"
fi

# 2. Bot token (hidden prompt).
echo "2) paste Bot Token (hidden, then Enter)..."
read -rs -p "   Bot Token: " BOT_TOKEN; echo
BOT_TOKEN="$(printf '%s' "${BOT_TOKEN}" | tr -d '[:space:]')"
[ -n "${BOT_TOKEN}" ] || { echo "   ERROR: empty token"; exit 1; }
echo "   (token length: ${#BOT_TOKEN})"

# 3. Register the webhook with the secret token.
echo "3) setWebhook..."
BODY="$(SECRET="${SECRET}" WEBHOOK_URL="${WEBHOOK_URL}" python3 -c 'import json,os; print(json.dumps({"url":os.environ["WEBHOOK_URL"],"secret_token":os.environ["SECRET"],"allowed_updates":["message"]}))')"
curl -sS "https://api.telegram.org/bot${BOT_TOKEN}/setWebhook" \
  -H "Content-Type: application/json" --data-binary "${BODY}" \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print("   ok:", d.get("ok"), "desc:", d.get("description"))'
unset BOT_TOKEN BODY

echo
echo "== IMPORTANT: restart the app so it picks up TELEGRAM_WEBHOOK_SECRET =="
echo "   (from a CLEAN shell) pm2 delete pg77-api-v2; pm2 start npm --name pg77-api-v2 -- start"
echo "   or: pm2 restart pg77-api-v2 --update-env"
