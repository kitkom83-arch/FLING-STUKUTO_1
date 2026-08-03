# WORKLOG — สมุดบันทึกการทำงาน (APPEND-ONLY / ห้ามลบ)

> กติกา:
> 1. **ต่อท้ายอย่างเดียว ห้ามลบ/ห้ามแก้ของเก่า** — ถ้าเข้าใจผิดภายหลัง ให้เขียน entry ใหม่แก้ไข ไม่ใช่ลบอันเก่า
> 2. entry ใหม่ล่าสุด **อยู่บนสุด** (ใต้หัวข้อนี้) เรียงจากใหม่ → เก่า
> 3. หนึ่งวัน = หนึ่งบล็อก `## YYYY-MM-DD` ถ้าทำหลายรอบให้เพิ่มหัวข้อย่อยเวลา
> 4. เขียนให้คน/AI ที่มาต่อเข้าใจ: **ทำอะไร / ทำไม / แตะไฟล์ไหน / ค้างอะไร / ต้องทำต่ออะไร**
> 5. ห้ามใส่ความลับ (DATABASE_URL, JWT secret, API key, รหัสผ่าน) ลงในไฟล์นี้เด็ดขาด
> 6. โน้ตภาพรวมโปรเจกต์ (ชื่อ/แบรนด์/โครงสร้าง) ดูที่ note กลาง — worklog นี้เก็บเฉพาะ "ทำอะไรวันไหน"

---

## 2026-08-03

### รอบ 4 — merge origin/main (ตาม 286 commits) + push สำเร็จ
**ทำอะไร**
- push รอบ 3 ถูก reject (non-fast-forward, local ตาม origin 286 commits) → เลือกวิธี merge (`git pull origin main --no-rebase`)
- merge เกิด conflict 6 ไฟล์ แก้ครบทุกไฟล์:
  - `src/app.js` — เก็บทั้งสองฝั่ง (ฟังก์ชัน admin-login/fling-home ของเรา + spaAssetCache/PWA ของ origin)
  - `package.json` — รวม script ทั้งสองฝั่ง (`test:safety:oroplay-betting-history` + `test:safety:two-wallet`, และรวมทั้งคู่เข้า `test:safety:all`)
  - `src/controllers/game.controller.js` — เก็บของ origin (บล็อก free-credit game lock + requireActiveProvider)
  - `src/game-provider-oroplay/oroplayProductionTransferClient.js` — เก็บคอมเมนต์ของ origin (แค่ข้อความตัวอย่างต่างกัน)
  - `src/member-portal-ui/app.js` — เก็บของ origin ทั้ง 3 จุด (เพิ่ม field slipDate/slipBaht/slipSatang, checkin channel)
  - `src/member-portal-ui/style.css` — เก็บของ origin (บล็อก Mystery Box + deposit styles + home-v2 fling)
- ตรวจ: ไม่เหลือ conflict marker, `node --check` ผ่านทุกไฟล์ JS, package.json parse ผ่าน
- merge ดึงโค้ดใหม่ที่ต้องใช้ dependency `otplib` (admin two-factor) → รัน `npm install` (เพิ่ม 52 packages)
- smoke-test: start server (PORT 4123) → `/api/health` 200, `/fling-home` 200, `/api/games/catalog` คืน 23 เกม → หน้า fling-home ยังทำงานหลัง merge
- merge commit `fe4940c` แล้ว push ขึ้น origin สำเร็จ (`17b4360..fe4940c`)

**แตะไฟล์:** `src/app.js`, `package.json`, `src/controllers/game.controller.js`, `src/game-provider-oroplay/oroplayProductionTransferClient.js`, `src/member-portal-ui/app.js`, `src/member-portal-ui/style.css`, `package-lock.json` (จาก npm install)

**หมายเหตุ:** origin เป็นสายพัฒนาที่มี PWA (sw.js/manifest), spaAssetCache, admin two-factor (otplib) ซึ่ง local ไม่มี — ตอนนี้รวมกันแล้ว ทั้ง feature ของเรา (fling-home, admin-login) และของ origin อยู่ครบ. ถ้าเครื่องไหน pull ต่อ ต้อง `npm install` เพราะมี dependency ใหม่

**ค้าง / ทำต่อ:** เพิ่มหน้า login เพื่อ set `pg77_member_token`, bind โปรโมชั่นเข้า hero/pills หน้า fling-home, พิจารณา `npm audit fix` (2 vulnerabilities: 1 low/1 high), รวมแบรนด์ให้สอดคล้อง

---

### รอบ 3 — ผูก V1 API เข้ากับหน้า /fling-home จริง + push
**ทำอะไร**
- สร้าง `src/fling-home-ui/api.js` (V1 connector: health/catalog/promotions/wallet/me + launchGame, fallback mock) และ `src/fling-home-ui/api-bind.js` (bind ตรงกับ id ของหน้าจริง: `#gameGrid`, `#balance`, `.user-pill span`, `.brand-name`)
- เสียบ `<script>` ใน `src/fling-home-ui/index.html`: api.js (ก่อน app.js) + api-bind.js (หลัง app.js)
- แก้ปัญหา id ไม่ตรงจากรอบก่อน (bind เดิมเขียนให้ preview `#slotsGrid` ใช้ไม่ได้กับหน้าจริง) → เขียน bind ใหม่ให้ตรงหน้า `/fling-home`
- ทดสอบ: start server (PORT 4123) → `/fling-home` + api.js/app.js/api-bind.js/style.css เสิร์ฟ 200 ทั้งหมด, `/api/health` 200, `/api/games/catalog` คืน 23 เกมจริง → หน้าจริงดึงเกมจาก backend แทน mock ได้
- push commit ทั้งหมดขึ้น origin

