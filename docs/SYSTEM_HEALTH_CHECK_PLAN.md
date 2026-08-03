# แผนตรวจสอบระบบทั้งระบบ (System Health Check Plan)

> เป้าหมาย: ตรวจว่าระบบ **ทำงานถูกต้อง** และ **หน้าบ้าน (member) ↔ หลังบ้าน (admin) คล้องจองกัน**
> — ตั้งค่าที่หลังบ้านแล้วต้องมีผลจริงที่หน้าบ้าน และ flow เงิน/กิจกรรมต้องครบวงจร
>
> วิธีใช้: ทำทีละ Phase, ทำเครื่องหมาย ✅/❌/⚠️ ต่อรายการ, บันทึกสิ่งที่เจอ
> Environment ทดสอบ: `https://maha1.duckdns.org` (VPS production, pg77-api-v2 :4001)
> ผู้ทดสอบต้องมี: admin login (admin/Admin1234!) + test member + เครดิตทดสอบ

---

## หลักการตรวจ (Test Principles)

1. **คล้องจอง (coherence)** = ทุก setting หลังบ้านต้อง (ก) บันทึกลง DB จริง (ข) หน้าบ้านอ่านค่าเดียวกัน (ค) เปลี่ยนแล้วเห็นผลทันที/หลัง refresh
2. **ครบวงจร (round-trip)** = action หน้าบ้าน → backend → DB → สะท้อนกลับทั้ง 2 ฝั่ง (เช่น ฝาก → admin เห็น → approve → member เห็นเครดิต)
3. **ไม่มีเงินหาย (money-safe)** = ทุก flow เงินต้อง ledger before/after ตรง, idempotent, settle คืนครบ
4. **ยืนยันด้วยหลักฐาน** = ตรวจผ่าน API response + DB + UI จริง ไม่เดา

---

## Phase 0 — เตรียมพร้อม (Pre-check)

| # | รายการ | วิธีตรวจ | ผล |
|---|--------|---------|-----|
| 0.1 | Health API ตอบ 200 | `GET /api/health` | ⬜ |
| 0.2 | pm2 pg77-api-v2 online | `pm2 list` (uptime, restart count ไม่พุ่ง) | ⬜ |
| 0.3 | Admin login ได้ | `POST /api/admin/auth/login` (admin/Admin1234!) | ⬜ |
| 0.4 | Member register + credit ได้ | register test member + admin credit/add | ⬜ |
| 0.5 | Catalog โหลด (จำนวนเกม/ค่ายถูก) | `GET /api/games/catalog` (48 ค่าย, ~3393 เกม) | ⬜ |

---

## Phase 1 — Core & Auth (แกนหลัก)

| # | รายการ | หลังบ้าน (ตั้งค่า) | หน้าบ้าน (ผลลัพธ์) | ผล |
|---|--------|------------------|-------------------|-----|
| 1.1 | Site config โหลด | — | `/api/site/config` คืน siteName/theme/announcement/downloads | ⬜ |
| 1.2 | Register policy | ตั้งค่าสมัคร (phoneSignup/OTP/social on-off) | หน้า register แสดง/ซ่อนช่องทางตามที่ตั้ง | ⬜ |
| 1.3 | Login (password) | — | login ด้วยเบอร์+รหัส → ได้ token | ⬜ |
| 1.4 | Single-session | login เครื่อง 2 | เครื่องแรกโดน kick (session_superseded) | ⬜ |
| 1.5 | Theme สี/โลโก้ | ตั้งค่าเว็บไซต์ (primaryColor/logoUrl) | หน้าบ้าน apply สี + โลโก้ | ⬜ |
| 1.6 | Maintenance mode | เปิด maintenance + ข้อความ | หน้าบ้านขึ้นแถบ 🚧 (แล้วปิดกลับ) | ⬜ |
| 1.7 | ประกาศ/marquee | web_alerts / announcement | หน้าบ้านแสดงข้อความวิ่ง (priority ถูก) | ⬜ |

---

## Phase 2 — Settings คล้องจอง admin↔member (จุดสำคัญที่พี่ต้องการ)

