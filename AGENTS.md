# AGENTS.md — คู่มือสำหรับ AI Agent และนักพัฒนา (อ่านไฟล์นี้ก่อนเริ่มงานเสมอ)

ไฟล์นี้คือ "จุดเริ่มต้น" ของทุกคน/ทุก AI ที่มาทำงานกับ repo นี้
เอกสารอื่นที่ต้องรู้: [GLOSSARY.md](./GLOSSARY.md) (อภิธานชื่อ) · [docs/README.md](./docs/README.md) (สารบัญ docs) · [docs/WORKLOG.md](./docs/WORKLOG.md) (ประวัติงานรายวัน) · [docs/API.md](./docs/API.md)

---

## 🗣️ การสื่อสารกับผู้ใช้ (สำคัญมาก — อ่านก่อน)
เจ้าของโปรเจกต์ทำงานเร็วและบางครั้งอ่านไม่ทัน ให้ยึดกติกานี้เสมอ:

1. **ถ้ามี "คำถาม" ต้องทำให้ชัดเจนและเด่น** — ตั้งเป็นคำถามแยกบรรทัด/หัวข้อ ระบุตัวเลือกให้ชัด อย่าซ่อนคำถามไว้กลางย่อหน้า
2. **ถ้ายังไม่ได้คำตอบ ห้ามเดาแล้วทำต่อ** ในเรื่องที่มีผลต่อทิศทางงาน — ให้รอคำตอบก่อน
3. **ถ้าผู้ใช้ตอบข้อความถัดมาแต่ "ไม่ได้ตอบคำถามที่ค้าง" ให้ถามซ้ำ** (ผู้ใช้อาจอ่านไม่ทัน/รีบ) — ทวนคำถามเดิมสั้น ๆ อีกครั้งอย่างสุภาพ ก่อนไปต่อ
4. ถามทีละคำถาม อย่ายัดหลายคำถามรวมกัน
5. เรื่องที่ต้อง "หยุดถามเสมอ": การตัดสินใจออกแบบ, การลบ/เขียนทับงานเก่า, git ที่เปลี่ยนประวัติ (reset/rebase/force), การ deploy, การแตะ production
6. งานที่ตกลงกันแล้ว → บันทึกลง `docs/WORKLOG.md` (ต่อท้าย ไม่ลบ) ทุกครั้งที่ทำเสร็จรอบหนึ่ง

---

## 1) โปรเจกต์นี้คืออะไร
**PG77 Real Core Backend** — Core API ระบบสมาชิกเว็บเกม/คาสิโน
- Node.js + Express + Prisma (PostgreSQL) + JWT + bcrypt + zod + helmet + cors, JSON API เท่านั้น
- Multi-site บน backend เดียว แยกด้วย header `X-Site-Code` (seed: `PG77`, `SITE2`)
- Provider ภายนอก (เกม/จ่ายเงิน/ธนาคาร/SMS/สลิป OCR) เป็น **mock/sandbox/disabled** ยังไม่ต่อของจริง

## 2) เรื่องชื่อ (naming) — เรียกให้ตรง ดูราย­ละเอียดใน GLOSSARY.md
- **PG77** = ชื่อเทคนิค/`site-code`/ชื่อ DB — **อย่าเปลี่ยน** (ผูกกับ seed + siteResolver)
- **FLING STUKUTO** = แบรนด์ฝั่ง admin (หลังบ้าน)
- **FLING77** = แบรนด์ฝั่ง member หน้าใหม่ (Home Lobby)

## 3) แผนที่ repo (โค้ดอยู่ไหน)
```
src/server.js, src/app.js     จุดเข้าเซิร์ฟเวอร์ + ผูก route + เสิร์ฟ UI static
src/routes/                   นิยาม API endpoint
src/controllers/              รับ request
src/services/                 business logic (wallet, deposit, withdraw, promotion, wheel, ...)
src/middleware/               siteResolver (X-Site-Code), errorHandler, auth
src/adapters/, src/vendor/    ตัวเชื่อม provider
src/game-provider-mock/       จำลอง provider เกม (OroPlay callbacks)
src/game-provider-oroplay/    ต่อ OroPlay จริง (read-only, เปิดเฉพาะ VPS whitelist)
src/*-ui/                     หน้าเว็บ static (admin = FLING STUKUTO, member = PG77 เก่า, fling-home-ui = FLING77 ใหม่)
prisma/schema.prisma, seed.js โมเดล DB + ข้อมูล demo
apps/lucky-wheel-game/        เกมวงล้อ (build แยก)
mobile/bank-sms-android/      แอป Android เก็บ SMS ธนาคาร
fling-home-preview/           prototype หน้า FLING77 + ตัวต่อ V1 API (api.js/api-bind.js)
docs/                         เอกสาร (ดูสารบัญ docs/README.md)
```
Flow ของ request: `route → controller → service → prisma`

