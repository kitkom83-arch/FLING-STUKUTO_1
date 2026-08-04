# OroPlay Catalog Sync — Runbook (Phase B)

เป้าหมาย: ดึง **แคตตาล็อกเกมจริงจาก OroPlay** ลงฐานข้อมูลของ v2 (ตาราง `game_providers` + `games`)
เพื่อให้หน้า lobby ของ v2 โชว์เกมจริง **โดยที่การเปิดเล่นเกม (launch) ยังเป็น mock ไว้ก่อน** — เป็นก้าวเตรียม cutover จาก v1 เดิมบน VPS

> อ่านภาพรวมโปรเจกต์ก่อนที่ [AGENTS.md](../AGENTS.md) · ประวัติงานที่ [docs/WORKLOG.md](./WORKLOG.md)

---

## 0) ทำไมต้องรันบน VPS (ข้อจำกัดสำคัญ)
- OroPlay **ล็อก IP** ให้ยิงได้เฉพาะ VPS `23.100.88.80` เท่านั้น — Render/เครื่อง dev ยิงไม่ผ่าน (โดน provider ปฏิเสธ)
- ต้องมี `OROPLAY_CLIENT_SECRET` (**ห้าม commit** ลง git — ดึงจาก secret manager / env ของ VPS)
- วิธีเอาเกมจริงลง DB ของ staging: **รัน sync จาก VPS แต่ชี้ `DATABASE_URL` ไปที่ staging DB**

การ sync นี้ **READ-ONLY ต่อ OroPlay** — เรียกแค่ `auth/createtoken`, `vendors/list`, `games/list`
ไม่แตะ launch/deposit/withdraw หรือ endpoint ที่ขยับเงินเลย

---

## 1) เตรียม ENV บน VPS
ตั้งค่าให้ครบ (ดู `.env.example` หัวข้อ "OroPlay live catalog sync"):

```bash
OROPLAY_ENABLED=1
OROPLAY_MODE=transfer
OROPLAY_CATALOG_MODE=production-read-only
OROPLAY_PRODUCTION_READ_ONLY=1
OROPLAY_PRODUCTION_READ_ONLY_ACK=I_ACKNOWLEDGE_PRODUCTION_CATALOG_READ_ONLY
OROPLAY_BASE_URL=https://bs.sxvwlkohlv.com/api/v2
OROPLAY_CLIENT_ID=MAHA289
OROPLAY_CLIENT_SECRET=<ใส่ค่าจริงจาก secret manager — ห้าม commit>

# launch ต้องปิดไว้ (แคตตาล็อก read-only ห้ามเปิด launch)
OROPLAY_LAUNCH_ENABLED=0
OROPLAY_GAME_LAUNCH_ENABLED=0
OROPLAY_PUBLIC_LAUNCH_ENABLED=0

# runtime ต้องเป็น 2 ค่านี้เป๊ะ ไม่งั้น guard จะบล็อก
NODE_ENV=production
APP_ENV=production-read-only-catalog

# ⚠️ สำคัญ: ชี้ไปที่ DB ปลายทางที่ต้องการเติมเกม (เช่น staging)
DATABASE_URL=<staging DB connection string>
```

> ถ้าค่าใดค่าหนึ่งไม่ครบ/ผิด สคริปต์จะขึ้น `DISABLED` พร้อมบอกเหตุผล และ **ไม่เขียน DB** (exit code 1) — ปลอดภัยไว้ก่อน

---

## 2) ขั้นตอนรัน (บน VPS)

### 2.1 เช็คก่อนว่า auth ผ่าน (ไม่บังคับ แต่แนะนำ)
```bash
npm run oroplay:auth:diagnostic
```
ดูว่าตอบ `HTTP_STATUS=200` จาก `/auth/createtoken` (ค่า token/secret ถูก mask ในผลลัพธ์)

### 2.2 DRY-RUN ก่อนเสมอ (ไม่เขียน DB — แค่ดึงมานับ)
```bash
npm run oroplay:catalog:sync:dry
```
จะได้สรุป: จำนวนเกมทั้งหมด, จำนวนค่าย, แยกตาม category — ตรวจว่าตัวเลขสมเหตุสมผล (เทียบ v1 เดิม ~3,393 เกม)
ยืนยันบรรทัด `Target DB` ว่าชี้ไปที่ **DB ที่ต้องการจริง** ก่อนไปขั้นถัดไป

### 2.3 WRITE จริง (upsert ลง DB)
```bash
npm run oroplay:catalog:sync
```
ผลลัพธ์: `created=… updated=… total=… providers=…`

พฤติกรรม upsert (ดู `src/services/gameCatalogSync.service.js`):
- เกมใหม่ → สร้าง status `active` (ถ้า provider แจ้ง maintenance → `maintenance`)
- เกมเดิม → อัปเดตแค่ชื่อ/หมวด/provider **คงสถานะที่ admin ตั้งไว้** (sync ซ้ำจะไม่เผลอเปิดเกมที่ปิดไว้)
- ค่ายไลฟ์/โต๊ะที่ไม่มีเกมย่อย → ใส่ 1 รายการ `<vendorCode>-lobby` (หน้า launch จะขึ้น "coming soon" 409 จนกว่าจะเปิด launch จริง)

รันซ้ำได้ (idempotent) — เอาไว้อัปเดตแคตตาล็อกเป็นระยะ

### ตัวเลือกเสริม
```bash
node src/staging-scripts/oroplayCatalogSync.js --json          # ผลลัพธ์แบบ machine-readable
node src/staging-scripts/oroplayCatalogSync.js --write --json
```

---

## 3) ยืนยันผลหลัง sync
- เปิด lobby v2: `GET /games/catalog` (อ่านจาก DB) ต้องเห็นเกม/ค่ายจริงแล้ว
- หลังบ้าน: `/admin` → ตัวจัดการเกม, หรือ `GET /admin/games` เห็น summary total/active/maintenance
- Launch ยังเป็น mock (ตั้งใจ) — `OROPLAY_GAME_LAUNCH_ENABLED=0` อยู่

---

## 4) ความปลอดภัย / ห้ามทำ
- ❌ ห้าม commit `OROPLAY_CLIENT_SECRET` หรือ `DATABASE_URL` — สคริปต์ mask ค่าเหล่านี้ใน log ให้แล้ว
- ❌ ห้ามเปิด `OROPLAY_GAME_LAUNCH_ENABLED=1` ในขั้นนี้ (แค่ต้องการแคตตาล็อก ไม่ใช่เดินเงินจริง)
- ✅ เปิด launch จริงเป็นงานแยกทีหลัง ผ่าน live-gate approval workflow (`smoke:oroplay-live-gate-*`) บน host ที่ whitelist + secret ถูกต้อง

---

## 5) ไฟล์ที่เกี่ยวข้อง
- CLI: `src/staging-scripts/oroplayCatalogSync.js`
- Service (upsert): `src/services/gameCatalogSync.service.js`
- Adapter (fetch read-only): `src/adapters/game/OroplayCatalogSyncAdapter.js`
- Config guard: `src/adapters/game/OroplayProductionReadOnlyCatalogAdapter.js` (`assertProductionReadOnlyConfiguration`)
- Admin endpoint ที่เทียบเท่า: `POST /admin/games/sync` (`src/controllers/gameCatalog.controller.js`)
