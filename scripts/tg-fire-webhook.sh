#!/usr/bin/env bash
# Fire a real /start webhook to the local app. Usage: START=<token> CHAT=<id> bash tg-fire-webhook.sh
set -euo pipefail
cd ~/apps/PG77-real-core-v2
SECRET="$(grep -oP '(?<=^TELEGRAM_WEBHOOK_SECRET=).+' .env | tr -d '"' | head -1)"
START="${START:?need START}"
CHAT="${CHAT:-777888999}"
BODY="$(START="$START" CHAT="$CHAT" python3 -c 'import json,os; print(json.dumps({"message":{"chat":{"id":int(os.environ["CHAT"]),"username":"webtest","first_name":"Web Test"},"text":"/start "+os.environ["START"]}}))')"
curl -s -w '\nHTTP:%{http_code}\n' -X POST http://127.0.0.1:4001/api/auth/telegram/webhook \
  -H 'Content-Type: application/json' \
  -H "X-Telegram-Bot-Api-Secret-Token: ${SECRET}" \
  --data "${BODY}"
