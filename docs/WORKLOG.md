# WORKLOG — สมุดบันทึกการทำงาน (APPEND-ONLY / ห้ามลบ)

> กติกา:
> 1. **ต่อท้ายอย่างเดียว ห้ามลบ/ห้ามแก้ของเก่า** — ถ้าเข้าใจผิดภายหลัง ให้เขียน entry ใหม่แก้ไข ไม่ใช่ลบอันเก่า
> 2. entry ใหม่ล่าสุด **อยู่บนสุด** (ใต้หัวข้อนี้) เรียงจากใหม่ → เก่า
> 3. หนึ่งวัน = หนึ่งบล็อก `## YYYY-MM-DD` ถ้าทำหลายรอบให้เพิ่มหัวข้อย่อยเวลา
> 4. เขียนให้คน/AI ที่มาต่อเข้าใจ: **ทำอะไร / ทำไม / แตะไฟล์ไหน / ค้างอะไร / ต้องทำต่ออะไร**
> 5. ห้ามใส่ความลับ (DATABASE_URL, JWT secret, API key, รหัสผ่าน) ลงในไฟล์นี้เด็ดขาด
> 6. โน้ตภาพรวมโปรเจกต์ (ชื่อ/แบรนด์/โครงสร้าง) ดูที่ note กลาง — worklog นี้เก็บเฉพาะ "ทำอะไรวันไหน"

---

## 2026-08-04 (รอบทำสเปคกงล้อ V2 ให้ AI + เตรียมงานมุมมองมือถือ)

**เจ้าของชี้:** popup กงล้อใน fling-home (ตาราง 8 ช่องไฟวิ่งใน extras.js `renderWheel`) **ไม่ใช่วงล้อจริง** — เป็นแค่กริดไฮไลต์ ไม่ใช่วงกลมหมุนได้. เจ้าของจะสร้างวงล้อรุ่นใหม่เอง (ผ่าน AI) เลยขอสเปค

**ทำอะไร:** เขียนสเปค/prompt ให้ AI สร้างวงล้อ V2 ที่เสียบ backend FLING77 ได้ทันที
- ไฟล์ใหม่: [docs/WHEEL_V2_BUILD_SPEC_FOR_AI.md](WHEEL_V2_BUILD_SPEC_FOR_AI.md) — มี API contract ครบ (config/spin request+response จริง), auth (Bearer token + X-Site-Code:FLING77), จุดเสียบ (extras.js renderWheel), acceptance, economy note
- **หัวใจ anti-cheat:** frontend ห้ามเลือกผลเอง — POST /spin body ว่าง → รอ `prizeIndex` จาก backend → หมุนไปหยุดที่ index นั้น
- backend + API พร้อมแล้ว (ทดสอบหมุนจริงผ่าน UI: ปุ่ม "หมุนเลย"→"กำลังหมุน…"→ได้ No reward, เหลือ 94→93) — ต้องแก้แค่ frontend

**ยืนยันเพิ่ม:** มีเกมวงล้อ Phaser เก่าที่ `/member/lucky-wheel` (apps/lucky-wheel-game) หมุนได้จริง ต่อ API เดียวกัน — แต่เจ้าของเลิกใช้ (ผ่าน /member-money-demo เก่า) จะสร้างใหม่

**สาเหตุที่เจ้าของเคยเห็น "กงล้อใช้ไม่ได้":** น่าจะสมัคร member ใหม่ (0 แต้ม) + costType=point (หมุน=10 แต้ม) → กดแล้ว "Not enough points". จริง ๆ API หมุนได้ (ทดสอบ member ที่มีแต้มผ่าน)

**แตะไฟล์:** docs/WHEEL_V2_BUILD_SPEC_FOR_AI.md (ใหม่)

**ค้าง/ต้องทำต่อ:**
- เจ้าของเอาสเปคไปให้ AI สร้างวงล้อ V2 → กลับมาเสียบ extras.js
- **งานถัดไป: จัดระเบียบมุมมองโทรศัพท์ (mobile responsive) ของ fling-home** — เจ้าของสั่งทำต่อ
- ยังค้าง: ตั้งบัญชีธนาคารรับเงิน (เปิดสลิป/PromptPay), OroPlay credential FLING77

## 2026-08-04 (รอบแก้กงล้อหมุนได้จริง + แก้ placeholder HPXUFABET + อธิบาย payment)

**ทำอะไร:** ตามที่เจ้าของฝาก 3 เรื่อง — (1) อธิบาย payment mock (2) แก้กงล้อ FLING77 ให้หมุนได้ (3) แก้ HPXUFABET-PRD ค้าง

