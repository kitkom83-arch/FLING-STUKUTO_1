# App downloads

Place the built Bank SMS collector APK here as **`pg77-bank-sms.apk`**.

The backend serves it at:
- `GET /downloads/bank-sms/app.apk` — downloads the APK (attachment)
- `GET /downloads/bank-sms/info` — reports whether the APK exists + its size

The admin "ฝากผ่าน SMS ธนาคาร" panel shows a download button + install guide
that link to these routes. If the APK is not present, the button shows
"ยังไม่มีไฟล์แอป".

## How the APK is built (GitHub Actions - no local Android SDK needed)
The Android project lives in `mobile/bank-sms-android/`. The workflow
`.github/workflows/build-bank-sms-apk.yml` builds it automatically on every push
that touches that folder (or run it manually from the GitHub Actions tab).

1. Go to GitHub → Actions → "Build Bank SMS APK" → download the
   `pg77-bank-sms-apk` artifact from the latest successful run.
2. Copy the APK to the VPS so the site can serve it:
   ```
   scp pg77-bank-sms.apk pg77admin@23.100.88.80:~/apps/PG77-real-core-v2/downloads/
   ```
3. On the admin "ฝากผ่าน SMS ธนาคาร" page → tab "ติดตั้งแอป" → press
   "รีเฟรชสถานะไฟล์" → the download button turns on.

> The .apk itself is git-ignored (binary). Deploy it to the VPS `downloads/`
> folder manually so members/staff can download it from the site.