**แตะไฟล์:** `src/fling-home-ui/api.js` (ใหม่), `src/fling-home-ui/api-bind.js` (ใหม่), `src/fling-home-ui/index.html`

**หมายเหตุ:** balance + ชื่อสมาชิกจะ bind เฉพาะเมื่อมี token (`pg77_member_token`); guest เห็น catalog/mock ตามปกติ. thumbnail ที่เป็น placeholder (`game-art.svg`) ถูก strip → card ใช้พื้นไล่สี + ชื่อเกมจริง

**ค้าง / ทำต่อ:** เพิ่มหน้า login เพื่อ set token, bind โปรโมชั่นเข้า hero/pills, รวมแบรนด์, จัดการ git diverge (นำ origin 21 / ตาม 286)

---

### รอบ 2 — สร้างเอกสารแกน + commit งานค้าง
**ทำอะไร**
- สร้างเอกสารแกนหลัก: `AGENTS.md` (คู่มือ AI/นักพัฒนา + กติกาการสื่อสาร), `GLOSSARY.md` (อภิธานชื่อ PG77/FLING77/FLING STUKUTO), `docs/README.md` (สารบัญ docs)
- เพิ่มกติกาสำหรับ AI ใน AGENTS.md: ถ้ามีคำถามต้องทำให้ชัด, ยังไม่ตอบห้ามเดาทำต่อ, ถ้าผู้ใช้พิมพ์ข้อความถัดมาแต่ไม่ได้ตอบคำถามค้าง ให้ถามซ้ำ (ผู้ใช้อาจรีบ/อ่านไม่ทัน)
- commit งานที่ค้างก่อนหน้า (fling-home-ui + route + preview API binding) และเอกสารทั้งหมด

**แตะไฟล์:** `AGENTS.md`, `GLOSSARY.md`, `docs/README.md`, `docs/WORKLOG.md`, และ commit ของเดิม `src/app.js`, `src/fling-home-ui/`, `fling-home-preview/api.js`, `fling-home-preview/api-bind.js`

**ค้าง / ทำต่อ:** (เหมือนรอบ 1) ยังต้องผูก api-bind กับ `src/fling-home-ui` จริง (id ไม่ตรง), รวมแบรนด์, จัดการ git diverge

---

### รอบ 1 — ทำความเข้าใจโปรเจกต์ + สร้างระบบโน้ต (คุย/สำรวจ ยังไม่แก้โค้ด backend)
**ทำอะไร**
- สแกนโค้ดทั้ง repo เพื่อทำความเข้าใจโปรเจกต์และตรวจงานค้าง
- สรุป "การเรียกชื่อ" พบว่ามี 3 ชื่อปนกัน: **PG77** (backend/site-code + member เก่า), **FLING STUKUTO** (admin ทั้งหมด), **FLING77** (member หน้าใหม่)
- สรุปฟังก์ชัน backend, แผนที่โฟลเดอร์, deployment (Render staging + VPS 23.100.88.80 สำหรับ OroPlay read-only)
- สร้างไฟล์ worklog นี้ (`docs/WORKLOG.md`) แบบ append-only

**สถานะ git ตอนเริ่มวันนี้ (ยังไม่ commit)**
- modified: `src/app.js` (เพิ่ม route `/fling-home` เสิร์ฟหน้าใหม่)
- untracked: `src/fling-home-ui/` (index.html, app.js, style.css) — หน้า FLING77 Lobby ยังใช้ mock hardcode
- untracked: `fling-home-preview/api.js`, `fling-home-preview/api-bind.js` — ตัวต่อ V1 API (health/catalog/promotions/wallet/me/launch) + fallback mock
- branch `main`: นำ origin/main 18 commits / ตามหลัง 286 commits (ยังไม่ตัดสินใจ sync)

**ค้าง / ต้องทำต่อ**
- [ ] เอา api.js/api-bind.js ไปผูกกับ `src/fling-home-ui` ที่เสิร์ฟจริง — ตอนนี้ id ไม่ตรง (`#slotsGrid`/`#jackpotRail`/`.balance__amt` ใน bind vs `#gameGrid`/`#balance` ในหน้าจริง) และหน้าจริงยังไม่โหลด script api → **ยังไม่เชื่อม API**
- [ ] ตัดสินใจเรื่องรวมแบรนด์ (member=FLING77, admin=FLING STUKUTO, คง site code PG77)
- [ ] ตัดสินใจ git diverge (pull/rebase/reset)
- [ ] อนาคต production: ต่อ provider จริงทีละตัว (game→payment→bank→sms→slip) พร้อม sandbox verify

**หมายเหตุ:** รอบนี้ยังไม่มีการแก้โค้ด backend ใด ๆ นอกจากสร้าง worklog นี้