**1) payment mock หมายถึงอะไร (อธิบาย ไม่แก้โค้ด):** หน้าฝากมี 5 ช่องทาง เปิดจาก "สวิตช์คนละตัว" ([site.controller.js](src/controllers/site.controller.js#L362)):
- 🧾 **ฝากแนบสลิป** + 📱 **PromptPay QR** = **ไม่ต้องต่อ payment provider** แค่ตั้งบัญชีธนาคารรับเงิน/PromptPay ID ในแอดมิน → เปิดใช้ได้เลย (ลูกค้าโอน แอดมินอนุมัติ)
- ⚡ Omise / 👛 ทรูมันนี่ / 🎁 ซองทรูมันนี่ = **ต้องต่อ gateway จริง** (สมัคร merchant + ตั้ง env `OMISE_MODE/TRUEMONEY_MODE=live` + ผูก key) — นี่คือส่วนที่ "ยัง mock"
- สรุป: "ยังไม่เปิด" ทุกช่อง = ยังไม่ตั้งบัญชีรับเงิน + ยังไม่ต่อ gateway (คนละเรื่องกัน)

**2) กงล้อ FLING77 หมุนได้จริงแล้ว ✅ (root cause + วิธีแก้):**
- **Root cause:** wheel campaign `wheel_main` + 8 รางวัล seed อยู่ที่ `site_pg77` แต่ลูกค้า FLING77 = `site_fling77` (คนละ site) → member เรียก wheel config ด้วย siteId=site_fling77 → `activeCampaign` หา `{id:wheel_main, siteId:site_fling77}` ไม่เจอ → 404 "Wheel campaign not found"
- **สาเหตุลึก:** seed.js บรรทัด 470 `if(site.code!=="PG77")return;` + `id:"wheel_main"` ตายตัว (unique global, `DEFAULT_CAMPAIGN_ID` hardcode) → มี campaign ได้ site เดียว
- **วิธีแก้ (ทางเลือก A ที่เจ้าของเลือก):** ย้าย `wheel_main.siteId` จาก site_pg77 → site_fling77 (UPDATE แถวเดียว, รางวัล 8 ตัวผูก campaignId ตามไปเอง). เจ้าของรันบน VPS: `p.wheelCampaign.update({where:{id:'wheel_main'},data:{siteId:'site_fling77'}})` → AFTER siteId=site_fling77, rewards=8, active
- **ทดสอบจริงผ่าน browser (member 0812481281):** เติม 100 แต้มทดสอบ (`p.user.update points +100` — points อยู่ตาราง User ไม่ใช่ wallet) → หมุน 3 ครั้ง status 201 ได้ No reward/Credit 10/Points 20, **แต้มหักจริง 100→70** (10/ครั้ง), remainingSpins 100→97, **admin `/admin/wheel/spins` เห็น 3 spin ตรงกัน** = end-to-end + frontend↔admin เชื่อมจริง
- **หมายเหตุ economy:** costType=point costAmount=10 → ต้องมีแต้มถึงหมุนได้ (business logic ถูก). ถ้าจะให้ลูกค้าใหม่หมุนฟรีต้องเปลี่ยน costType=free หรือแจกแต้ม — เจ้าของตัดสินใจภายหลัง

**3) HPXUFABET-PRD ที่ header รายการฝาก ✅ (commit `3de96ca`, push 2 remote):**
- เป็น **mock placeholder ค้างเก่า** ใน `createBackofficeMockState().systemName` ([app.js](src/admin-portal-ui/app.js#L850)) — ไม่ใช่ site-code/config จริง (ค่าอื่นทั้งหมดเป็น `FLING STUKUTO.` อยู่แล้ว). บรรทัด 967-969 ก็อป state.systemName ทับ `mockData.ledger.systemName` → header รายการฝากเลยโชว์ HPXUFABET-PRD
- แก้: `HPXUFABET-PRD` → `FLING STUKUTO.` + Telegram mock URL `hpxufabet-prd.local` → `fling77.local` (bot `@fling77_mock_bot`). `node --check` ผ่าน, เหลือ HPXUFABET=0
- **ติด browser cache:** index.html โหลด `app.js?v=3.74.0-flingneo-skin` (version query ตายตัว) → browser cache app.js เก่า ไม่โหลดใหม่แม้ไฟล์ server เปลี่ยน. แก้เพิ่ม (commit `1cee915`): bump `3.74.0`→`3.74.1` ทั้ง app.js + style.css
- ✅ **deploy แล้ว (pull VPS + restart v2) — ยืนยัน live: header รายการฝาก = FLING STUKUTO., hasHPXU=false, app.js?v=3.74.1 โหลดถูก**

**แตะไฟล์:** `src/admin-portal-ui/app.js` (systemName + telegram mock placeholder)

**ค้าง/ต้องทำต่อ:**
- **pull VPS + restart v2** เพื่อให้ commit 3de96ca (HPXUFABET fix) ขึ้น live
- (เสริม) ตั้งบัญชีธนาคารรับเงินในแอดมิน → เปิดช่องฝากแนบสลิป/PromptPay (ใช้ได้โดยไม่ต้องต่อ gateway)
- โครงสร้าง wheel: ถ้าอนาคตต้องมีกงล้อทั้ง PG77+FLING77 พร้อมกัน ต้องแก้ `DEFAULT_CAMPAIGN_ID` ให้ resolve per-site (ตอนนี้ A ย้ายให้ fling77 site เดียวพอ)

## 2026-08-04 (รอบ Phase C สำเร็จ + แก้ 2 บั๊ก + ทดสอบระบบครบ member/admin)

**ทำอะไร:** ปิด cutover v1→v2 บน VPS สำเร็จ, แก้ 2 บั๊กที่เจอตอนทดสอบ, แล้วไล่ทดสอบทั้ง member + admin บน live (`fling77.duckdns.org`) จนยืนยันว่า "ฟังก์ชันพื้นฐาน PG77 ใช้ได้" ตามที่เจ้าของต้องการ

**Phase B/C สำเร็จ (VPS production — เจ้าของลงมือ, agent guide):**
- Phase B: sync เกมจริง **3,393 เกม / 54 ค่าย** เข้า DB `127.0.0.1/pg77_real_core` (launch ยัง mock). top: pragmatic 725, cq9 175, pgsoft 156
- Phase C: v2 (`pg77-api-v2`) รัน healthy **port 4002**, nginx `fling77.duckdns.org`+`maha1.duckdns.org` → v2 (staging/IP คงไว้ 4001 rollback), `pm2 save`. v2 = repo เดียวกับ v1 (ใหม่กว่า 21 commit) + DB เดียวกัน

**2 บั๊กที่แก้ (commit `b2763e4`, pull VPS + `pm2 restart pg77-api-v2` แล้ว):**
1. **Dashboard health-check timing** — `src/admin-portal-ui/app.js`: เพิ่ม `raCheckHealth()` ก่อน `raLoadPage` ใน login handler (password + 2FA). เดิม dashboard โหลดก่อน health check → ขึ้น "โหลดข้อมูลไม่สำเร็จ" ต้องกด Reload. **แก้แล้ว → ทดสอบ login สดผ่าน (dashboard โชว์ member 4 ทันที)**
2. **CSP block inline script** — ย้าย inline `<script>` เป็นไฟล์ external: `src/admin-portal-ui/auth-gate.js` (ใหม่) + `src/fling-home-ui/scroll-bars.js` (ใหม่), แก้ index.html ทั้ง 2 ให้ `<script src=...>`. **ทดสอบแล้ว 0 CSP error**

**ผลทดสอบ live `fling77.duckdns.org` (0 console error ทุกหน้า):**
- **Admin** (`/admin`, login admin): Dashboard (member 4, ยอด/pending ครบ), จัดการสมาชิก (ตารางสมาชิกจริง + ค้นหา/OTP/heatmap), รายการฝาก (filter/ค้นหา/reload), รายงานกงล้อ (DB จริง) — submenu ครบทุกกลุ่ม
- **Member** (`/fling-home`): 
  - ✅ **สมัครสมาชิก END-TO-END จริง** — สมัครเบอร์ทดสอบ `0812481281` → ได้ `pg77_member_token` (auto-login) → **admin เห็นสมาชิกเพิ่มเป็น 5 คนทันที** (แถวบนสุด `081-***-1281` เวลาสมัครตรงกัน) = frontend↔backend↔DB เชื่อมกันจริง
  - ✅ ฝากเงิน: dialog + `/api/site/deposit-config` 200, 5 ช่องทาง (PromptPay/Omise/สลิป/ทรูมันนี่/ซอง) ขึ้น "ยังไม่เปิด" = **ถูกต้อง** (payment provider = mock ตามดีไซน์)
  - ✅ ถอนเงิน: `/api/bank-accounts` + `/api/wallet` 200, ขึ้น "บัญชีกำลังรอแอดมินอนุมัติ" = **logic ถูกต้อง** (กันถอนก่อนอนุมัติบัญชี)
  - ⚠️ กงล้อ: route `/api/member/wheel/config` ทำงาน (ตอบ `"Wheel campaign not found"` 404 = query DB จริง) แต่ **ยังไม่มี wheel campaign ใน DB สำหรับ FLING77** → ต้อง admin สร้าง campaign ก่อน (data setup ไม่ใช่บั๊กโค้ด)

**แตะไฟล์ (repo):** `src/admin-portal-ui/app.js`, `src/admin-portal-ui/auth-gate.js` (ใหม่), `src/admin-portal-ui/index.html`, `src/fling-home-ui/scroll-bars.js` (ใหม่), `src/fling-home-ui/index.html`

**ค้าง/ต้องทำต่อ:**
- **สร้าง wheel campaign FLING77** ในฝั่ง admin (เมนู Lucky Wheel/กงล้อ) เพื่อให้ member หมุนได้จริง
- **จุดสังเกต:** header "รายการฝาก" ฝั่ง admin แสดง `HPXUFABET-PRD` (config/site-code เก่า?) — ตรวจทีหลัง ไม่บล็อก
- **OroPlay credential** (เจ้าของฝาก ไว้วันหลัง): `OROPLAY_CLIENT_ID` MAHA289→FLING77, callback `https://fling77.duckdns.org/api/oroplay`, user ต่อจาก maha289 — ต้องขอ/whitelist IP จาก OroPlay ก่อน
- **Phase D** (เก็บกวาด): v2 นิ่ง 1-2 วันแล้วค่อยปลด v1 (pm2 id 0), cleanup nginx/log — **ยังอย่าลบ v1** (safety net)

## 2026-08-04 (รอบ Phase B — commit เครื่องมือ OroPlay catalog sync ที่ค้าง)

**ทำอะไร:** commit งานค้าง (untracked) ที่เป็นเครื่องมือ Phase B — CLI ดึงแคตตาล็อกเกมจริงจาก OroPlay ลง DB ปลายทาง (`game_providers`+`games`) เพื่อให้ v2 lobby โชว์เกมจริง (launch ยัง mock)

**ทำไม:** ก้าวเตรียม cutover v1→v2 บน VPS — v2 ต้องมีเกมจริงก่อน ไม่งั้นลูกค้าเห็นเกมน้อยลงกว่า v1

**แตะไฟล์:**
- `src/staging-scripts/oroplayCatalogSync.js` (ใหม่) — CLI: dry-run เป็น default (ไม่เขียน DB), `--write` ถึงจะ upsert, `--json` output. Reuse guarded path เดียวกับ `POST /admin/games/sync` (`gameCatalogSync.service` → `OroplayCatalogSyncAdapter`). Mask client id + DB url, ไม่ print secret
- `docs/OROPLAY_CATALOG_SYNC_RUNBOOK.md` (ใหม่) — runbook รันบน VPS (env read-only ครบ, dry-run → verify → --write)
- `package.json` — เพิ่ม scripts `oroplay:catalog:sync:dry` + `oroplay:catalog:sync` (--write) + เพิ่ม `node --check` ไฟล์นี้เข้า `npm run check`

**ทดสอบ (local, ไม่มี DB):**
- `node --check src/staging-scripts/oroplayCatalogSync.js` → **PASS**
- `npm run check` → ไฟล์ sync ผ่าน `node --check`. หมายเหตุ: `memberWheelRoute.test.js` FAIL เป็น **pre-existing** (ต้อง Prisma/DB local — `findUnique` undefined) ยืนยันด้วย git stash package.json เดิมแล้ว fail เหมือนกัน = ไม่เกี่ยวกับงานนี้
- `npm run oroplay:catalog:sync:dry` (นอก VPS) → **DISABLED + exit 1** = fail-closed ถูกต้อง (ไม่ยิง provider, ไม่เขียน DB, secret masked)

**ค้าง/ต้องทำต่อ (RUNBOOK ให้เจ้าของบน VPS — agent ไม่แตะ production):**
- **Phase B (write):** SSH เข้า VPS `23.100.88.80` ตั้ง env OroPlay read-only + `DATABASE_URL`=staging → `oroplay:auth:diagnostic` (200) → `catalog:sync:dry` (นับ) → `catalog:sync` (--write, เกมจริง ~3,393). OroPlay ล็อก IP รันได้เฉพาะ VPS
- **Phase C:** cutover nginx `proxy_pass 4001` (v1) → พอร์ต v2 (เก็บ config v1 rollback); ตั้ง `DATABASE_URL` ให้ v2 รันไม่ crash; verify `/admin` + `/fling-home` + `home-config` 200
- **Phase D:** v2 นิ่งแล้วค่อยปลด pm2 v1 (เฝ้าดูก่อน), cleanup nginx/log, เก็บกวาด docs ฝั่ง repo

## 2026-08-04 (รอบ Q&A — อธิบายสถาปัตยกรรมให้เจ้าของ + ข้อค้นพบ VPS v1 มีเกมจริง)

**เจ้าของถามเพื่อเข้าใจภาพรวม (ตอบเป็นภาษาบ้านๆ) — ไม่มีการแก้โค้ด:**
- **หลังบ้าน (Admin / แบรนด์ FLING STUKUTO):** `/admin`, `/admin-login` (admin/admin staging demo, super_admin), `/admin-hub`, `/admin-home-config`
- **หน้าบ้าน (Member / แบรนด์ FLING77):** `/fling-home`
- **สรุปทิศทางที่เจ้าของเข้าใจตรงกันแล้ว (ยืนยัน):**
  1. หลังบ้าน = **พัฒนาต่อของเดิม** (ไม่สร้างใหม่ — v1/v2 คือ repo เดียวกันคนละเวอร์ชัน)
  2. หน้าบ้าน FLING77 = **ทำใหม่** (หน้าตาใหม่ + admin แก้แบนเนอร์/โลโก้เองได้ ซึ่งของเก่าทำไม่ได้)
  3. **Render = สนามซ้อม** (แก้ได้โดยลูกค้าไม่สะดุด) → ทำเสร็จ **deploy (ก๊อปโค้ด) ขึ้น VPS** → ลูกค้าเห็นที่ `duckdns.org`
  4. ลิงก์ `onrender.com` เป็นแค่ที่ซ้อม จะเลิกใช้ — ลิงก์จริงสุดท้ายคือ `fling77.duckdns.org/admin` + `fling77.duckdns.org/fling-home`

**ข้อค้นพบสำคัญ (จากเจ้าของเปิด VPS จริง 2 หน้า):**
- `fling77.duckdns.org/fling-home` (VPS v1 เก่า) **ทำงานจริง + โชว์เกมจริง 3,393 เกม** (Popiplay 13 เกม ฯลฯ) = ลูกค้าใช้อยู่ตอนนี้
- ยืนยัน v1 เก่า: `GET /api/site/home-config` บน VPS ตอบ **404** (v1 ไม่มีระบบตั้งค่าหน้าแรกแบบ v2 — เนื้อหาแบนเนอร์ "GIVES 1000FS" แก้เองไม่ได้)
- `fling77.duckdns.org/admin` (VPS v1) = หลังบ้าน FLING STUKUTO ที่**ครบแล้ว** (ซีเนีย/OroPlay/สมาชิก/ธนาคาร/รายงาน/ตั้งค่าเว็บไซต์ ฯลฯ)
- **นัยต่อ Phase B (บันทึกใน plan.md แล้ว):** ตอน cutover v2 แทน v1 → **v2 ต้องต่อ OroPlay ให้ได้เกมจริงก่อน** ไม่งั้นลูกค้าเห็นเกมน้อยลง (v2 บน Render ยัง mock). ปลายทาง v2 ได้เปรียบ = เกมจริง + แก้หน้าแรกเองได้

**สถานะ:** ไม่แตะ VPS production. Phase A ครบ (A1/A2/A3). รอเจ้าของสั่งหน้าถัดไป.

---

## 2026-08-04 (รอบ A3 — ตกแต่ง home_config ครบทุกช่องเป็นเทมเพลตตัวอย่าง)

**เจ้าของอนุญาตให้ใส่ตัวอย่างครบทุกช่อง เพื่อให้เห็นว่าแต่ละส่วนคือตรงไหน/ใส่รูปแบบไหน — ทำบน Render (staging):**
- ล็อกอิน admin API ของ Render (`POST /admin/auth/login`, X-Site-Code PG77) → `PUT /admin/activity-configs/home_config` (ผ่าน validate + audit log ปกติ ไม่เขียน DB ตรง)
- เติมครบทุกฟิลด์ที่หน้าลูกค้า `home-editor.js` ใช้จริง:
  - **name**, **slides ×4** (แต่ละสไลด์มีรูปแบนเนอร์ SVG ไล่เฉดสี + tag1/tag2/title/sub/btn/link จริง, ปุ่มลิงก์ไป /register /promotions /rewards /referral)
  - **featuredProvider** = Popiplay
  - **providerLogos ×8** (key ตรง vendorCode: popiplay/pgsoft/pragmatic/jili/joker/habanero/spadegaming/cq9)
  - **pillIcons ×3** (promo/vip/wheel)
  - **socialLinks ×8** (telegram/x/tiktok/facebook/line/discord/instagram/whatsapp — URL ตัวอย่าง เปลี่ยนเป็นของจริงภายหลัง)
  - **promoImages ×3** (ผูกกับ promotion id จริงในระบบ: Welcome/Cashback/Daily First Deposit)
  - **rankingTiers ×5** (Bronze→Diamond)
- ทุกรูปเป็น **inline SVG data-URI** (มีป้ายกำกับบอกขนาด/หน้าที่ เช่น "แบนเนอร์ 900x340", "การ์ดโปร 640x300") — ไม่พึ่งไฟล์ภายนอก, ไม่ต้อง sanitize (controller ปล่อย img ผ่าน, บังคับ http(s) เฉพาะ link)
- **verify:** `/api/site/home-config` คืนครบ (slides 4 มี img ครบ, logos 8, pill 3, social 8, promoImages 3, ranking 5); `/fling-home` + `/admin-home-config` โหลด 200; updatedAt รีเฟรช
- สคริปต์ seed เก็บใน session files (ไม่ commit — มี demo cred), รันซ้ำได้
- **หมายเหตุ:** เป็นข้อมูลตัวอย่างบน Render DB (ไม่ใช่โค้ด repo) — เจ้าของแก้/ลบผ่าน `/admin-home-config` ได้ทุกช่อง

## 2026-08-04 (รอบตรวจ A1 — หน้าลูกค้า /fling-home ต่อ home_config)

**ตรวจ A1 บน Render — ผ่าน ไม่ต้องแก้โค้ด:**
- ยืนยัน pipeline ครบ 2 ทาง: `/admin-home-config` เขียน `home_config` ลง DB จริง (มี 3 สไลด์ + featuredProvider=Popiplay, updatedAt วันนี้) → `/api/site/home-config` คืนครบทุกฟิลด์ (slides/featuredProvider/providerLogos/pillIcons/socialLinks/promoImages/rankingTiers) → `home-editor.js` ฝั่งลูกค้า consume ครบ → `/fling-home` โหลด 200
- ช่องที่ยังว่าง (โลโก้ค่าย/ไอคอน pill/โซเชียล/รูปโปร) = **เนื้อหาที่เจ้าของต้องอัปโหลดเองผ่าน `/admin-home-config`** ไม่ใช่บั๊ก
- กรณีสไลด์ไม่มีรูป (img ว่าง): `.hero-slide` มี `background: linear-gradient(...)` เป็นฐาน → degrade เป็นแบนเนอร์เฉดสี+tag+หัวข้อ+ปุ่ม สวยงาม ไม่พัง
- **สรุป:** โค้ด A1 สมบูรณ์ ไม่มีช่องโหว่ที่ต้องปิด — เหลือแค่งานกรอกเนื้อหา (ดุลพินิจเจ้าของ)

## 2026-08-04 (รอบสำรวจ VPS + Admin โปรโมชั่นต่อ DB)

**สำรวจ VPS `23.100.88.80` (read-only, mask secret) — ไขปริศนา `fling77.duckdns.org`:**
- VPS รัน 3 pm2: `pg77-api` (v1, repo เก่า `FLING-STUKUTO`, พอร์ต **4001**), `pg77-api-v2` (v2, **repo เดียวกับเรา**, crash วนเพราะ `DATABASE_URL` ว่าง), `pg77-oroplay-catalog-readonly` (127.0.0.1:4400, เกมจริง 3,393 เกม — ห้ามแตะ)
- nginx: `fling77.duckdns.org` (+ maha1/staging-api/IP) → ทั้งหมด `proxy_pass 127.0.0.1:4001` = **v1** → เลยไม่มี route home-config (404 ตามที่เจอ)
- v2 ตกรุ่น: HEAD `12d0dc9` (v1.3.13) ส่วน origin/main = `d6641ca` → pull fast-forward ได้
- **แผนยาว** อยู่ใน session plan.md: PHASE A ทำครบบน Render → B ทำ v2 ให้รัน+เป็นปัจจุบัน → C cutover nginx 4001→v2 (เก็บ v1 rollback) → D เก็บกวาด

**Admin โปรโมชั่น (PHASE A2) — ยกระดับ `/admin-hub` ให้ต่อ DB เต็มรูปแบบ:**
- เดิมฟอร์มมีแค่ title/bonusType/bonusValue/minDeposit/turnover/maxWithdraw + toggle → **เพิ่มครบตาม backend**: type, status, maxDeposit, turnoverMethod (credit/overturn), maxWithdrawMultiplier, startAt/endAt, และ metadata (description/image/maxBonus)
- **เพิ่มปุ่มแก้ไข (PUT) + ลบ (DELETE)** ในตาราง + คอลัมน์ ฝากขั้นต่ำ/ช่วงเวลา; modal เดียวใช้ทั้งสร้าง+แก้ไข (prefill จากข้อมูลจริง), แปลง datetime-local ↔ ISO
- กันข้อมูลหาย: ตอนแก้ไข **merge metadata เดิม** (tags/games/brands/conditions ที่ตั้งจากที่อื่นไม่ถูกล้าง)
- validate เทิร์นฝั่ง client (>1 หรือ 0) ให้ตรงกฎ backend

**แตะไฟล์:** `src/admin-hub-ui/{index.html,app.js,style.css}`

**ทดสอบ (มี Postgres local จริง):** boot server พอร์ต 4009 → สร้าง admin ทดสอบชั่วคราวใน DEV DB → รัน CRUD ครบ: login 200 · create 201 (metadata sanitize `<b>` ผ่าน) · edit 200 (bonusValue เปลี่ยน) · toggle 200 · **สร้างเทิร์น x1 ถูก reject 400** · delete 200 (hard-delete) → **ลบ admin ทดสอบ + promo ทดสอบออกหมดแล้ว** · `node --check` ผ่าน

**ค้าง/ต้องทำต่อ:** push 2 remote (GitHub+GitLab) → เห็นผลบน Render · ต่อ PHASE A3 (admin โมดูลถัดไป) หรือเข้า PHASE B (ทำ v2 บน VPS ให้รัน) เมื่อเจ้าของพร้อม

## 2026-08-04 (รอบเย็น) — Admin UI แก้ `home_config` (หน้าแรก FLING77)

**ทำอะไร:**
- สร้างหน้า admin static ใหม่ `src/admin-home-config-ui/` (index.html + style.css + app.js) ให้แอดมิน login แล้วคลิกแก้ layout หน้าแรก FLING77 ได้จริง (เดิมแก้ผ่าน API `/admin/activity-configs/home_config` อย่างเดียว)
- ฟอร์มแก้ได้: `enabled`, `name`, `featuredProvider`, `slides[]` (img/tag1/tag2/title/sub/btn/link, จำกัด 4 สไลด์), `socialLinks` (key→url), และรูป `providerLogos`/`pillIcons`/`promoImages` (อัปโหลดไฟล์ → แปลงเป็น data URL ฝั่ง client, จำกัด 400KB/ไฟล์) — `rankingTiers` ไม่แตะ (แก้ผ่านเมนู ranking แยก)
- Auth ยึดรูปแบบเดิมของ `admin-hub-ui`: `POST /admin/auth/login` → token ใน sessionStorage (`pg77_admin_token`) → ทุก request ใส่ `X-Site-Code: PG77` + `Bearer`; โหลด `GET` / บันทึก `PUT /admin/activity-configs/home_config` body `{ enabled, value }`
- Wire เข้า `src/app.js`: เพิ่ม dir const + send-fn + `app.get` route + `staticGetHead` path `/admin-home-config`
- เพิ่มการ์ดลิงก์ 🏠 “หน้าแรก FLING77” ใน module launcher ของ `src/admin-hub-ui/index.html`

**ทำไม:** งานค้างจาก WORKLOG รอบก่อน — home_config ยังไม่มี dashboard UI ให้แก้ ต้องยิง API เอง

**แตะไฟล์:** `src/admin-home-config-ui/{index.html,style.css,app.js}` (ใหม่), `src/app.js`, `src/admin-hub-ui/index.html`

**ทดสอบ:** `node --check` ผ่าน (app.js + UI app.js) · สตาร์ท server แล้ว `curl` ได้ 200 ทั้ง `/admin-home-config`, `/style.css` (text/css), `/app.js` (application/javascript), และยืนยันการ์ดลิงก์โผล่ใน `/admin-hub` · **ทดสอบ save/load เต็มรูปแบบต้องมี Postgres (staging)** — รอบนี้ยืนยันแค่หน้าเสิร์ฟได้ + syntax ผ่าน

**ค้าง/ต้องทำต่อ:**
- ทดสอบ save/load จริงบน staging ที่มี DB (กด login → แก้ → บันทึก → รีเฟรชหน้า member FLING77 ดูว่า layout เปลี่ยน)
- (ถ้าจะเนียนขึ้น) เพิ่มปุ่มดู history/rollback ของ home_config (มี endpoint `/history` + `/rollback` อยู่แล้ว)

**อัปเดต (deploy+login):** push ครบ 2 remote (`8b0ebad`), Render deploy สำเร็จ, `/api/health` = `databaseConnected: true` (env staging, provider mock/disabled ครบ). แต่ login `/admin-home-config` ด้วย `admin` เจอ **"Invalid admin credentials"** → แปลว่า **staging DB migrate แล้วแต่ยังไม่ได้ seed** (ไม่มีแถว admin) หรือรหัสไม่ตรง.
  - **รหัสแอดมินไม่ได้ fix ในโค้ด** — มาจาก env ตอน seed. `prisma/seed.js` สร้าง admin `username: "admin"`, password = `LOCAL_ADMIN_PASSWORD` หรือ `STAGING_DEMO_ADMIN_PASSWORD` (เก็บแค่ bcrypt hash, ไม่ print).
  - **วิธีแก้ (เจ้าของรันใน Render Shell):** (1) migrate ถ้ายัง: `npm run db:migrate:staging` (ต้องมี `STAGING_DB_CONFIRMED=1`) (2) seed: ตั้ง `STAGING_DEMO_ADMIN_PASSWORD` + `STAGING_DEMO_MEMBER_PASSWORD` แล้ว `npm run seed` → login `admin` / `<STAGING_DEMO_ADMIN_PASSWORD>`.
  - หมายเหตุ: `npm run staging:seed-demo` เป็นคนละตัว — สร้าง admin ที่ username เป็น **email** (`STAGING_DEMO_ADMIN_EMAIL`) ไม่ใช่ `admin` (ฟอร์ม login เติม `admin` ให้ → ใช้ path `npm run seed`).

**อัปเดต #2 (blocker จริง + fix):** เจ้าของส่งรูป Render มา → service อยู่ **แผน Free** ซึ่ง **ไม่มี Shell/One-Off Jobs** (Free ไม่รองรับ SSH) → รัน seed บน Render ไม่ได้ ต้อง seed จากเครื่อง local ยิงเข้า Supabase แทน. **แต่เจอ blocker ที่ 2:** `prisma/seed.js` → `assertSafeDatabaseTarget()` บล็อก host generic ของ Supabase (ไม่มี staging marker) และ **ยังไม่มี opt-in `STAGING_DB_CONFIRMED`** เหมือนที่รอบ #2 แก้ให้ `dbSafetyGuard.js` (คนละ guard) → `npm run seed` จะเด้ง "Seed blocked" ทันที.
  - **FIX:** เพิ่ม `isStagingDbConfirmed()` ใน `prisma/seed.js` + เงื่อนไข `&& !isStagingDbConfirmed()` (marker-only override, production markers ยังบล็อกเสมอ เพราะ check prod อยู่ก่อนหน้า). ทดสอบ 3 เคสผ่าน: supabase+flag=PASS, supabase ไม่มี flag=BLOCK, prod+flag=BLOCK. **แตะไฟล์:** `prisma/seed.js`.
  - **วิธี seed จาก local (เจ้าของทำ):** สร้างไฟล์ `.env` ที่ repo root (gitignored) ใส่ `DATABASE_URL`=Supabase session pooler (พอร์ต 5432), `APP_ENV=staging`, `STAGING_DB_CONFIRMED=1`, `STAGING_DEMO_ADMIN_PASSWORD=<รหัส>`, `STAGING_DEMO_MEMBER_PASSWORD=<รหัส>` แล้วรัน `npm run seed` → login `admin` / `<STAGING_DEMO_ADMIN_PASSWORD>`. (seed.js โหลด dotenv เอง; tables มีอยู่แล้วเพราะ login เด้ง "Invalid credentials" ไม่ใช่ 500 = migrate ทำแล้ว)

**อัปเดต #3 (seed สำเร็จ — ปิดงาน login):** เจ้าของกรอกค่าใน `.env.staging.local` (gitignored: DATABASE_URL Supabase พอร์ต 5432 + STAGING_DB_CONFIRMED=1 + APP_ENV=staging + รหัส 2 ตัว). รันจากเครื่อง local (โหลด env จากไฟล์นั้นเข้า process แล้วสั่งตรง):
  - `npx prisma migrate deploy` → สมมติฐาน #2 ที่ว่า "migrate ทำแล้ว" **ผิด** — DB ว่างเปล่า (error `public.admins does not exist`). deploy สำเร็จ ครบ **38 migrations** บน Supabase.
  - `node prisma/seed.js` (โหลด env จาก `.env.staging.local`) → **Seed completed** สร้าง admin username `admin` role `super_admin`.
  - **Verify end-to-end:** POST `https://fling-stukuto-1-zp3o.onrender.com/admin/auth/login` (X-Site-Code PG77, admin/<รหัส>) → **HTTP 200 `success:true`** มี `data.token`, admin.username=`admin`, role=`super_admin`. ฝั่ง UI `src/admin-home-config-ui/app.js:49` อ่าน `p.data.token` ตรง field → login ผ่านชัวร์.
  - **สรุป:** เจ้าของเข้า `/admin-home-config` ด้วย `admin` / `<STAGING_DEMO_ADMIN_PASSWORD>` ได้แล้ว. **แตะไฟล์:** `.gitignore` (เพิ่ม `.env.local`, `.env.*.local` กันไฟล์ลับหลุด). `.env.staging.local` เป็น local-only ไม่ commit.

**อัปเดต #4 (ยืนยันเส้นทาง admin → FLING77 + เชื่อมสไลด์ชุดแรก):** ตรวจว่า admin home_config เชื่อมกับหน้า member FLING77 (`/fling-home`) จริงไหม:
  - **การเชื่อมต่อ:** `/fling-home` (เสิร์ฟจาก `src/fling-home-ui`) → `home-editor.js:syncFromServer()` (บรรทัด 110) ดึง public endpoint **`GET /api/site/home-config`** (route `src/routes/index.js:58` → `siteController.homeConfig`) ตอนโหลด → ถ้ามี slide ≥ 1 เขียนทับ STATE + localStorage แล้วเรียก `renderHero()` (บรรทัด 757-759) วาดใหม่ทันที. **เงื่อนไข:** ต้องมีอย่างน้อย 1 สไลด์ ไม่งั้น (บรรทัด 119) ไม่ sync กลับไปใช้ default.
  - **เชื่อมสไลด์ชุดแรกให้แล้ว:** PUT `/admin/activity-configs/home_config` (auth admin) เซ็ต slides[0] = ข้อความไทย (tag1 "โบนัสต้อนรับ", tag2 "FLING77", title "สมัครใหม่รับโบนัส 100%", sub, btn "สมัครเลย"). ยืนยันผ่าน public endpoint: enabled=true, slides=1, title ตรง. หน้า FLING77 รีเฟรชแล้วขึ้นสไลด์ใหม่.
  - **ยังไม่ได้ใส่:** รูปแบนเนอร์/โลโก้ค่าย/โซเชียล (เจ้าของเติมผ่านหน้า admin ได้ · รูปเก็บเป็น data URL ≤400KB).
  - **เพิ่มสไลด์ครบชุด 3 อัน (หมุนอัตโนมัติ):** #1 โบนัสต้อนรับ "สมัครใหม่รับโบนัส 100%", #2 คืนยอดเสีย "รับเครดิตคืนสูงสุด 10%", #3 สมาชิก VIP "ยิ่งเล่นยิ่งได้ อัปเลเวล VIP" — บันทึกผ่าน PUT API, ยืนยัน public endpoint slides=3. ปุ่มยังไม่ผูกลิงก์ (เจ้าของใส่ "ลิงก์ปุ่ม" เองได้). รูปแบนเนอร์ยังว่าง (hero ใช้ gradient fallback).

## 2026-08-04 (รอบบ่าย) — สเต็ป 2: ยก FLING77 home layout ขึ้น backend (config-driven)

**ทำอะไร:**
- เพิ่ม activityConfig key ใหม่ `home_config` (DEFAULTS ใน `activityConfig.service.js`) = โครง layout หน้าแรก FLING77: hero slides, featuredProvider, providerLogos, pillIcons, socialLinks, promoImages, rankingTiers
- อนุญาต key นี้ให้ admin แก้ได้ผ่าน `ALLOWED_KEYS` (`activityConfig.controller.js`)
- เพิ่ม public endpoint `GET /site/home-config` (`routes/index.js` + `siteController.homeConfig` ใน `site.controller.js`) — sanitize + safeUrl + จำกัด 4 slides, source of truth ให้ member
- ต่อฝั่ง member `home-editor.js`: เพิ่ม `apiBase()`, `normalizeConfig()`, `syncFromServer()` และ **wire เข้า `boot()`** — วาดจาก localStorage cache ก่อน แล้ว sync `/site/home-config` เบื้องหลัง ได้ layout ใหม่ค่อยวาด hero/providers/pills/socials ซ้ำ (ยกเว้นตอน editing จะไม่ทับ)

**ทำไม:** เดิม home-editor เก็บ layout ไว้แค่ localStorage ในเครื่อง คนอื่นเปิดไม่เห็น → ยกขึ้น backend เป็น source of truth แก้จาก admin ได้ ทุกเครื่องเห็นตรงกัน

**แตะไฟล์:** `src/services/activityConfig.service.js`, `src/controllers/activityConfig.controller.js`, `src/controllers/site.controller.js`, `src/routes/index.js`, `src/fling-home-ui/home-editor.js`

**สถานะ:** โค้ดครบ ผ่าน `node --check` ทุกไฟล์ · syncFromServer wire เข้า boot แล้ว (จุดที่ session ก่อนหน้าค้างค้างไว้)

**ค้าง/ต้องทำต่อ:**
- ยังไม่มี admin dashboard UI สำหรับแก้ `home_config` (ตอนนี้แก้ได้ผ่าน API `/admin/activity-configs/home_config` เท่านั้น)
- ทดสอบจริงต้องมี Postgres (smoke ต้องรันบน staging/local ที่มี DB)

## 2026-08-04 (รอบบ่าย #2) — ต่อ Supabase Postgres เป็น staging DB

**บริบท:** เจ้าของเลือกใช้ **Supabase** (project `pg77_staging`, region ap-south-1 Mumbai, Project ID `gbhhayefspyytfiwgchp`) เป็น staging DB แทน Render Postgres (Supabase อยู่ถาวร ไม่หมดอายุ 90 วันเหมือน Render free)

**เจอ 2 blocker + วิธีแก้:**
1. **พอร์ต pooler** — ต้องใช้ *session pooler* พอร์ต `5432` (ไม่ใช่ `6543 ?pgbouncer=true` transaction pooler) เพราะ 6543 รัน Prisma migration ไม่ได้ · แอปเป็น Node server ตัวเดียว ใช้ 5432 ได้ทั้ง runtime+migrate → `DATABASE_URL=postgresql://postgres.<ref>:<pw>@aws-1-ap-south-1.pooler.supabase.com:5432/postgres`
2. **dbSafetyGuard บล็อก** — guard บังคับให้ URL มี staging marker ใน host/db/user แต่ Supabase generic หมด (`pooler.supabase.com`/db `postgres`/user `postgres.<ref>`) → **แก้ guard** เพิ่ม opt-in `STAGING_DB_CONFIRMED=1` (marker-only override, **ยังบล็อก production markers เหมือนเดิม**)

**แตะไฟล์:** `src/db-safety-tests/dbSafetyGuard.js` — เพิ่ม `isStagingDbConfirmed()` + เงื่อนไข override · ทดสอบ 3 เคส (supabase+flag=pass, supabase ไม่มี flag=block, prod+flag=block) ผ่านหมด

**Render env ที่เจ้าของต้องตั้ง:** `DATABASE_URL` (พอร์ต 5432) + เพิ่ม `STAGING_DB_CONFIRMED=1` (APP_ENV=staging + provider modes mock/disabled มีอยู่แล้ว)

**ค้าง/ต้องทำต่อ:**
- เจ้าของตั้ง env บน Render แล้ว Save+deploy → รัน `npm run db:migrate:staging` ใน Render Shell → ตรวจ `/api/health` ให้ `databaseConnected: true`
- (แนะนำ) reset รหัส Supabase หลังใช้เสร็จ เพราะรหัสเคยโผล่ในสกรีนช็อต

---

## 2026-08-04 — Deploy FLING77 ขึ้น Render staging สำเร็จ (ผ่าน GitLab)

**ทำอะไร (ตามที่เจ้าของสั่ง):**
- ยก config-driven FLING77 (commit `bcae03d`) ขึ้น **Render staging** เป็น Web Service (Node, Free, region Singapore)
- ตั้งค่า: Build `npm ci && npx prisma generate`, Start `npm start`, Health `/api/health`, Auto-Deploy On Commit
- Env บน Render: `NODE_ENV=staging`, `APP_ENV=staging`, provider modes = mock/mock/mock/disabled/disabled (ยังไม่ต่อ DB)

**ทำไม / ปัญหาที่เจอ:**
- deploy รอบแรกผูก GitHub → **clone ไม่ผ่าน** (`could not read Username` / `Unable to clone`)
- ต้นเหตุ: บัญชี GitHub `kitkom83-arch` โดน GitHub **flag แบบเป็นๆหายๆ** ("This account is flagged, cannot authorize a third party application") → Render เข้า repo ไม่ได้ + repo ถูกซ่อนจากคนนอก
- แก้: **ย้าย source ไป GitLab** — push local main (fast-forward, ไม่ force) ขึ้น `studiokuto-group/fling-stukuto_1` แล้วสร้าง Web Service ใหม่ดึงจาก GitLab แทน

**ผลลัพธ์:**
- ✅ Service LIVE: `https://fling-stukuto-1-zp3o.onrender.com`
- ✅ `/api/health` = HTTP 200, `nodeEnv/appEnv=staging`, provider mock/disabled ครบ
- ⏳ `databaseConnected: false` — ยังไม่ได้สร้าง Postgres (งานต่อไป)

**แตะไฟล์:**
- `AGENTS.md` §6 — เพิ่มโน้ต "ต้อง push 2 ที่ (GitHub origin + GitLab gitlab)" เพราะ Render deploy จาก GitLab
- เพิ่ม git remote `gitlab` ในเครื่อง (local config เท่านั้น)

**ค้าง/ต้องทำต่อ:**
- สร้าง Render **PostgreSQL** → ใส่ `DATABASE_URL` (Render env) → รัน migration แบบ guarded → `databaseConnected` เป็น true
- ลบ Render service เก่า (ตัวผูก GitHub ที่ deploy fail) กันสับสน
- สเต็ป 2: ยก editor config → backend + admin dashboard

---

## 2025 — FLING77 สเต็ป 1 (รอบ 18c): แถบหัว/ล่างยาวยึดบน-ล่าง + เก็บ scrollbar

**ทำอะไร (ตามที่เจ้าของสั่ง):**
- เอา scrollbar ไซด์บาร์/ข่าวที่ขึ้นมารอบก่อนออก (ไม่สวย) — ถอด `position:sticky/overflow-y:auto` ออกจาก `.sidebar,.news`
- กรอบการ์ดสถานะ: เอาสีส้ม-ทองออก เปลี่ยนเป็นขาวจาง `rgba(255,255,255,.14)` + เงาเบา
- รวม **ส่วนหัวเป็นแถบเดียวยาวเต็มกว้าง ยึดบน** (`<header class="app-header">` sticky top): โลโก้ FLING77 + ยอดเงิน/ฝาก/ถอน + ค้นหา + โปรไฟล์ + "ข่าวสาร & ประกาศ/ดูทั้งหมด" (ย้าย DOM node เดิมมา คง id/class เดิม)
- เพิ่ม **แถบล่างยาวเต็มกว้าง ยึดล่าง** (`<footer class="app-footer">` sticky bottom): เฉพาะ 8 ไอคอนแพลตฟอร์ม (ย้าย `#socials` ออกจากไซด์บาร์มาไว้ล่าง ไอคอนใหญ่ขึ้น 34px)
- ปุ่ม/ห้องแชท คงสูตรอยู่ในกรอบ 1440px เหมือนเดิม

**แตะไฟล์:**
- `src/fling-home-ui/index.html` — ย้าย brand+wallet+search+profile+news-head → `.app-header`; ย้าย socials → `.app-footer`; ลบ `.topbar` เดิมออกจาก content; ลบ news-head ออกจาก `.news`; bump `style.css?v=8→v9`
- `src/fling-home-ui/style.css` — แทนบล็อกรอบ 18b ด้วยรอบ 18c: ถอด sticky/scrollbar sidebar, กรอบสถานะขาวจาง, เพิ่มสไตล์ `.app-header/.app-footer` + responsive
- `src/fling-home-ui/login.js` — แก้ selector `.topbar .wallet` → `.app-header .wallet` (เพราะย้าย wallet ขึ้นหัว)

**ตรวจแล้ว:** `node --check login.js` ผ่าน; preview 4321 เสิร์ฟ index มี app-header/app-footer/v9, topbar เก่าหาย; JS อื่น (status-card หา `.sidebar`, sidebar-menu หา `.socials` แบบ fallback, home-editor `wireSocials` หา `.socials`) ยังทำงานได้เพราะคง class/id เดิม

**เพิ่มเติม (ตามที่สั่งต่อ):** แถบบน-ล่าง "จางพื้นตอนเลื่อน พอหยุดเข้มคืน" — เพิ่ม `.is-scrolling` (`background rgba(14,16,22,.5)` + `transition .3s`) บน `.app-header/.app-footer` + สคริปต์ inline ท้าย index ฟัง `scroll` (debounce 220ms) จางเฉพาะพื้นแถบ ไอคอน/ตัวอักษรคงชัด; bump `style.css?v=9→v10`

**สถานะ:** เจ้าของรีวิว preview ผ่าน สั่ง commit + deploy แล้ว → commit เข้าสาขา main; สเต็ป 2 (ยก config → backend + admin dashboard) เป็นงานต่อไป

## 2025-02 — FLING77 Home รอบ 18b (ปรับตาม feedback: sticky บน-ล่าง / socials แถวเดียว / กรอบสถานะ / แชทในกรอบ)

**ทำอะไร (4 จุด, CSS ล้วน):**
1. **ปุ่ม/ห้องแชทอยู่ในกรอบ**: เดิม `position:fixed; right:22px` = ติดขอบจอกว้าง หลุดนอกกรอบ layout (max 1440px). แก้เป็น `right:max(22px, calc(50vw - 698px))` → ปุ่ม+panel ยึด 22px ในขอบขวาของกรอบ 1440 เสมอ (จอแคบ fallback 22/14px).
2. **หัว+ล่างยึดตลอด**: ทำ `.sidebar` และ `.news` เป็น `position:sticky; top:8px; align-self:start; max-height:calc(100vh-24px); overflow-y:auto` → เลื่อน content กลาง แล้ว sidebar (แบรนด์บนสุด + socials ล่างสุด) และ news ค้างเห็นตลอด. (topbar sticky เดิมยังอยู่)
3. **socials แถวเดียว**: `flex-wrap:nowrap; justify-content:space-between; gap:3px`, ไอคอน 21×21 (svg 12) → 8 ไอคอนพอดี sidebar 220/240px ไม่ตก 2 แถว.
4. **กรอบการ์ดสถานะเด่นขึ้น**: `border:1px solid rgba(245,179,1,.32)` (ทองจาง) + เงา → โดดกว่าเดิม.

**แตะไฟล์:** `src/fling-home-ui/style.css` (บล็อก "รอบ 18b" ท้ายไฟล์ override ของเดิม), `index.html` (style.css v7→v8).

**ตรวจแล้ว:** preview 4321 เสิร์ฟ css v8 + บล็อกใหม่ครบ · คำนวณ 8 ไอคอน (21px+gap3=189px ≤ content 192px ที่ sidebar 220px) พอดีแถวเดียว.

**ค้าง/ต่อไป:** เหมือนรอบ 18 (สเต็ป 2 = ยก config → backend + admin). ยังไม่ commit รอเจ้าของรีวิว.

---

## 2025-02 — FLING77 Home รอบ 18 (สเต็ป 1: 7 ข้อ config-driven + editor ซ่อน ?edit=1)

**ทำอะไร (ตาม feedback เจ้าของ 7 ข้อ):** วางโครงแบบ **config-driven** ตั้งแต่ต้น — ทุก section อ่าน/เขียน config ผ่าน `window.PG77_HOME` (เก็บ localStorage `fling77_home_v1`) เพื่อสเต็ป 2 แค่สลับที่เก็บค่าไป backend ไม่ต้องรื้อ UI.
1. **โปรโมชั่นอัพโหลดรูปได้** (โหมดแก้ไข): คลิกกรอบรูปในการ์ดโปร → เลือกไฟล์ → ย่อขนาด → เก็บ `promoImages{id:dataURL}` → render ทันที. (`promotions.js`)
2. **แรงกิ้งแก้ไอคอน/ชื่อ/ค่าพลัง**: โหมดแก้ไขมีปุ่ม ✏️ ต่อ tier → prompt ชื่อ/ไอคอน/Power → merge override `rankingTiers[]` ทับข้อมูล API. (`ranking.js`)
3. **ตัวแก้ไขซ่อนจากลูกค้า**: ปุ่ม 🎨 โผล่เฉพาะเปิดด้วย `?edit=1` (เก็บ sessionStorage ต่อแท็บ), `?edit=0` ล้าง. ลูกค้าเข้าปกติไม่เห็นเลย. (`home-editor.js` — `editAccessAllowed()`)
4. **socials ท้าย 8 ไอคอน** (Telegram/X/TikTok/Facebook/Line/Discord/IG/WhatsApp) + ฝังลิงก์แก้ในโหมดแก้ไข เก็บ `socialLinks{}`. (`index.html` + `home-editor.js` wireSocials/renderSocials)
5. **topbar sticky**: ยึดแถบบน เลื่อนหน้าแล้วขยับตาม (`position:sticky`). (`style.css`)
6. **การ์ดสถานะลูกค้า**: เงินสด/แต้ม/เงินหลังหักโบนัส/โปรที่ใช้อยู่/ยอดเทิร์นก่อนถอน — วางใต้ pills ดัน CASINO ลง. member ดึงจริง (`/wallet/turnover` + wallet + `/member/points`), guest = demo. (`status-card.js` ใหม่)
7. **เมนูขอบปุ่มใสๆ ทันสมัย**, active = แถบเข้ม + ขีดทองซ้าย. (`style.css`)

**แตะไฟล์:** `src/fling-home-ui/` → home-editor.js (edit gate + PG77_HOME API + socials + STATE: socialLinks/promoImages/rankingTiers, v4), status-card.js (**ใหม่**, v1), promotions.js (อัพโหลดรูปโปร, v3), ranking.js (merge/edit tiers, v2), index.html (socials 8, mount status card, bump versions, style v7), style.css (topbar sticky/menu glass/status-card/socials).

**ตรวจแล้ว:** `node --check` ผ่านทุกไฟล์ (ranking/promotions/status-card/home-editor) · preview 4321 เสิร์ฟ index 200 + asset ทุกตัว 200 · `?edit=1` แสดง 🎨, โหลดปกติซ่อน.

**ค้าง/ต่อไป (สเต็ป 2):** ยก config จาก localStorage → backend (ตาราง/API `site-settings` ผูก `X-Site-Code`) + หน้าใน admin dashboard. เพราะ UI เป็น config-driven แล้ว สเต็ป 2 = สลับที่เก็บค่าอย่างเดียว ไม่ซ้ำ/ไม่รื้อ. ยังไม่ commit (รอเจ้าของรีวิว preview).

---

## 2025-02 — FLING77 Home รอบ 17 (UX: pills/promo/wheel/tournament/chat)

**ทำอะไร (ตาม feedback เจ้าของ):**
1. **รวม promo-pills กับเมนู + เปลี่ยนชื่อ**: pill "Lottery" 🎟️ → "กงล้อ" 🎡. wire pills: blue=Promotions (เดิม), gold=VIP Club→feature `ranking`, purple=กงล้อ→feature `wheel`. เมนูซ้าย "โปรโมชั่น" (data-action=promo) เปิด panel เดียวกับ pill.
2. **3 pills อัพโหลดไอคอนได้**: ในโหมดแก้ไข (🎨) คลิก pill = อัพโหลดรูปไอคอน เก็บ localStorage (`pillIcons`).
3. **ตัวอย่างเมื่อ site ยังไม่มีข้อมูล (demo fallback — ไม่กระทบของจริง)**:
   - `promotions.js`: ถ้า API ว่าง → โชว์ 4 โปรตัวอย่าง (welcome/daily/cashback/freespin). ปุ่มรับของ demo แสดง toast ไม่ยิง API.
   - `tournament.js`: ถ้า API ว่าง → 2 ทัวร์นาเมนต์ตัวอย่าง (แข่งสล็อต/ยิงปลา) พร้อม leaderboard.
   - `extras.js` (กงล้อ): ถ้ายังไม่ตั้งรางวัล → กงล้อ 6 ช่องตัวอย่าง หมุนได้แบบ local (ไม่ยิง API).
4. **Provider rail ขยับตามหมวด**: คลิกแท็บ/เมนูหมวด (สล็อต/คาสิโนสด/ยิงปลา/...) → ค่ายที่ `data-prov` ขึ้นต้นด้วย prefix หมวด (slot-/casino-/fishing-/...) เลื่อนมาเป็นหัวแถว, "ทั้งหมด" คืนลำดับเดิม.
5. **ย้ายแชทเป็นปุ่มลอยมุมขวาล่าง (แบบ aftership)**: เอา 💬 ออกจาก topbar → ปุ่มกลมส้มลอย + panel แชท (quick reply demo).

**แตะไฟล์:** `src/fling-home-ui/` → index.html (pills/versions/ลบ 💬 topbar, style v6, extras/promotions v2, tournament v2, home-editor v3), home-editor.js (pillIcons + wirePills + reorderProvidersByCat + buildChat), promotions.js (DEMO_PROMOS), tournament.js (DEMO_TOURNAMENTS), extras.js (DEMO_WHEEL + demoSpin), style.css (+chat/pill CSS).

**ตรวจแล้ว:** `node --check` ผ่านทุกไฟล์ · preview 4321 เสิร์ฟล่าสุด (home-editor v3/style v6/กงล้อ).

**ค้าง/ต่อไป:** เจ้าของรีวิว preview → commit + push + deploy VPS (release.ps1 bump patch + ssh เจ้าของพิมพ์รหัสเอง). localStorage-first ยังไม่แตะ backend.

---

## 2025 — FLING77 Home รอบ 16 (ปรับ UX: search ขึ้น topbar + ปุ่มลูกศรเรืองแสง)
- **ทำอะไร:** feedback ต่อจากรอบ 15 (hero slider/เกมแนะนำ/โลโก้ค่าย)
 1. ย้ายช่องค้นหา `input.search` จาก `.filters` → ขึ้นไปบน `.topbar` `.topbar-right` (placeholder "ค้นหาเกม / ค่าย...")
 2. เอาปุ่มแว่นขยาย `button.icon-btn[aria-label="search"]` ออก (lobby-filter.js มี null-guard แล้ว ไม่พัง)
 3. เอา scrollbar ของเกมแนะนำ (`.featured-rail`) + โลโก้ค่าย (`.provider-rail`) ออก → ใส่ปุ่มลูกศร ‹ › เรืองแสงใส (glass + gold glow) กดเลื่อนซ้าย/ขวาแทน; ซ่อนปุ่มอัตโนมัติเมื่อสุดทาง
- **แตะไฟล์:**
 - `src/fling-home-ui/index.html` — ย้าย search, ลบแว่น, ครอบ 2 rail ด้วย `.rail-wrap` + ปุ่ม `.rail-arrow`, bump style v5 / home-editor v2
 - `src/fling-home-ui/style.css` — ซ่อน scrollbar (`scrollbar-width:none` + `::-webkit-scrollbar{display:none}`), สไตล์ `.rail-arrow` เรืองแสง, สไตล์ `.search` บน topbar
 - `src/fling-home-ui/home-editor.js` — เพิ่ม `wireRailArrows/updateArrow/eachRail`, เรียก `updateAllArrows` หลัง render + boot
- **verify:** `node --check` ผ่านทั้ง home-editor.js + app.js
- **ค้าง:** ยังไม่ได้ commit (รอเจ้าของสั่ง) — งานรอบ 15+16 ยัง uncommitted. เจ้าของ preview ผ่านเบราว์เซอร์เอง (ต้อง Ctrl+F5 เพราะ bump version)

## 2026-08-04 — รอบ 15: /fling-home ส่วนหัวเป็นสไลด์ + เกมแนะนำ(Popiplay) + แถวโลโก้ค่าย (แก้ไข/อัพโหลดได้ · localStorage)
**ทำอะไร:** ปรับหน้า /fling-home ตามที่เจ้าของสั่ง 3 ส่วน (เจ้าของเลือกเก็บใน localStorage ก่อน ไม่แตะ backend)
- **ส่วนหัว (hero):** รวม hero-text+hero-art เดิม 2 ส่วน → เป็นสไลด์แบนเนอร์ 1 เดียว รองรับ 1–4 สไลด์
  (เพิ่ม/ลบสไลด์, dots/nav, auto-rotate 6s). แต่ละสไลด์ **อัพโหลดรูปพื้นหลังได้** (resize→dataURL),
  ข้อความ (tags/หัวข้อ/คำอธิบาย/ปุ่ม) ลอยบนรูป **แก้ inline** (contenteditable) + **ปุ่มฝังลิงก์ได้**
- **เกมแนะนำ (#quickRail):** แปลงแถบไอคอนตัวเลขเดิม → การ์ดเกมแนะนำ (กว้าง 132×92px ใหญ่กว่า
  quick-item เดิม เล็กกว่าการ์ดเกมด้านล่าง), default = คัดเกมค่าย **Popiplay** จาก catalog จริง
  (data-vendor/data-game → ปุ่ม launch เดิมใช้ได้), ถ้ายังไม่มี/ออฟไลน์ → โชว์ตัวอย่าง
- **แถวโลโก้ค่ายเกม (#providerRail):** แทรกก่อน section "เกมทั้งหมด" (ดันลง 1 แถว), ไอคอน 50px
  (เล็กกว่า quick-item นิดหน่อย) แถวยาว scroll, **อัพโหลดรูปต่อค่ายได้** (เก็บ per vendorCode),
  คลิกค่าย → กรอง grid ตามชื่อค่าย
- **โหมดแก้ไข:** ปุ่มลอย 🎨 มุมขวาล่าง เปิด/ปิด (เห็นเครื่องมืออัพโหลด/พิมพ์แก้เฉพาะตอนเปิด)
**ทำไม:** เจ้าของอยากได้หน้าแบบเว็บต้นแบบ (แบนเนอร์สไลด์แก้เอง + โชว์ค่าย/เกมแนะนำ)
**แตะไฟล์:** ใหม่ `src/fling-home-ui/home-editor.js`; แก้ `index.html` (โครง hero→slider +
featured + provider rail, bump style v4/app v5, เสียบ home-editor.js), `style.css` (+~230 บรรทัด),
`app.js` (เอา mock quickRail ออก ให้ home-editor เป็นเจ้าของ)
**ทดสอบ:** `node --check` ผ่าน (home-editor.js, app.js); boot smoke ผ่าน DOM shim → hero slide +
featured + provider render ครบ; static preview เสิร์ฟไฟล์ 200
**ค้าง/ต้องทำต่อ:** (1) ตอนนี้เซฟ localStorage = เห็นเฉพาะเบราว์เซอร์ที่แก้ (สเต็ปแรกตามที่ตกลง);
ถ้าจะให้สมาชิกทุกคนเห็นเหมือนกันต้องต่อ backend (banners/menus/upload ที่มีอยู่แล้ว) เป็นสเต็ปถัดไป
(2) เกมแนะนำกรองด้วยคำว่า "popi" ใน provider/vendorCode — ต้องมีค่าย Popiplay จริงใน catalog จึงจะขึ้น

## 2026-08-04 — รอบ 14: PromptPay QR flow ตรงแบบ + ซ่อน wallet ก่อนล็อกอิน + ฟอร์มแจ้งสลิป (deploy VPS)
**ทำอะไร:** ปรับ UI หน้า /fling-home ให้ตรงแบบที่เจ้าของส่งมา 2 หน้า + งาน UX ค้างก่อนหน้า
- **หน้าฟอร์มฝาก (deposit.js):** เพิ่ม dropdown "โอนมาจากบัญชีไหน" (บัญชีสมาชิก, โหลด async),
  label "💰 จำนวนเงินที่ต้องการฝาก (กรอกเศษได้)" + ชิปจำนวนเงิน, ปุ่ม "สร้างยอดฝาก + รับ QR"
- **หน้า QR (deposit.js):** pill "⏱️ เหลือเวลา MM:SS", ยอดสีชมพู `฿100.00`, "พร้อมเพย์: · PG77" +
  "สร้างเมื่อ <วันที่ พ.ศ.> น.", ปุ่ม ⬇️ ดาวน์โหลด QR / 🔄 เช็คสถานะ / ยกเลิก·สร้างใหม่,
  footer "โอนตามยอดนี้เป๊ะ แล้วแจ้งยอด…" + แบนเนอร์พรีวิวเมื่อ provider ปิด
- **index.html:** ซ่อน wallet ก่อนล็อกอิน + bump cache login.js v8→v9, deposit.js v2→v3
- **login.js:** ฟอร์มแจ้งสลิปแบบละเอียด
**ทำไม:** เจ้าของอยากให้หน้าตรงกับ mockup + wallet ไม่ควรโชว์ยอดปลอมก่อนล็อกอิน
**แตะไฟล์:** `src/fling-home-ui/deposit.js` (+173/-77 รวมทั้ง commit), `index.html`, `login.js`
**ทดสอบ:** `node --check` ผ่านทั้ง deposit.js + login.js
**Deploy:** commit `95fea7b` → push `5fbe991..95fea7b origin/main` → VPS `pg77admin@23.100.88.80`
รัน `git pull origin main` (Fast-forward) + `pm2 restart pg77-api-v2` → online, listening 0.0.0.0:4001
- หมายเหตุ: error.log ที่ขึ้น `DATABASE_URL not found` เป็น log เก่าจากรอบ restart ก่อน (↺35) —
  แอปรอบนี้ขึ้น listening ปกติ = env ครบ; one-liner ssh-to-self ล้มเพราะรันตอนอยู่ใน VPS แล้ว (ข้ามได้)
**ค้าง/ต้องทำต่อ:** PromptPay/Omise บน PG77-live ยัง **ปิดจากหลังบ้าน** → เห็นแบนเนอร์พรีวิว
จนกว่าแอดมินเปิด `deposit-config`; ให้เจ้าของ hard-refresh (Ctrl+Shift+R) เช็คหน้า /fling-home จริง

## 2026-08-03 — รอบ 13: auth ครบ 5 แบบ (config-driven) บน /fling-home
**ทำอะไร:** เพิ่มการเข้าสู่ระบบ/สมัครด้วย Google / LINE / Telegram / เบอร์+OTP ในหน้า /fling-home
โดยยึดหลัก **อ่าน config จริงจาก `GET /public/auth/config`** (เหมือนหน้า /member) — โชว์เฉพาะวิธีที่เปิดใช้
**ทำไม:** ผู้ใช้อยากได้ครบทุกแบบ แต่ตรวจแล้ว PG77 ตอนนี้เปิดแค่ "เบอร์+รหัสผ่าน"
(providers.google/line/telegram=false, phoneLogin=PASSWORD, signup otpMode=DISABLED) → ทำแบบ
config-driven จึงดีสุด: เขียนโค้ดครบไว้ก่อน เมื่อแอดมินเปิด provider ในหลังบ้านปุ่มจะโผล่เองทั้ง
/member และ /fling-home ไม่ต้องแก้โค้ดซ้ำ และไม่มีปุ่มกดแล้วพัง
**แตะไฟล์:**
- ใหม่ `src/fling-home-ui/auth-social.js` — `window.PG77_AUTH.mount(container,{context})`; cache config;
  Google (GSI `POST /auth/google {credential}`), LINE (`/auth/line/start`→redirect→`/auth/line/callback`
  จับ ?code&state ตอนโหลด), Telegram OTP (`/auth/telegram/otp/start`→เปิดบอท→`/verify`),
  เบอร์+OTP login (`/auth/phone/login/otp/start|verify`). สำเร็จ→เก็บ pg77_member_token→reload
- แก้ `login.js` (v4→v5) + `register.js` (v1→v2): ใส่ `<div data-social>` แล้วเรียก PG77_AUTH.mount
- แก้ `index.html`: เสียบ `auth-social.js?v=1` ก่อน login/register, bump login v5 / register v2
**ทดสอบ:** node --check ผ่านทั้ง 3 ไฟล์; local (PORT 4123) `/public/auth/config`=200 (providers off เหมือน prod),
auth-social.js เสิร์ฟ 200, HTML มี auth-social + login v5 → เมื่อ providers off ไม่โชว์ปุ่มเพิ่ม (ถูกต้อง)
**ค้าง/ต้องทำต่อ:** ปุ่ม Google/LINE/Telegram/OTP จะ **ใช้งานได้จริงเมื่อแอดมินตั้งค่าใน portal**
(LINE Channel / Google Client ID / Telegram Bot + เปิด policy flag; และตั้ง signupOtpMode=REQUIRED
หรือ phoneLoginMode=OTP สำหรับ OTP) — โค้ดฝั่งเว็บพร้อมแล้ว รอเปิดหลังบ้าน

## 2026-08-03

### รอบ 12 — /fling-home Stage 5: ข่าวจริง + เช็คอิน + กงล้อ (extras.js)
**ทำอะไร**
- สร้าง `src/fling-home-ui/extras.js` รวม 3 ฟีเจอร์:
  1. **ข่าวจริง** คอลัมน์ขวา `#newsBody` ← `GET /site/web-alerts` (title/detail/url) เขียนทับ mock; ถ้าว่าง/error คงข่าว mock เดิม
  2. **เช็คอินประจำวัน** ← `GET /member/checkin/status` โชว์ progress streak (currentDay/everyDays เป็นจุดไล่สี) + `POST /member/checkin`; จัดการเงื่อนไข (ต้องฝากก่อน/เช็คอินแล้ว) จาก error backend
  3. **กงล้อนำโชค** ← `GET /member/wheel/config` โชว์ช่องรางวัล (label/displayValue/สี) + เหลือกี่ครั้งวันนี้ + `POST /member/wheel/spin` → อนิเมชั่นไฟวิ่งแล้วหยุดที่ prizeIndex จริงจาก server → แสดงรางวัล + refresh ยอด (ไม่ส่ง field ผลลัพธ์ไป backend ตามข้อกำหนดความปลอดภัย)
- แก้ `login.js`: เพิ่มเมนู "📅 เช็คอิน" + "🎡 กงล้อนำโชค" ใน dropdown .user-pill → `PG77_CHECKIN.open()` / `PG77_WHEEL.open()` (bump login.js v3→v4)
- เสียบ `<script extras.js?v=1>` ใน index.html
**ทำไม** — Stage 5 (สุดท้ายตามแผน): เติมข่าวจริง + กิจกรรมสมาชิก (เช็คอิน/กงล้อ) ให้หน้า /fling-home ครบเป็นเว็บสมาชิกจริง
**แตะไฟล์** — `src/fling-home-ui/extras.js` (ใหม่), `src/fling-home-ui/login.js` (เมนูเช็คอิน/กงล้อ), `src/fling-home-ui/index.html`
**ทดสอบ** — local: extras.js เสิร์ฟ 200, HTML มี tag, web-alerts 200, checkin/wheel ตอบ 401 (auth-gated ไม่ใช่ 404 = mount ถูก)
**ค้าง/ทำต่อ** — ครบ 5 stage แล้ว; เหลือทดสอบ flow สมาชิกจริง (deposit QR / checkin ที่ต้องฝากก่อน / กงล้อ) ด้วยบัญชีสมาชิกที่แอดมินอนุมัติ
**deploy** — Stage 5 จะออกเป็น v1.3.6

### รอบ 11 — /fling-home Stage 4: ถอนเงิน (withdraw.js)
**ทำอะไร**
- สร้าง `src/fling-home-ui/withdraw.js` — แผงถอนเงิน:
  - โหลด `GET /wallet` (ยอดคงเหลือ) + `GET /bank-accounts` พร้อมกัน
  - เลือกบัญชีรับเงิน (โชว์เฉพาะบัญชี status=approved; ถ้ายังไม่มี/รออนุมัติ → แจ้งให้รอแอดมิน)
  - กรอกจำนวน + ปุ่ม "ถอนทั้งหมด" + หมายเหตุ (ไม่บังคับ); validate จำนวน >0 และไม่เกินยอด
  - `POST /withdrawals {user_bank_account_id, amount, note?}` → success "ยื่นคำขอถอนแล้ว รอแอดมินอนุมัติ" → refresh `#balance`
- แก้ `login.js`: เพิ่มเมนู "💰 ฝากเงิน" + "🏦 ถอนเงิน" ใน dropdown ของ .user-pill (เดิมมีแค่ออกจากระบบ) → เรียก `PG77_DEPOSIT.open()` / `PG77_WITHDRAW.open()` (bump login.js v2→v3)
- เสียบ `<script withdraw.js?v=1>` ใน index.html
**ทำไม** — Stage 4 ตามแผน: ให้สมาชิกยื่นถอนเองได้จากหน้า /fling-home ผ่านบัญชีที่อนุมัติแล้ว
**แตะไฟล์** — `src/fling-home-ui/withdraw.js` (ใหม่), `src/fling-home-ui/login.js` (เมนูฝาก/ถอน), `src/fling-home-ui/index.html`
**ทดสอบ** — local: withdraw.js เสิร์ฟ 200, HTML มี tag, `/withdrawals` + `/bank-accounts` ตอบ 401 (auth-gated ไม่ใช่ 404 = mount ถูก)
**ค้าง/ทำต่อ** — Stage 5 (ข่าวจริง/เช็คอิน/กงล้อ/โปรไฟล์)
**deploy** — Stage 4 จะออกเป็น v1.3.5

### รอบ 10 — /fling-home Stage 3: สมัครสมาชิก + ผูกบัญชีธนาคาร (register.js)
**ทำอะไр**
- สร้าง `src/fling-home-ui/register.js` — ฟอร์มสมัครสมาชิก:
  - ฟิลด์: เบอร์โทร, รหัสผ่าน (≥6), ธนาคาร (select 15 ธนาคารไทย code ตัวใหญ่), เลขบัญชี (10-15 หลัก), ชื่อ-นามสกุลเจ้าของบัญชี, รู้จักเราจาก (referral_source, ไม่บังคับ), โค้ดแนะนำ (referral_code), checkbox รับโบนัส, checkbox ยอมรับเงื่อนไข (จำเป็น)
  - validate ฝั่ง client ตรงกับ zod ของ backend (เบอร์ 10 หลัก / เลขบัญชี 10-15 / รหัส ≥6 / ต้องยอมรับเงื่อนไข)
  - `POST /auth/register` → ได้ `{token,user,wallet}` → เก็บ token → reload (เข้าสู่ระบบทันที)
  - **รองรับ OTP อนาคต**: ถ้า tenant ตั้ง signupOtpMode=REQUIRED → backend ตอบ error เรื่อง OTP → ฟอร์มสลับไปขั้นยืนยัน OTP อัตโนมัติ (`/auth/phone/register/start` → กรอกรหัส → `/auth/phone/register/verify` → สมัครต่อ)
- แก้ `login.js`: เพิ่มลิงก์ "ยังไม่มีบัญชี? สมัครสมาชิก" ใน modal เข้าสู่ระบบ → เรียก `PG77_REGISTER.open()`; register.js ก็มีลิงก์ย้อนไป login (bump login.js?v=1→v=2)
- เพิ่ม `<script register.js?v=1>` ใน index.html
**ทำไม** — Stage 3 ตามแผน: ให้สมัครสมาชิกเองได้จากหน้า /fling-home (สร้างรอไว้แม้ยังไม่บังคับ OTP), และการสมัครสร้างบัญชีธนาคารแรกให้เลย → ปลดล็อกการฝาก (Stage 2 ต้องมีบัญชี approved)
**แตะไฟล์** — `src/fling-home-ui/register.js` (ใหม่), `src/fling-home-ui/login.js` (ลิงก์ไปสมัคร), `src/fling-home-ui/index.html`
**ทดสอบ** — local: `POST /auth/register` ด้วย payload ของฟอร์ม → 201 + token (schema ตรง); ไฟล์เสิร์ฟ 200
**ค้าง/ทำต่อ** — บัญชีที่สมัครใหม่ยัง "รอแอดมินอนุมัติ" ก่อนถึงจะฝากได้ (backend บังคับ approved) → Stage 4 (ถอนเงิน) ต่อ
**deploy** — Stage 3 จะออกเป็น v1.3.4

### รอบ 9 — /fling-home Stage 2: ฝากเงินผ่าน PromptPay QR (deposit.js)
**ทำอะไร**
- ปิดบั๊ก cold-load ของ Stage 1: หุ้ม init ของ `lobby-filter.js` ด้วย `Promise.all([PG77_API.ready, domReady()])` ให้ mock ของ app.js เรนเดอร์เสร็จก่อนเสมอ → default lock ที่ "ทั้งหมด" (deploy v1.3.2 ยืนยันบน prod แล้ว: heading = "เกมทั้งหมด (3393)")
- สร้าง `src/fling-home-ui/deposit.js` — เชื่อมปุ่ม `.btn-deposit`:
  - ยังไม่ล็อกอิน → เปิด modal เข้าสู่ระบบ (login.js); ล็อกอินแล้ว → เปิดแผงฝากเงิน
  - แผงฝาก: กรอกจำนวน + ปุ่มลัด (+100/+300/+500/+1000) + เลือกโปรโมชั่น (จาก PG77_API.promotions)
  - กด "รับ QR พร้อมเพย์" → `POST /deposits/promptpay-qr {amount}` → แสดง QR (qrDataUrl/payload), ยอด, ชื่อร้าน, เลขพร้อมเพย์, นับถอยหลังหมดเวลา
  - poll `GET /deposits/promptpay-qr/status` ทุก 4 วิ → เจอ `approved` = ฝากสำเร็จ → refresh `GET /wallet` อัปเดต `#balance` + จอสำเร็จ; เจอ `auto_rejected/rejected` = หมดอายุ/ยกเลิก
  - ปุ่ม "ยกเลิก" → `POST /deposits/promptpay-qr/cancel`
- เพิ่ม `<script src="/fling-home/deposit.js?v=1">` ใน index.html (หลัง login.js) และ bump `lobby-filter.js?v=1→?v=2` กัน cache
**ทำไม** — Stage 2 ตามแผน: ให้สมาชิกฝากเงินจริงได้จากหน้า /fling-home โดยไม่แตะ SPA /member (เสี่ยงต่ำ), ช่องทางเริ่มต้น = PromptPay QR (ยืนยันว่าเปิดใช้ + มีบัญชีรับเงินแล้ว)
**แตะไฟล์** — `src/fling-home-ui/deposit.js` (ใหม่), `src/fling-home-ui/lobby-filter.js` (แก้ init), `src/fling-home-ui/index.html` (เพิ่มสคริปต์ + cache-bust)
**ค้าง/ทำต่อ** — ทดสอบ flow เต็มบน prod ต้องล็อกอินสมาชิกที่ **มีบัญชีธนาคารอนุมัติแล้ว** (backend บังคับ: ไม่มีบัญชี approved → 403; สร้าง QR ได้ ≤2 ครั้ง/30 นาที) → ต่อ Stage 3 (สมัครสมาชิก + เพิ่มบัญชีธนาคาร) จะช่วยครบวงจร
**deploy** — v1.3.2 (cold-load fix) ขึ้น prod แล้ว; Stage 2 จะออกเป็น v1.3.3

### รอบ 8 — /fling-home Stage 1: เรียกดูเกมได้จริง (แท็บกรอง + ค้นหา + เมนูซ้าย)
**ทำอะไร**
- เริ่มแผนใหญ่ "ต่อยอดเทมเพลต /fling-home ให้เป็นหน้าสมาชิกจริง fling77" (5 stage; รายละเอียดใน session plan.md) — Stage 1 = เกมเรียกดูได้จริง (frontend ล้วน เสี่ยงต่ำสุด)
- สร้าง `src/fling-home-ui/lobby-filter.js` — รับช่วงเรนเดอร์ `#gameGrid` ต่อจาก api-bind.js:
  - สร้างแท็บกรอง `#filterTabs` + เมนูซ้าย (`#menuCasino/#menuOther`) จากหมวดจริงใน `PG77_API.games[].category` (แสดงเฉพาะหมวดที่มีเกม; map ผ่านตาราง ALIAS→key: slot/live/fishing/card/lotto/sport)
  - ค้นหาสด (`.search` input) กรองชื่อเกม/ค่าย; ปุ่มแว่นบน topbar โฟกัสช่องค้นหา
  - ปุ่ม `.view-all` สลับ 18 เกม↔ทั้งหมด; หัวข้อ section โชว์จำนวน `หมวด (N)`; สถานะว่าง "ไม่พบเกม"
  - การ์ดคง `data-vendor/data-game` เดิม → ระบบ launch (api-bind) ใช้ได้ต่อ; เรียงเกมมีรูปขึ้นก่อน
  - ถ้าไม่ได้ต่อ V1 (mock) → ไม่ทำอะไร ปล่อยของเดิม
- เสียบ `<script src="/fling-home/lobby-filter.js?v=1">` ใน `index.html` ต่อจาก api-bind.js (ให้รันทีหลัง = เป็นเจ้าของกริด)
**ทดสอบ**
- local PORT 4123: catalog 23 เกม (slot 14 / live 4 / fishing 2 / lotto 2 / card 1) หมวดถูก; หน้า /fling-home โหลด lobby-filter.js (200); `node --check` ผ่าน
**ค้าง/ต่อไป**
- Stage 2 ฝากเงิน (PromptPay QR — user ยืนยันเปิดใช้+มีบัญชีรับเงินแล้ว), Stage 3 สมัคร (ทำเผื่ออนาคต), Stage 4 ถอน, Stage 5 ข่าว/ฟีเจอร์เสริม

### รอบ 7 — แก้ /member ขึ้น "0 เกม" (หมวดเกมให้โชว์เกมจริง)
**ทำอะไร**
- ต้นเหตุ 2 ชั้น: (1) ตาราง `game` ในดาต้าเบสเก็บเกม ~3,381/3,393 เป็น category = "other" (proxy OroPlay ไม่จัดหมวดให้); (2) หมวดหน้าโฮม (`/api/site/featured-sections`) เป็น section ที่แอดมินเลือกเกมเอง — live config มี 3 sections แต่ `games: []` ว่างหมด (แม้ตั้ง `lobbyCategory` ไว้) → ไม่มี auto-fill เลยขึ้น 0 เกม
- สร้าง `src/utils/gameCategory.js` — `deriveCategory(providerCode, storedCategory, gameName)` เดาหมวดจาก prefix ของ vendorCode (slot-*/mini-*→slot, casino-*/live→live, fishing-*→fishing, board-*/card→card, sport-*→sport, lotto→lotto) จะ override เฉพาะตอน category เดิมว่าง/"other"; และ `providerPrefixesForCategory(lobbyCategory)` map หมวด→prefix สำหรับ query
- `src/controllers/game.controller.js` `listDbCatalog()`: เปลี่ยน `category: game.category || "other"` → `deriveCategory(...)` ทำให้ `/api/games/catalog` คืนหมวดถูกต้อง
- `src/controllers/site.controller.js` `featuredSections()`: เพิ่ม auto-fill — ถ้า section มี `lobbyCategory` และเกมที่แอดมินเลือก < 12 ให้เติมเกม active จาก DB ตาม prefix (fast path, indexed startsWith) + fallback classify ด้วย deriveCategory (กันกรณี providerCode ไม่มี prefix); dedupe กับเกมที่เลือกไว้แล้ว
- ทดสอบ (PORT 4123): `/api/games/catalog` เดิม category=other → ตอนนี้ slot/live/fishing/card/lotto ถูกต้อง; `/api/site/featured-sections` section "สล็อตยอดฮิต"/"เกมแตก" เติมเป็น 12 เกม, "คาสิโน" เติมตามที่มีจริง (local มี live 4 ตัว) — โปรดสังเกต prod มี slot 3227/live 156 จะเติมครบ 12 ทุก section

**แตะไฟล์:** `src/utils/gameCategory.js` (ใหม่), `src/controllers/game.controller.js`, `src/controllers/site.controller.js`

**หมายเหตุ:** local seed data ใช้ providerCode แบบไม่มี prefix (JILI/PG/EVO/LOTTO) ต่างจาก prod (slot-pgsoft/casino-sexy) จึงใส่ fallback classify ด้วย deriveCategory ให้ทำงานได้ทั้งสองแบบ. ไม่แตะ frontend/DB. รูปเกม (thumbnail) ยังว่างเพราะ mock-local-test ไม่มี art จริง — เป็นงานแยกในอนาคต. smoke test `memberGameLobbySmoke.js` fail อยู่ก่อนแล้ว (เช็ค CSP img-src เก่า ไม่มี "blob:") ไม่เกี่ยวกับรอบนี้

**ค้าง / ทำต่อ:** commit → push → cut release (`scripts/release.ps1 -Bump minor`) → user รัน SSH deploy บน VPS (checkout tag + `pm2 restart pg77-api-v2`); ตรวจ prod `/member` ว่าหมวดเกมโชว์จริง; แก้ thumbnail เกม (ดึง art จริงจาก OroPlay production)

---

### รอบ 6 — ทำหน้า Promotions จริง (ปุ่ม Promotions มีปลายทาง + รับโปรได้)
**ทำอะไร**
- สร้าง `src/fling-home-ui/promotions.js` — คลิกปุ่ม `.ppill--blue` (Promotions แถบซ้าย) เปิดแผงเต็มจอแสดงโปรโมชั่นทั้งหมดจาก V1 API (`GET /promotions`); ถ้า `api.js` โหลด `PG77_API.promotions` ไว้แล้วใช้เลย ไม่งั้น fetch สด
- แต่ละใบแสดง: ป้ายประเภท (type) + headline โบนัส (จาก bonusType/bonusValue) + ชื่อโปร + คำอธิบาย (metadata.description หรือ generate จาก minDeposit) + chips (ฝากขั้นต่ำ/สูงสุด, เทิร์นโอเวอร์ x, โบนัสสูงสุด) + ปุ่ม "รับโปรโมชั่น"
- ปุ่มรับโปร: ยังไม่ล็อกอิน → ปิดแผงแล้วเปิด `window.PG77_LOGIN.open()`; ล็อกอินแล้ว → `POST /promotions/:id/claim` (Bearer token) → สำเร็จเปลี่ยนปุ่มเป็น "รับแล้ว ✓" + toast, ล้มเหลว toast ข้อความ error
- expose `window.PG77_PROMOS.open()`; ปิดด้วย ✕/Escape/คลิกนอกกล่อง
- เสียบ `<script>` ใน `index.html` (ต่อจาก login.js)
- ทดสอบ: `node --check` ผ่าน, start server (PORT 4123) → `/api/health` 200, `/fling-home` 200, `/fling-home/promotions.js` 200, `/api/promotions` 200 (คืน data จริง shape: title/type/minDeposit/bonusType/bonusValue/turnoverMultiplier/metadata)

**แตะไฟล์:** `src/fling-home-ui/promotions.js` (ใหม่), `src/fling-home-ui/index.html` (+promotions.js)

**หมายเหตุ:** ปุ่ม `.ppill--blue` เดิม `api-bind.js` แค่เติมจำนวนโปร `(N)` แต่ไม่มี handler คลิก — รอบนี้เพิ่ม handler จริง. claim ใช้ endpoint auth (`POST /promotions/:id/claim`); guest กดจะถูกพาไป login ก่อน. รองรับทั้ง response แบบ `{success,data:[...]}` และ array ตรง

**ค้าง / ทำต่อ:** สมัครสมาชิก (register) จากหน้า fling-home, รองรับ OTP login flow, bind โปรโมชั่นหลายอันเป็น carousel ที่ hero, แสดงเงื่อนไข/รายละเอียดโปรแบบเต็ม (turnoverMethod, endAt countdown), รวมแบรนด์ให้สอดคล้อง

---

### รอบ 5 — หน้า login + bind โปรโมชั่น hero + แก้ช่องโหว่ + คู่มือกู้ session
**ทำอะไร**
- **แก้ปัญหา session ค้าง/โหลดไม่ขึ้น ("Failed to restore session"):** เพิ่มหัวข้อ `## 8) 🔄 กู้คืน session` ใน `AGENTS.md` — อธิบายว่าไม่เกี่ยวกับโค้ด (โค้ดอยู่บน git), ขั้นตอน Retry → Restart + ประโยค resume พร้อมวาง, และวิธีลดโอกาสเกิดซ้ำ (commit/push บ่อย, แยก session ต่องาน, จบรอบต้องมี WORKLOG)
- **(1) หน้า login:** สร้าง `src/fling-home-ui/login.js` — modal เบอร์โทร+รหัสผ่าน → `POST /api/auth/login` → เก็บ token ที่ `pg77_member_token` แล้ว reload (api.js boot ใหม่พร้อม token). คลิก `.user-pill`: ยังไม่ล็อกอิน→เปิด modal / ล็อกอินแล้ว→เมนูออกจากระบบ. ปุ่ม deposit/pay&play ที่ยังไม่ล็อกอินก็เปิด modal. expose `window.PG77_LOGIN.open()`. เสียบ `<script>` ใน index.html (ต่อจาก api-bind.js)
- **(2) bind โปรโมชั่นเข้า hero:** เพิ่ม `bindPromotions()` ใน `api-bind.js` — ดึง `api.promotions[0]` มาเติม hero (h1=headline ทองจาก bonusType/bonusValue + ชื่อโปร, p=คำอธิบายจาก metadata/minDeposit, tag ที่สอง=ประเภทโปร) + ป้ายจำนวนโปรที่ปุ่ม Promotions แถบซ้าย. เรียกใน ready handler
- **(3) แก้ช่องโหว่:** `npm audit fix` (ไม่ใช้ --force) แก้ body-parser (low) + brace-expansion (high) → เหลือ **0 vulnerabilities**
- ทดสอบ: `node --check` ผ่านทุกไฟล์ JS, start server (PORT 4123) → `/api/health` 200, `/fling-home` 200, `/fling-home/login.js` 200, `/fling-home/api-bind.js` 200

**แตะไฟล์:** `AGENTS.md` (หัวข้อ 8 กู้ session), `src/fling-home-ui/login.js` (ใหม่), `src/fling-home-ui/api-bind.js` (+bindPromotions), `src/fling-home-ui/index.html` (+login.js), `package.json`/`package-lock.json` (audit fix)

**หมายเหตุ:** login ใช้ password mode; ถ้าเว็บตั้ง `phoneLoginMode=OTP` backend จะตอบ error ให้ modal แสดงข้อความ (ยังไม่รองรับ OTP flow ในหน้านี้). token key = `pg77_member_token`. โปรโมชั่นที่ไม่มี metadata.description จะ generate คำอธิบายจาก minDeposit

**ค้าง / ทำต่อ:** รองรับ OTP login flow, สมัครสมาชิก (register) จากหน้า fling-home, bind โปรโมชั่นหลายอันเป็น carousel, ทำหน้า Promotions จริง (ตอนนี้ปุ่มยังไม่มีปลายทาง), รวมแบรนด์ให้สอดคล้อง

---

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
