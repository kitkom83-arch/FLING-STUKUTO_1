# สารบัญเอกสาร (docs/)

โฟลเดอร์นี้มีเอกสารจำนวนมาก (200+ ไฟล์) ส่วนใหญ่เป็น runbook/หลักฐานของ OroPlay และ staging
ใช้หน้านี้เป็นจุดเริ่มหาเอกสาร ก่อนเริ่มงานให้อ่าน [../AGENTS.md](../AGENTS.md) และ [../GLOSSARY.md](../GLOSSARY.md) ก่อน

---

## 📌 เอกสารแกนหลัก (เริ่มที่นี่)
- [../AGENTS.md](../AGENTS.md) — คู่มือ AI/นักพัฒนา (อ่านก่อนเสมอ)
- [../GLOSSARY.md](../GLOSSARY.md) — อภิธานชื่อ (PG77 / FLING77 / FLING STUKUTO)
- [WORKLOG.md](./WORKLOG.md) — ประวัติงานรายวัน (append-only)
- [API.md](./API.md) — รายการ API
- [API_MAPPING.md](./API_MAPPING.md) — การแมป API

## 🗂️ จัดกลุ่มตามหัวข้อ (ตาม prefix ของชื่อไฟล์)
| กลุ่ม (prefix) | จำนวนโดยประมาณ | เกี่ยวกับ |
|---|---|---|
| `ORO_*`, `OROPLAY_*` | ~210 | OroPlay provider: callback, catalog read-only, staging route, หลักฐาน/อนุมัติ |
| `STAGING_*` | ~15 | การ deploy/ทดสอบบน staging (Render), rollback, go/no-go, UAT, smoke |
| `ADMIN_*` | ~10 | ฟีเจอร์หลังบ้าน (bank account review, role assignment ฯลฯ) |
| `FINANCIAL_LEDGER_*` | ~9 | บัญชีเดินเงิน: migration plan, backup/restore, reconciliation |
| `DEPOSIT_*`, `PAYMENT_*` | ~6 | เงินฝาก/ช่องทางจ่ายเงิน |
| `WHEEL_*`, `LUCKY_*` | ~5 | เกมวงล้อ / lucky wheel |
| `PROMOTION_*` | ~3 | โปรโมชั่น (รวม admin dry-run) |
| `DISPOSABLE_*`, `SANDBOX_*` | ~7 | staging DB ชั่วคราว / sandbox |
| `MASTER_*`, `PHASE_*`, `PRODUCTION_*`, `MONITORING_*` | เบ็ดเตล็ด | แผนรวม/เฟส/production/monitoring |

> วิธีค้นเร็ว: หาไฟล์ด้วยชื่อ prefix เช่น `OROPLAY_`, `STAGING_`, `FINANCIAL_LEDGER_` แล้วเปิดอ่านหัวไฟล์

## 🚀 เอกสารที่ควรอ่านตามสถานการณ์
- จะ deploy staging → หาไฟล์กลุ่ม `STAGING_DEPLOY*`, `STAGING_RENDER`, `STAGING_DEPLOY_GO_NO_GO`
- จะแตะเรื่องเงิน → กลุ่ม `FINANCIAL_LEDGER_*`
- จะแตะ OroPlay → กลุ่ม `OROPLAY_*` (ระวัง read-only + VPS whitelist)

## 📝 เอกสารที่ยัง "ควรเพิ่ม" (ยังไม่มี)
- `ARCHITECTURE.md` — ภาพรวมสถาปัตยกรรม + request flow
- `SETUP.md` — ติดตั้ง→รัน local ทีละสเต็ป
- `CONTRIBUTING.md` — มาตรฐาน commit/branch/test
- `ENVIRONMENT.md` — อธิบาย env ทุกตัว
- `decisions/` (ADR) — บันทึกเหตุผลการตัดสินใจ