### 2A. ตั้งค่าระบบ (System Settings)
| # | รายการ | หลังบ้าน | หน้าบ้าน | ผล |
|---|--------|---------|---------|-----|
| 2A.1 | ขั้นต่ำ/สูงสุดฝาก | ตั้ง minDeposit/maxDeposit | ฟอร์มฝาก enforce + backend block เกินลิมิต | ⬜ |
| 2A.2 | ขั้นต่ำ/สูงสุดถอน | ตั้ง minWithdraw/maxWithdraw | ฟอร์มถอน enforce + backend block | ⬜ |
| 2A.3 | ถอน/วัน (perDay) | ตั้ง withdrawPerDay | ถอนเกิน N ครั้ง → block | ⬜ |

### 2B. บัญชีธนาคารรับฝาก (Deposit Bank Accounts)
| # | รายการ | หลังบ้าน | หน้าบ้าน | ผล |
|---|--------|---------|---------|-----|
| 2B.1 | เพิ่มบัญชี + แสดงหน้าเว็บ | ติ๊ก showOnWebsite | หน้าฝากเห็นบัญชีจริง (ไม่ใช่ mock) | ⬜ |
| 2B.2 | โหมด manual/auto | สลับ depositMode | หน้าฝากแสดงข้อความตรงโหมด | ⬜ |
| 2B.3 | ปิดบัญชี | disable | หายจากหน้าเว็บ | ⬜ |

### 2C. โปรโมชั่น (Promotions)
| # | รายการ | หลังบ้าน | หน้าบ้าน | ผล |
|---|--------|---------|---------|-----|
| 2C.1 | สร้างโปร (bonus/turnover) | สร้าง + เปิดใช้ | หน้าบ้านเห็นการ์ดโปร | ⬜ |
| 2C.2 | กลุ่มลูกค้า (customerGroup) | จำกัดกลุ่ม | สมาชิกนอกกลุ่มไม่เห็น/รับไม่ได้ | ⬜ |
| 2C.3 | รับโปร (claim) | — | claim → bonus + turnover requirement เกิดจริง | ⬜ |
| 2C.4 | หมดอายุ/ปิด | endAt อดีต / ปิด | หน้าบ้านไม่แสดง | ⬜ |

### 2D. ตั้งค่าเกม (Game Settings — provider on/off + badge + cover/logo)
| # | รายการ | หลังบ้าน | หน้าบ้าน | ผล |
|---|--------|---------|---------|-----|
| 2D.1 | ปิดค่าย (disabledVendors) | ปิด 1 ค่าย | ค่ายนั้นหายจาก catalog/ล็อบบี้ | ⬜ |
| 2D.2 | ป้าย badge (ฮิต/ใหม่/กิจกรรม) | ตั้ง badge | การ์ดเกมแสดง badge | ⬜ |
| 2D.3 | โลโก้ค่าย/cover | อัปโหลด | vendor rail/การ์ดแสดงรูป | ⬜ |
| 2D.4 | featured sections | เลือกเกมเข้าหมวด | หน้าแรกแสดงหมวดที่จัด | ⬜ |

### 2E. เมนู/เพลง/แบนเนอร์หน้าเว็บ
| # | รายการ | หลังบ้าน | หน้าบ้าน | ผล |
|---|--------|---------|---------|-----|
| 2E.1 | แบนเนอร์ | อัปโหลด banner | หน้าแรก hero แสดงรูป + ลิงก์ | ⬜ |
| 2E.2 | เมนูหน้าเว็บ | เพิ่มเมนู | หน้าแรกแสดงเมนู | ⬜ |
| 2E.3 | เพลง | ตั้ง youtube | เล่นเพลงพื้นหลัง (toggle ได้) | ⬜ |
| 2E.4 | avatar gallery | อัปโหลดชุด avatar | member เลือก avatar ได้ | ⬜ |

---

## Phase 3 — Money Flow (วงจรเงิน ครบวงจร)

| # | รายการ | Flow | ตรวจ | ผล |
|---|--------|------|------|-----|
| 3.1 | ฝากแนบสลิป | member ส่งสลิป → admin เห็นสลิป+ข้อมูล → approve → เครดิตเข้า | ledger before/after, ป้องกันสลิปซ้ำ | ⬜ |
| 3.2 | ฝากออโต้ (ถ้ามี provider) | ตาม provider ที่เปิด | credited/checking ถูกต้อง | ⬜ |
| 3.3 | ถอน | member ขอถอน → admin review → mark-paid | turnover guard, ledger, perDay cap | ⬜ |
| 3.4 | เติม/ลดเครดิตมือ (admin) | admin credit add/remove (มี note บังคับ) | ledger + audit log | ⬜ |
| 3.5 | เข้าเกมจริง (game transfer) | launch → เครดิตเข้าเกม → settle คืน | net 0, ไม่มีเงินค้าง (5 ค่าย live) | ⬜ |
| 3.6 | Wallet ledger trail | ทุก movement | before/after balance ต่อเนื่อง ไม่ขาด | ⬜ |

