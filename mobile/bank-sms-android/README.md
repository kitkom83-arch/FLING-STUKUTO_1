# Bank SMS Collector (Android)

Android SMS-only collector for **KBANK** and **SCB** deposit notifications. It
captures incoming bank SMS, queues them durably, and uploads them (HMAC-signed)
to the bank-SMS backend in `../` (`src/`). The backend re-parses, matches, and
credits wallets — the phone is only a trusted, signed *transport*.

> ⚠️ This is a source scaffold. It cannot be compiled from the CLI; open it in
> **Android Studio** (Giraffe/Koala+) or build with a local Gradle + Android SDK.

## Architecture

```
SMS_RECEIVED ─▶ SmsReceiver ─▶ SmsParser (KBANK/SCB + credit hints)
                    │
                    ▼
             Room outbox (sms_queue)      ← durable, at-least-once
                    │
                    ▼
        WorkManager ▶ UploadWorker ▶ ApiClient (HMAC signed)  ─▶ backend /events
                    ▲
        CollectorService (foreground)  keeps the app alive + periodic sweep
        BootReceiver  restarts everything after reboot
```

- **SecureStore** — `deviceId` + HMAC `secret` in `EncryptedSharedPreferences`
  (master key in the hardware Android Keystore). Also holds the
  `bankCode → bankAccountId` mapping provisioned by Admin.
- **HmacSigner** — `HMAC_SHA256(secret, "<X-Timestamp>.<X-Nonce>.<rawBody>")`,
  identical to the backend's `src/utils/crypto.js`. The exact signed JSON bytes
  are sent as the body (never re-serialised).
- **Idempotency** — each queue row carries a UUID `X-Idempotency-Key`; the server
  also dedupes on `(deviceId, bodyHash)`, so retries never double-credit.

## Permissions

| Permission | Why |
|---|---|
| `RECEIVE_SMS`, `READ_SMS` | receive bank SMS |
| `RECEIVE_BOOT_COMPLETED` | restart collector after reboot |
| `INTERNET`, `ACCESS_NETWORK_STATE` | upload events |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC` | keep collector alive |
| `POST_NOTIFICATIONS` (API 33+) | foreground-service notification |

## Build

```bash
# from this android/ folder, with Android SDK + JDK 17 installed
gradle wrapper           # first time only, to generate ./gradlew(.bat)
./gradlew assembleDebug  # or open the folder in Android Studio

# point the app at your backend (default is the emulator host 10.0.2.2:4100):
./gradlew assembleDebug -PbaseUrl=http://192.168.1.50:4100
```

`10.0.2.2` is the Android emulator's alias for your host machine's `localhost`,
so it reaches the backend started with `npm start` in the parent folder.

## Operator flow (in-app)

1. **Grant SMS & notification permissions.**
2. **Enroll device** → calls `POST /devices/enroll`, stores the returned secret.
3. **Account mapping** → paste the `bankAccountId` values created in the Admin
   API (`POST /api/admin/bank-sms/bank-accounts`) for KBANK and SCB, then Save.
4. **Start collector** → launches the foreground service.

From then on, matching KBANK/SCB credit SMS are queued and uploaded automatically.

## Notes & production hardening

- **Default SMS app / RCS**: reading bank SMS via `SMS_RECEIVED` works without
  being the default SMS app. Google Play restricts `READ_SMS`/`RECEIVE_SMS` — you
  must either distribute privately (recommended for an internal ops device) or
  file a Play Console SMS permissions declaration.
- **Keep-alive**: whitelist the app from battery optimisation on the ops device;
  consider vendor-specific auto-start settings (Xiaomi/Huawei/OPPO).
- **Multi-SIM / multi-account**: the mapping is per `bankCode`. To support two
  KBANK accounts on one phone, extend `SecureStore` to key by sender/SIM slot and
  add the slot to the upload payload.
- **PDPA / data minimisation**: only the redacted body is persisted server-side;
  the phone stores the raw body just until upload succeeds, then marks it SENT.
