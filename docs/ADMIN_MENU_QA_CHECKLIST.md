# ✅ เช็คลิสต์ตรวจเมนูแอดมิน (Real vs Mock)

> อัปเดต: 2026-07-24 · โดเมนทดสอบ: https://staging-api.bn9.one/admin หรือ https://maha1.duckdns.org/admin
> ล็อกอิน: `admin` / `Admin1234!`

**คำอธิบายสถานะ**
- 🟢 **REAL** = ต่อ backend จริง 100% (mock ถูกแทนที่หมด)
- 🟡 **PARTIAL** = มี panel จริงเพิ่มบนหน้า แต่ตาราง/ฟอร์มเดิมยังเป็น mock อยู่ด้วย
- 🔴 **MOCK** = ยังเป็น mock ล้วน ปุ่มกดขึ้น toast อย่างเดียว ยังไม่ต่อ backend

**วิธีเช็ค PARTIAL**: มองหา panel ที่มีคำว่า **"(จริง)" / "(จาก Admin API)"** หรือหัวข้อมีไอคอน 🟢/📊/🧾 — นั่นคือส่วนจริง ส่วนที่เหลือของหน้าเป็น mock

---

## 📊 Dashboard
| หน้า | data-page | สถานะ | หมายเหตุ |
|---|---|---|---|
| Dashboard | `dashboard` | 🟢 REAL | สรุปยอดจริงจาก `/admin/reports/summary` |

- [ ] Dashboard — ตัวเลขสมาชิก/ฝาก/ถอนตรงกับความจริง

---

## รายงาน (reports)
| หน้า | data-page | สถานะ | endpoint |
|---|---|---|---|
| ระบบ | `report-system` | 🟡 PARTIAL | panel `#rptsum-panel` → `/admin/reports/summary` |
| โปรโมชั่น/โบนัส | `report-promo-bonus` | � PARTIAL | `#rpt-promo-panel` → summary + wallet-ledger (โบนัส) |
| กำไรขาดทุน | `report-profit-loss` | 🟡 PARTIAL | `#rpt-pl-panel` → `/admin/reports/summary` |
| สมาชิกใหม่ | `report-new-members` | 🟡 PARTIAL | `#rpt-newmembers-panel` → `/admin/members` |
| สมาชิกออนไลน์ | `report-online-members` | � PARTIAL | `#rpt-online-panel` → `/admin/members` (lastLoginAt) |
| แนะนำเพื่อน | `report-referrals` | 🟡 PARTIAL | `#rpt-referrals-panel` → `/admin/referrals` |
| สมาชิก VIP | `report-vip-members` | 🟡 PARTIAL | `#rpt-vip-panel` → `/admin/members` (rank) |
| กงล้อ | `report-wheel` | 🟡 PARTIAL | `#rpt-wheel-panel` → `/admin/wheel/spins` |

- [ ] รายงาน > ระบบ — เห็นการ์ด "📊 สรุปยอดจริง" ด้านบน (จริง)
- [ ] รายงาน > โปรโมชั่น/โบนัส — เห็นการ์ด "🎁 รายงานโปรโมชั่น/โบนัส" + ตารางโบนัสจริง
- [ ] รายงาน > กำไรขาดทุน — เห็นการ์ด "📉 รายงานกำไรขาดทุน" (กำไร/ฝาก/ถอน/สุทธิ)
- [ ] รายงาน > สมาชิกใหม่ — เห็นการ์ด "🆕 รายงานสมาชิกใหม่" + รายชื่อสมาชิกล่าสุดจริง
- [ ] รายงาน > สมาชิกออนไลน์ — เห็นการ์ด "🟢 สมาชิกออนไลน์" (5นาที/1ชม./24ชม.) + รายชื่อจริง
- [ ] รายงาน > แนะนำเพื่อน — เห็นการ์ด "👥 รายงานแนะนำเพื่อน" + ตารางจริง
- [ ] รายงาน > สมาชิก VIP — เห็นการ์ด "👑 สมาชิก VIP" จัดกลุ่มตาม rank + รายชื่อ
- [ ] รายงาน > กงล้อ — เห็นการ์ด "🎡 รายงานกงล้อ" + ประวัติการหมุนจริง

---

## จัดการสมาชิก (members)
| หน้า | data-page | สถานะ | endpoint |
|---|---|---|---|
| ข้อมูลสมาชิก | `members-info` | 🟢 REAL | `/admin/members` + credit/points/status |
| ข้อมูลสมาชิกที่บล็อค | `members-blocked` | 🟡 PARTIAL | `#blocked-members-panel` → `/admin/members?status=blocked` |
| ข้อมูลบัญชีที่รอตรวจสอบ | `members-pending` | 🟢 REAL | `/admin/bank-accounts/pending` + approve/reject |