---

## Phase 4 — กิจกรรม (Activities — admin config ↔ member claim)

| # | กิจกรรม | หลังบ้าน (config) | หน้าบ้าน (ใช้งาน) | ผล |
|---|---------|------------------|-------------------|-----|
| 4.1 | เช็คอิน | ตั้งเครดิต/เทิร์น/เงื่อนไข/เงินสด-เครดิต | member เช็คอิน → รับตามที่ตั้ง (cash/credit ถูก) | ⬜ |
| 4.2 | กงล้อ | ตั้งรางวัล/น้ำหนัก/ต้นทุน | member หมุน → land ตรง prizeIndex | ⬜ |
| 4.3 | เครดิตฟรีรายวัน | ตั้งจำนวน | member รับ → เครดิตเข้า | ⬜ |
| 4.4 | Code Center/คูปอง | สร้างโค้ด → gen code | member redeem → reward/turnover ถูก | ⬜ |
| 4.5 | กล่องสุ่ม | ตั้งกล่อง/รางวัล | member เปิด → ได้รางวัล weighted | ⬜ |
| 4.6 | Shop แลกแต้ม | ตั้งไอเทม | member แลก → หักแต้ม + ได้ของ | ⬜ |
| 4.7 | Ranking (แรงกิ้ง) | ตั้ง tier/weight | member เห็น tier + power ถูก | ⬜ |
| 4.8 | แนะนำเพื่อน (referral) | ตั้ง bonus | สมัครผ่านลิงก์ → ฝาก → referrer ได้ bonus | ⬜ |
| 4.9 | คืนยอดเสีย (rebate) | ตั้ง % | member เคลม → เครดิตเข้า idempotent | ⬜ |
| 4.10 | คอมมิชชั่น | ตั้ง % / tier | downline เล่น → referrer เคลมได้ | ⬜ |
| 4.11 | ทัวร์นาเมนต์ | สร้าง + รางวัล | leaderboard + claim หลังจบ | ⬜ |
| 4.12 | บทความ/ข่าว | เขียน + publish | หน้าบ้าน feed แสดง | ⬜ |

---

## Phase 5 — Reports & Audit (หลังบ้านสะท้อนของจริง)

| # | รายการ | ตรวจ | ผล |
|---|--------|------|-----|
| 5.1 | Dashboard summary | ยอดฝาก/ถอน/สมาชิก ตรงกับ DB | ⬜ |
| 5.2 | รายงานฝาก/ถอน | statement ตรงกับ transaction จริง | ⬜ |
| 5.3 | ประวัติกิจกรรม | shop/box/checkin/free-credit history มีจริง | ⬜ |
| 5.4 | Audit log | ทุก admin action มี reason + บันทึก | ⬜ |
| 5.5 | Member detail hub | profile/stat/ledger/game insight ครบ | ⬜ |
| 5.6 | Senior/OroPlay dashboard | agent balance + stats จริง | ⬜ |

---

## Phase 6 — ความปลอดภัย & ขอบเขต

| # | รายการ | ตรวจ | ผล |
|---|--------|------|-----|
| 6.1 | Admin login gate + 2FA | ต้อง login ก่อนเห็น dashboard | ⬜ |
| 6.2 | Provider guard | ค่ายไม่ active → launch 403 | ⬜ |
| 6.3 | COMING SOON rooms | Evolution/Sexy/Sportsbook → popup ไม่ error | ⬜ |
| 6.4 | Idle logout 30 นาที | idle → auto logout | ⬜ |
| 6.5 | Reason บังคับทุก confirm | approve/reject/block ต้องมีเหตุผล | ⬜ |

---

## วิธีบันทึกผล

- ✅ = ผ่าน (คล้องจอง/ครบวงจร)
- ⚠️ = ผ่านบางส่วน / มีข้อสังเกต (ระบุ)
- ❌ = ไม่ผ่าน (ระบุอาการ + ไฟล์/endpoint ที่เกี่ยว)

> เมื่อเจอ ❌/⚠️ ให้บันทึกเป็น issue พร้อม endpoint/ไฟล์ที่เกี่ยวข้อง เพื่อไล่แก้ทีละจุด
