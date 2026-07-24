# App downloads

Place the built Bank SMS collector APK here as **`pg77-bank-sms.apk`**.

The backend serves it at:
- `GET /downloads/bank-sms/app.apk` — downloads the APK (attachment)
- `GET /downloads/bank-sms/info` — reports whether the APK exists + its size

The admin "ฝากผ่าน SMS ธนาคาร" panel shows a download button + install guide
that link to these routes. If the APK is not present, the button shows
"ยังไม่มีไฟล์แอป".

## To build the APK (from c:\Users\ADMIN\OneDrive\sms\android)
```
./gradlew assembleRelease
```
Then copy `app/build/outputs/apk/release/app-release.apk` here as
`pg77-bank-sms.apk`.

> The .apk itself is git-ignored (binary). Deploy it to the VPS `downloads/`
> folder manually (e.g. via scp) so members can download it from the site.
