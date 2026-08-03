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