- [ ] จัดการสมาชิก > ข้อมูลสมาชิก — ค้นหา/เพิ่มเครดิต/แต้ม/บล็อก ได้จริง
- [ ] จัดการสมาชิก > ข้อมูลสมาชิกที่บล็อค — เห็นรายชื่อจริง + ปลดบล็อกได้
- [ ] จัดการสมาชิก > บัญชีที่รอตรวจสอบ — อนุมัติ/ปฏิเสธบัญชีธนาคารได้จริง

---

## รายการเดินบัญชี (ledger)
| หน้า | data-page | สถานะ | endpoint |
|---|---|---|---|
| รายการฝาก | `ledger-deposits` | 🟢 REAL | `/admin/deposits` + stats + approve/reject/reconcile |
| รายการถอน | `ledger-withdraw` | 🟢 REAL | `/admin/withdrawals` + approve/reject/mark-paid |
| ธุรกรรมตกค้าง | `ledger-pending` | � PARTIAL | `#pendingtx-panel` → pending deposits+withdrawals + approve/reject |
| สรุปยอดเงินในบัญชี | `ledger-summary` | 🟡 PARTIAL | `#ledgersum-panel` → `/admin/reports/summary`+deposits+withdrawals |
| จัดการเครดิต | `ledger-credit-management` | � PARTIAL | `#creditmgmt-panel` → search + `/admin/members/:id/credit\|points` |
| เพิ่มรายการฝาก | `ledger-add-deposit` | � PARTIAL | `#adddeposit-panel` → search + manual deposit (credit/add) |
| รายจ่าย | `ledger-expenses` | 🟡 PARTIAL | `#expenses-panel` → `/admin/expenses` (CRUD) |
| รายการโยกเงินอัตโนมัติ | `ledger-auto-transfer` | 🔴 MOCK | — |
| ตรวจรายการถอน | `ledger-review-withdraw` | � PARTIAL | `#reviewwd-panel` → pending+approved withdraw + approve/reject/mark-paid |
| Payment | `ledger-payment` | 🔴 MOCK | — |

- [ ] รายการเดินบัญชี > รายการฝาก — เห็นฝากจริง + อนุมัติ/ปฏิเสธ/จับคู่ได้
- [ ] รายการเดินบัญชี > รายการถอน — เห็นถอนจริง + อนุมัติ/ปฏิเสธ/จ่ายแล้ว
- [ ] รายการเดินบัญชี > ธุรกรรมตกค้าง — เห็น panel "⏳ ธุรกรรมตกค้าง" ฝาก/ถอนค้าง + อนุมัติ/ปฏิเสธได้จริง
- [ ] รายการเดินบัญชี > สรุปยอดเงินในบัญชี — เห็นการ์ด "💰 สรุปยอดจริง" (จริง)
- [ ] รายการเดินบัญชี > จัดการเครดิต — ค้นหาสมาชิก + เพิ่ม/ลบ เครดิต+แต้ม ได้จริง (panel "💳 จัดการเครดิต/แต้ม")
- [ ] รายการเดินบัญชี > เพิ่มรายการฝาก — ค้นหาสมาชิก + เพิ่มยอดฝากด้วยมือเข้ากระเป๋าจริง (panel "➕ เพิ่มรายการฝาก")
- [ ] รายการเดินบัญชี > รายจ่าย — บันทึก/ลบรายจ่าย + รวมยอด ได้จริง
- [ ] รายการเดินบัญชี > รายการโยกเงินอัตโนมัติ — (mock)
- [ ] รายการเดินบัญชี > ตรวจรายการถอน — เห็น panel "🔎 ตรวจรายการถอน" อนุมัติ/ปฏิเสธ/จ่ายแล้ว + บัญชีปลายทาง
- [ ] รายการเดินบัญชี > Payment — (mock)

---

## ธนาคาร (bank)
> ทุกหน้าย่อยของ "ธนาคาร" จะมี **panel ฝากเงิน 5 ตัวเรียงต่อกัน** (เลื่อนลงดู): ผูกทรู / ทรู Webhook / EasySlip / Omise / Bank SMS
> ⚠️ ตาราง statement ด้านบนของหน้ายังเป็น mock — ส่วน panel ฝากเงินคือของจริง