## 4) คำสั่งที่ใช้บ่อย
```bash
npm install                 # ติดตั้ง
npm run dev                 # รัน dev (nodemon) — default PORT 4000
npm start                   # รัน production

npm run prisma:validate     # ตรวจ schema
npm run prisma:migrate      # migrate dev (ต้องมี PostgreSQL)
npm run seed                # seed demo (idempotent, mock-only, ห้ามใส่ prod)

# smoke / safety tests (มีเยอะมาก ดู package.json)
npm run test:safety:all         # ชุด safety หลัก (wallet/deposit/withdraw/admin-credit/callback)
npm run test:integration:all    # integration provider (mock)
npm run smoke:money-flow        # เดินเงินครบวงจร
npm run check                   # ตรวจ readiness gate
```
กติกา test: รัน **ชุดเล็กที่ครอบการเปลี่ยนแปลง** ก่อน แล้วค่อยขยายถ้าจำเป็น

## 5) กฎเหล็ก (ห้ามทำ)
- ❌ ห้าม commit ความลับ (DATABASE_URL, JWT_SECRET, APP_SECRET_KEY, provider key/secret, password)
- ❌ ห้าม print/echo ความลับลง log/chat/issue
- ❌ ห้าม migrate หรือ seed ใส่ production — staging ใช้ `npm run db:migrate:staging` (ผ่าน guard) เท่านั้น
- ❌ ห้ามเปลี่ยน git history (reset/rebase/force-push) เว้นแต่ผู้ใช้สั่งชัดเจน
- ❌ ห้าม deploy เป็น static site (เป็น backend ต้องมี Node process)
- ✅ OroPlay live catalog (read-only) เปิดได้เฉพาะ VPS whitelist `23.100.88.80` ที่อื่นใช้ DB catalog + mock launch

## 6) Deployment
- Staging = **Render** (แนะนำ) · backup: Railway / Fly.io / VPS
- ต้องมี PostgreSQL + env (database, auth, CORS, provider)
- provider mode บน staging ต้องเป็น mock/sandbox/disabled

### ⚠️ Git remote — ต้อง push 2 ที่ (GitHub + GitLab)
- **Render ดึงโค้ด deploy จาก GitLab** (`studiokuto-group/fling-stukuto_1`) ไม่ใช่ GitHub
  - เหตุผล: บัญชี GitHub `kitkom83-arch` เคยโดน flag แบบเป็นๆหายๆ → Render clone ไม่ผ่าน เลยย้าย source มา GitLab
- **GitHub** (`kitkom83-arch/FLING-STUKUTO_1`) = remote `origin` เก็บเป็น backup/ประวัติหลัก
- **จบงานทุกรอบให้ push ทั้ง 2 ที่** ไม่งั้น Render จะ deploy โค้ดเก่า:
  ```bash
  git push origin main   # GitHub (backup)
  git push gitlab main   # GitLab → trigger Render auto-deploy
  ```
  (ถ้ายังไม่มี remote gitlab: `git remote add gitlab https://gitlab.com/studiokuto-group/fling-stukuto_1.git`)
- Live staging URL: `https://fling-stukuto-1-zp3o.onrender.com` (health: `/api/health`)

## 7) ก่อนจบงานทุกรอบ
1. รัน test ที่เกี่ยวข้อง
2. เขียนต่อท้าย `docs/WORKLOG.md`: ทำอะไร / แตะไฟล์ไหน / ค้างอะไร
3. commit ด้วยข้อความสื่อความหมาย (เว้นแต่ผู้ใช้ยังไม่ต้องการ)

## 8) 🔄 กู้คืน session (ทำเมื่อเจอ "Failed to restore session" / แชตค้าง)
อาการนี้คือ **ตัวแอปโหลดประวัติแชตเก่าไม่ขึ้น** (history ยาว/ไฟล์ state พัง) — **ไม่เกี่ยวกับโค้ด โค้ดกับ commit ไม่หาย** เพราะอยู่บน git แล้ว

**ทำตามลำดับ:**
1. กด **Retry** ก่อน 1 ครั้ง
2. ถ้าไม่ติด กด **Restart session** แล้ววางประโยคนี้ให้ AI คนใหม่ (จูนติดทันที):
   > อ่าน `AGENTS.md` + `docs/WORKLOG.md` (รอบล่าสุดบนสุด) แล้วสรุปสถานะปัจจุบัน + งานค้าง ก่อนทำต่อ
3. AI ควรอ่าน: `AGENTS.md` (ไฟล์นี้) → `docs/WORKLOG.md` รอบล่าสุด → `git --no-pager log --oneline -10` และ `git status` เพื่อดูว่าค้างตรงไหน

**ลดโอกาสเกิดซ้ำ:**
- commit + push บ่อย ๆ ทุกครั้งที่จบก้อนงาน (session ตายก็ไม่เสียงาน)
- อย่าลากงานยาวมากใน session เดียว — แยก session ต่อ 1 งานใหญ่ เสถียร + ประหยัดกว่า
- จบทุกรอบต้องมี entry ใน WORKLOG (ข้อ 7) → session ใหม่อ่านแล้วต่อได้เลย