| หน้า | data-page | สถานะ | หมายเหตุ |
|---|---|---|---|
| สเตทเม้นบัญชีฝาก | `bank-deposit-statement` | 🟡 PARTIAL | mock statement + 5 provider panels |
| สเตทเม้นบัญชีถอน | `bank-withdraw-statement` | 🟡 PARTIAL | mock statement + 5 provider panels |
| จัดการบัญชี | `bank-manage-accounts` | 🟡 PARTIAL | mock + 5 provider panels |
| ข้อมูลสเตทเม้นธนาคารบัญชีฝาก SMS | `bank-sms-statement` | 🟡 PARTIAL | `#banksms-panel` คือตัวจริง (มี APK) |

**Panel ฝากเงินจริง (บนหน้าธนาคาร):**
- [ ] 💙 ผูกทรู (TrueMoney TMNOne) → `/admin/auth/providers/truemoney`
- [ ] 🧧 ทรู Webhook + ซองของขวัญ → `/admin/auth/providers/truemoney_webhook`
- [ ] 🧾 EasySlip (ตรวจสลิป) → `/admin/auth/providers/easyslip`
- [ ] 💠 Omise PromptPay QR → `/admin/auth/providers/omise`
- [ ] 📲 Bank SMS (KBANK/SCB) + ปุ่มดาวน์โหลด APK → `/admin/bank-sms/*`

---

## บริการเสริม (services)
| หน้า | data-page | สถานะ | endpoint |
|---|---|---|---|
| ระบบแนะนำเพื่อน | `service-referral` | 🟡 PARTIAL | `/admin/activity-configs/referral` + `/admin/referrals` |
| แรงกิ้ง | `service-ranking` | 🟡 PARTIAL | `/admin/activity-configs/ranking` |
| เช็คอิน | `service-checkin` | 🟡 PARTIAL | `/admin/activity-configs/checkin` |
| กงล้อ | `service-wheel` | 🟡 PARTIAL | `/admin/wheel/*` (campaign + rewards) |
| ส่งข้อความ | `service-sms` | 🟡 PARTIAL | `#broadcast-panel` → `/admin/articles` (broadcast) |
| กิจกรรมแจกแต้ม | `service-rewards` | � PARTIAL | `#rewards-panel` → `/admin/activity-configs/point_rewards` |
| คูปอง | `service-coupon` | 🟡 PARTIAL | `/admin/code-center/*` (DB persist) |
| บทความ | `service-article` | 🟡 PARTIAL | `/admin/articles` (CRUD) |
| ร้านค้า | `service-shop` | 🟡 PARTIAL | `/admin/shop/items` |
| กล่องสุ่ม | `service-lootbox` | 🟡 PARTIAL | `/admin/mystery-boxes` |
| ทัวร์นาเมนต์ | `service-tournament` | 🟡 PARTIAL | `/admin/tournaments` |

- [ ] บริการเสริม > ระบบแนะนำเพื่อน — ตั้งค่า + เห็นรายการแนะนำจริง
- [ ] บริการเสริม > แรงกิ้ง — ตั้งค่าได้จริง
- [ ] บริการเสริม > เช็คอิน — ตั้งค่าได้จริง
- [ ] บริการเสริม > กงล้อ — แก้ campaign/rางวัลได้จริง
- [ ] บริการเสริม > ส่งข้อความ — ส่ง broadcast → member เห็นในข่าวสาร
- [ ] บริการเสริม > กิจกรรมแจกแต้ม — เปิด/ปิด + แก้รางวัล (ชื่อ/ประเภท/จำนวน/รอบ) ได้จริง (panel "🎁 กิจกรรมแจกแต้ม")
- [ ] บริการเสริม > คูปอง — สร้าง campaign + generate code ได้จริง (persist DB)
- [ ] บริการเสริม > บทความ — เพิ่ม/แก้/ลบบทความ → member เห็น
- [ ] บริการเสริม > ร้านค้า — เพิ่ม/แก้สินค้าได้จริง
- [ ] บริการเสริม > กล่องสุ่ม — เพิ่ม/แก้กล่องได้จริง
- [ ] บริการเสริม > ทัวร์นาเมนต์ — สร้าง/แก้/ลบทัวร์นาเมนต์ได้จริง

---

## ตั้งค่า (settings)
| หน้า | data-page | สถานะ | endpoint |
|---|---|---|---|
| จัดการไลน์ | `settings-line` | 🔴 MOCK | — |
| ไลน์แจ้งเตือน | `settings-line-alert` | 🔴 MOCK | — |
| แจ้งเตือนหน้าเว็บ | `settings-web-alert` | � PARTIAL | `#webalert-panel` → `/admin/activity-configs/web_alerts` + member `/site/web-alerts` |
| ตั้งค่าระบบ | `settings-system` | � REAL | `#syssettings-panel` → `/admin/sites/:id/settings` (maintenance + limits ผ่าน metadata.system) |
| ตั้งค่าเกมส์ | `settings-games` | 🟡 PARTIAL | `/admin/games` + `featured_sections` |
| ตั้งค่าโปรโมชั่น | `settings-promo` | 🟡 PARTIAL | `/admin/promotions` |
| ตั้งค่าเว็บไซต์ | `settings-website` | 🟡 PARTIAL | `#lineprov-panel` → `/admin/auth/providers/line` (LINE login) |
| ตั้งค่าสมัคร | `settings-register` | 🟡 PARTIAL | `/admin/auth/policy` |
| ตั้งค่ายอดเสีย | `settings-loss` | 🟡 PARTIAL | `/admin/activity-configs/loss_rebate` + `/admin/rebate/claims` |
| ตั้งค่าคอมมิชชั่น | `settings-commission` | 🟡 PARTIAL | `/admin/activity-configs/commission` + `/admin/commission/claims` |

- [ ] ตั้งค่า > จัดการไลน์ — (mock)
- [ ] ตั้งค่า > ไลน์แจ้งเตือน — (mock)
- [ ] ตั้งค่า > แจ้งเตือนหน้าเว็บ — เพิ่ม/แก้/ลบ ข้อความประกาศ → สมาชิกเห็นบน banner หน้าแรกจริง (panel "📢 แจ้งเตือนหน้าเว็บ")
- [ ] ตั้งค่า > ตั้งค่าระบบ — เปิด/ปิดโหมดปิดปรับปรุง + ตั้งขั้นต่ำ/สูงสุด ฝาก-ถอน + เวลาทำการ ได้จริง (panel "⚙️ ตั้งค่าระบบ") → maintenance banner โผล่หน้าสมาชิก
- [ ] ตั้งค่า > ตั้งค่าเกมส์ — เปิด/ปิดเกม + featured ได้จริง
- [ ] ตั้งค่า > ตั้งค่าโปรโมชั่น — แก้โปรโมชั่นได้จริง
- [ ] ตั้งค่า > ตั้งค่าเว็บไซต์ — ตั้ง LINE login ได้จริง
- [ ] ตั้งค่า > ตั้งค่าสมัคร — ตั้ง policy สมัครได้จริง
- [ ] ตั้งค่า > ตั้งค่ายอดเสีย — ตั้ง rebate + เห็น claims จริง
- [ ] ตั้งค่า > ตั้งค่าคอมมิชชั่น — ตั้ง commission + เห็น claims จริง

---

## 📈 สรุปภาพรวม

| สถานะ | จำนวนหน้า |
|---|---|
| 🟢 REAL | 5 (Dashboard, ข้อมูลสมาชิก, บัญชีรอตรวจ, รายการฝาก, รายการถอน) |
| 🟡 PARTIAL | 38 (มี panel จริงเพิ่ม แต่ยังมี mock ปน) |
| 🔴 MOCK | 4 (ยัง mock ล้วน) |

### 🔴 หน้าที่ยังเป็น MOCK ล้วน (target ถ้าจะทำต่อ)
**รายการเดินบัญชี (2):** รายการโยกเงินอัตโนมัติ, Payment
**ตั้งค่า (2):** จัดการไลน์, ไลน์แจ้งเตือน
> (หน้าที่เหลือผูกกับ LINE provider จริง/Payment gateway — ต้องต่อระบบภายนอก)

### ✅ เพิ่งทำเสร็จ (2026-07-24)
- รายงาน 7 หน้า: แนะนำเพื่อน, โปรโมชั่น/โบนัส, สมาชิกใหม่, กำไรขาดทุน, สมาชิกออนไลน์, VIP, กงล้อ
- เดินบัญชี 3 หน้า: จัดการเครดิต, ธุรกรรมตกค้าง, ตรวจรายการถอน
- (commits 16409a3 / a76b498 / b2a4235 / d8ed690 / 7163ffd)

> 💡 หลายหน้า MOCK สามารถทำเป็นจริงได้เร็ว เพราะ backend มีอยู่แล้ว เช่น รายงานต่างๆ ใช้ `/admin/reports/*` ที่มีแล้ว · จัดการเครดิตใช้ `/admin/members/:id/credit` ที่มีแล้ว
