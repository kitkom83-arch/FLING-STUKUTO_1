# FLING STUKUTO.

เดโม่ Backoffice แบบ Static ใช้ `HTML/CSS/JavaScript` ล้วน

## Static Demo Access

- เปิด `http://localhost:4000/admin` แล้วเข้า Dashboard ได้ทันที
- Backoffice Demo ยังเปิด mock UI ได้แม้ backend ไม่พร้อม
- มี Admin Login modal สำหรับเชื่อม local Admin API เท่านั้น
- Admin token เก็บเฉพาะแท็บปัจจุบันใน `sessionStorage` key `pg77_admin_token`
- ไม่เก็บรหัสผ่านใน browser state
- เชื่อม API แบบ same-origin เฉพาะ `/api`
- ยังไม่ต่อ Database

## ทดสอบ Backoffice Admin API local

1. เปิด `PG77-real-core` ด้วย `npm run dev`
2. ตรวจว่า `/api/health` ผ่านบน Local Backend
3. เปิด Member Demo เพื่อสร้างรายการรอทดสอบ เช่น pending bank, pending deposit หรือ pending withdrawal
4. เปิด Backoffice จาก `http://localhost:4000/admin`
5. กด `Login` บน header แล้ว login admin
6. ที่ Dashboard ใช้ `Quick Test Checklist` กด `Reload all` หรือกด `Reload` รายข้อเพื่อตรวจ backend, login, pending bank/deposit/withdrawal, approved withdrawal waiting mark-paid และ Admin logs
7. เข้า `จัดการสมาชิก > ข้อมูลบัญชีที่รอตรวจสอบ` กด `Reload Pending Bank` แล้วทดสอบ Approve bank account หรือ Reject bank account
8. เข้า `รายการเดินบัญชี > ธุรกรรมฝากเงิน` กด `Reload Deposits`, ใช้ช่องค้นหาเร็ว แล้วทดสอบ Approve deposit หรือ Reject deposit
9. เข้า `รายการเดินบัญชี > ธุรกรรมถอนเงิน` กด `Reload Withdrawals`, ใช้ช่องค้นหาเร็ว แล้วทดสอบ Approve withdrawal, Reject withdrawal หรือ Mark paid
10. เข้า `รายงาน > Admin Logs` กด `Reload Logs`, filter action แล้วเปิด Detail เพื่อตรวจ before/after

หมายเหตุ:

- ยังเป็น local API เท่านั้น ไม่ใช่ production
- ห้ามต่อ production API จาก static demo นี้
- payment/provider/bank API จริงยังไม่ต่อ
- mock fallback ยังมีใน Dashboard และบางหน้าเดิมที่ยังไม่อยู่ใน flow Admin API
- ข้อมูลที่ backend ยังไม่ส่งจะแสดงเป็น `-`, `0.00` หรือ empty state

## วิธีเทสต์เร็วสำหรับ approve flow

1. เปิด backend local ที่ `PG77-real-core` และตรวจ `/api/health`
2. เปิด member demo แล้วสร้าง pending bank, deposit และ withdrawal สำหรับทดสอบ
3. เปิด backoffice จาก `http://localhost:4000/admin` และ login admin
4. ใช้ Dashboard `Quick Test Checklist` กด `Reload all` เพื่อเช็กข้อมูลตั้งต้น
5. ใช้ปุ่ม reload บนหน้า Pending bank accounts, Deposits, Withdrawals, Members และ Admin logs เพื่อโหลดข้อมูลล่าสุดทันที
6. ใช้ช่องค้นหาเร็วด้วย `phone`, `username / userId` หรือ `transactionId` แล้วกด `ค้นหา` หรือ Enter
7. ทดสอบ approve/reject bank, approve/reject deposit, approve/reject withdrawal และ mark-paid withdrawal
8. กลับไปที่ Admin logs แล้วกด `Reload Logs` เพื่อตรวจ action `bank_account.approve`, `deposit.approve`, `withdraw.approve` และ `withdraw.mark_paid`

## อัปเดตรอบนี้

### Banking Scope v1.0.0 (Static Mock)

- เพิ่ม scope `ธนาคาร > สเตทเม้นบัญชีฝาก`
- เพิ่ม scope `ธนาคาร > สเตทเม้นบัญชีถอน`
- เพิ่ม scope `ธนาคาร > จัดการบัญชี`
- เพิ่ม scope `ธนาคาร > ข้อมูลสเตทเม้นธนาคารบัญชีฝาก SMS`
- รองรับ modal เพิ่มบัญชีฝาก / ถอน / รับเงิน / อื่นๆ แบบ mock
- รองรับ modal Device / PIN / CAPTCHA / LINE Connect แบบ mock
- รองรับ Date picker และ Filter mock ในหน้าสเตทเม้นธนาคาร
- หมวดธนาคารยังเป็น static mock
- หมวดธนาคารยังไม่ต่อ API จริง
- หมวดธนาคารยังไม่ต่อ Database

### Member Reward Wallet (Mock)

- เริ่มจัดหน้า `Member Detail > กระเป๋า / รางวัลของลูกค้า` ให้เป็นศูนย์กลางเดียวของ `เครดิตคงเหลือ / เพชร / คูปองรอใช้ / รางวัลรอใช้ / กล่องสุ่มในคลัง / ภารกิจท้าประลอง / ประวัติรับใช้รางวัล`
- Reward Inbox, Coupon Inbox, Box Inventory และ Diamond Wallet ยังเป็น `frontend-only mock`
- ใช้ helper กลางร่วมกันสำหรับ `getRewardDisplayStatus / canClaimReward / claimReward / cancelReward / openLuckyBox`
- คูปองต้องกดใช้ก่อนจึงจะสร้าง reward mock, กล่องสุ่มเปิดจาก inventory ได้, เพชรเข้ากระเป๋าทันที, และเครดิตฟรียังต้องเข้ารายการ `รางวัลรอใช้` ก่อน
- เพิ่ม localStorage persistence สำหรับ `pendingRewards / memberBoxes / memberWallets / ledgerEntries / auditLogs / codeRedeemLogs / challengeMissions`
- ยังไม่มี API จริง / backend จริง / database จริง
- ยังไม่เชื่อมระบบเงินจริง

### Deposit / Withdraw / Bank Flow (Mock)

- เริ่มทำ flow กลาง `ฝาก / ถอน / ธนาคาร / ตรวจเงื่อนไขถอน` ให้ใช้ state กลางเดียวกับ `memberWallets / ledgerEntries / auditLogs / promotion / reward inbox`
- เพิ่ม mock state สำหรับ `depositRequests / withdrawRequests / bankAccounts / pendingWithdrawRewards`
- เพิ่ม withdraw validation mock ผ่าน helper กลาง เช่น `canWithdraw / getWithdrawBlockReasons / approveWithdraw / rejectWithdraw / cancelWithdraw`
- เริ่มผูก `ตั้งค่า > ตั้งค่าระบบ` ให้เป็น source กลางของ `systemDepositSettings / systemWithdrawSettings`
- `canWithdraw` อ่านค่าจาก withdraw settings mock แล้ว เช่น `withdrawEnabled / webWithdrawEnabled / minWithdraw / maxWithdrawPerTime / maxWithdrawPerDay`
- หน้า `เพิ่มรายการฝาก` และ `รายการฝาก mock` อ่าน channel/method จาก deposit settings mock แล้ว และ block ตาม min/max ของแต่ละวิธีฝาก
- อนุมัติฝากจะเพิ่มเข้า `cash wallet` ของสมาชิก, สร้าง `ledger type DEPOSIT`, และเขียน `audit log`
- อนุมัติถอนจะหักจาก `cash wallet`, สร้าง `ledger type WITHDRAW`, และเขียน `audit log`
- หน้า `ธนาคาร > จัดการบัญชี` สามารถเพิ่มบัญชีฝาก/ถอน mock, เปิด/ปิดสถานะ, และเพิ่มทุนบัญชีถอน mock ได้
- ทุกอย่างยังเป็น `frontend-only mock`
- ยังไม่มี API ธนาคารจริง
- ยังไม่มี Database จริง
- ยังไม่เชื่อม Game API จริง

### Dashboard / Reports (Mock)

- Dashboard รอบล่าสุดเป็นการ restore โครงหน้าแรกเดิม แล้วแทรก dynamic summary / latest sections จาก mock state จริง
- หน้ารายงานหลักเริ่มอ่านค่าจาก mock state จริงแล้ว เช่น `depositRequests / withdrawRequests / memberWallets / ledgerEntries / auditLogs / pendingRewards / codeRedeemLogs / codeCenter / bankAccounts`
- มีรายงาน `ภาพรวมระบบ / ฝาก-ถอน / wallet-credit / reward-code / audit`
- `canWithdraw`, Reward Wallet, Code Center, และ cashflow เดิมยังคงเป็น frontend-only mock
- ปุ่ม `Export` ในรายงานยังเป็น mock toast
- ยังไม่มี API จริง / backend จริง / database จริง

### Promotion Calculator Mock

- เพิ่ม Promotion Calculator แบบ mock ใน modal `เพิ่ม/แก้ไขโปรโมชั่น`
- ใช้สำหรับจำลองผลก่อนบันทึก ว่าฝากเท่านี้จะได้โบนัส เครดิตรวม เทิร์น และถอนสูงสุดเท่าไร
- เพิ่มตัวอย่างหลายยอด, ปุ่มยอดเร็ว, และข้อความสรุปแบบภาษาคน
- มีระบบเช็กความเสี่ยงก่อนบันทึก และปิดปุ่ม `บันทึก Mock` เมื่อข้อมูลสำคัญยังไม่ครบ
- ยังไม่มี API จริง
- สูตรคำนวณนี้เป็น mock logic เพื่อรอเชื่อม API/backend จริงภายหลัง

### Settings Games + หมวดเกมพิเศษ (Mock)

- หน้า `ตั้งค่าเกมส์` และ `หมวดเกมพิเศษ` ใช้ mock data ทั้งหมด (frontend-only)
- สถานะเปิด/ปิดเกม และการย้ายเกมเข้าหมวดพิเศษเป็นการจำลองบนหน้าเว็บ ยังไม่เชื่อม API จริง
- หมวดพิเศษเป็นโครงสร้าง mock เพื่อเตรียมต่อ backend/API ภายหลัง
- การเพิ่มเกมเข้าหมวดพิเศษจะไม่ลบเกมจากหมวดหลักเดิม

### Modal Stack + Promotion Game Picker (Mock)

- ใช้ modal stack สำหรับ flow หลัก/ย่อย เช่น ฟอร์มโปรโมชั่น > ดูตัวอย่าง/คำนวณ/เลือกเกม
- ปิด child modal แล้วกลับไปฟอร์มเดิม พร้อมข้อมูลที่กรอกไว้
- ถ้าฟอร์มยังไม่บันทึกและพยายามปิด (X / overlay / ESC) จะขึ้น confirm ก่อน
- เพิ่ม game picker ในฟอร์มโปรโมชั่น รองรับเลือกหมวดหลัก, provider, เกมเฉพาะ และหมวดพิเศษ
- ยังไม่มี API จริง ทุกการเลือกเกมเป็น mock state ใน frontend

### UI Consistency Pass

- ปรับ design token กลางสำหรับ font scale, spacing, radius, button, input และ table density
- ปรับมาตรฐานปุ่ม, card, table, modal, input, badge, tabs, sidebar และ header ให้ขนาดใกล้กันทั้งระบบ
- เพิ่มการล็อก scroll ของหน้าหลักเมื่อ modal เปิด และให้ modal ยาว scroll ภายใน
- ทุกอย่างยังเป็น static mock
- ไม่มี API จริง

### Mobile / Tablet Landscape Support

- Backoffice demo รองรับ desktop และ landscape view
- Portrait view แสดง rotate notice
- ตารางและ modal ใช้ scroll ภายใน
- ยังเป็น static mock ไม่มี API จริง

- เปลี่ยนชื่อระบบเป็น `FLING STUKUTO.`
- ใช้โลโก้ `assets/logo-fling-stukuto.png`
- ลบ/แทนชื่อแบรนด์เก่าใน static mock แล้ว
- ทุกอย่างยังเป็น mock data
- ยังไม่ต่อ API / Database จริง
- เพิ่มหน้า `ตั้งค่า > จัดการไลน์`
- รองรับ tabs `ไลน์บอท / การตั้งข้อความใหม่ / ไลน์แจ้งเตือน`
- รองรับ modal `ตั้งค่าไลน์บอท`
- รองรับ modal `เพิ่มไลน์บอท`
- รองรับ modal `เพิ่มการตั้งข้อความ`
- รองรับ modal `เพิ่มไลน์แจ้งเตือน`
- เพิ่มหน้า `ตั้งค่า > แจ้งเตือนหน้าเว็บ`
- รองรับ tabs `หน้าหลัก / หน้าฝาก / หน้าถอน / แจ้งเตือน VIP / หน้าแนะนำเพื่อน`
- รองรับตารางแจ้งเตือน mock
- รองรับ modal `เพิ่ม/แก้ไขข้อมูลแจ้งเตือนหน้าเว็บ`
- รองรับ modal `ดูรายละเอียด`
- รองรับตั้งค่ายูสเซอร์ในแท็บ VIP และหน้าแนะนำเพื่อน
- เพิ่มหน้า `ตั้งค่า > ตั้งค่าระบบ`
- รองรับ tabs `ระบบฝาก / ระบบถอน / ระบบส่ง Sms MKT`
- รองรับ modal `ตั้งค่าระบบฝาก`
- รองรับ modal `ตั้งค่าระบบถอน`
- รองรับ modal `ตั้งค่าระบบส่ง Sms MKT`
- เพิ่มหน้า `ตั้งค่า > ตั้งค่าเกมส์`
- รองรับหมวดเกม `FISHING / CASINO / SLOT / KENO / TABLE / WHEEL / SPORT`
- รองรับ provider grid mock และ provider detail page
- รองรับ game grid พร้อม toggle เปิด/ปิด mock
- เพิ่มหน้า `ตั้งค่า > ตั้งค่าโปรโมชั่น`
- รองรับตารางโปรโมชั่น mock
- รองรับ modal `เพิ่ม/แก้ไขโปรโมชั่น`
- รองรับ filter / search / export mock
- รองรับ preview promotion modal
- รองรับ Promotion Calculator / Preview Before Save แบบ mock
- เพิ่มหน้า `ตั้งค่า > ตั้งค่าเว็บไซต์`
- รองรับ tabs `ธีม / แบนเนอร์ / เมนูหน้าเว็บ / ตั้งค่าเพิ่มเติม / โลโก้หลังบ้าน / White Label / ลิงค์ดาวน์โหลด / จัดการเพลง / HTML / Script`
- รองรับ color picker mock
- รองรับ upload preview mock
- รองรับ HTML / Script accordion และ policy modal
- เพิ่มหน้า `ตั้งค่า > ตั้งค่ายอดเสีย`
- รองรับ modal `ตั้งค่ายอดเสีย` สำหรับระบบ และ modal `ตั้งค่ายอดเสียแต่ละประเภท`
- รองรับตาราง `% สะสมยอดเสียตามวัน` แบบเพิ่ม/ลบแถว mock
- รองรับ tabs `คาสิโน / ยิงปลา / หวย / สล็อต / กีฬา / ป๊อกเด้ง`
- รองรับ sub tabs `ถอนเข้าเครดิต / ถอนเป็นเงินสด`
- รองรับ modal `ตั้งค่ายอดเสียแต่ละประเภท`
- รองรับ mock persistence หลังบันทึกค่าจาก modal
- เพิ่มหน้า `ตั้งค่า > ตั้งค่าสมัคร`
- รองรับ tabs `เงื่อนไขการสมัคร / ช่องทางการสมัคร / สมัครอื่นๆ`
- รองรับ modal `ตั้งค่าเงื่อนไขการสมัคร`
- รองรับ modal `เพิ่ม/แก้ไขช่องทางการสมัคร`
- รองรับ modal `เพิ่มบัญชี`
- รองรับ upload preview / color picker / toggle / toast แบบ mock
- ยังไม่เชื่อม LINE จริง

- เพิ่ม `จัดการสมาชิก > ข้อมูลสมาชิก`
- เพิ่ม `จัดการสมาชิก > ข้อมูลสมาชิกที่บล็อค`
- เพิ่ม `จัดการสมาชิก > ข้อมูลบัญชีที่รอตรวจสอบ`
- เพิ่ม `รายละเอียดสมาชิก`
- เพิ่ม `Modal ตรวจ OTP`
- เพิ่ม `Modal อนุมัติ/ไม่อนุมัติบัญชี`
- เพิ่ม `Filter บัญชีธนาคาร`
- เพิ่ม `Column chooser`
- เพิ่ม `ประวัติสมาชิก`
- เพิ่ม `จัดการบัญชี`
- เพิ่ม `จัดการเครดิต`
- เพิ่ม `CRM ส่งข้อความ`
- เพิ่ม mock modals ที่เกี่ยวกับสมาชิก
- เพิ่มเมนู `รายการเดินบัญชี`
- เพิ่ม `ธุรกรรมฝากเงิน`
- เพิ่ม `ธุรกรรมตกค้าง`
- เพิ่ม `สรุปยอดเงินในบัญชี`
- เพิ่ม `modal เพิ่มรายการฝาก`
- เพิ่ม `modal ย้ายรายการฝากทั้งหมด`
- เพิ่ม `รายการเดินบัญชี > รายการถอน`
- เพิ่ม `ธุรกรรมถอนเงิน`
- เพิ่ม `สรุปยอดเงินในบัญชี` สำหรับฝั่งถอน
- เพิ่ม `KPI รายการถอน`
- เพิ่ม `Modal ตรวจสอบเครดิต`
- เพิ่ม `Modal เพิ่มทุนรายการถอน`
- เพิ่ม `Modal ค่าเฉลี่ยบุคคลรายวัน`
- เพิ่ม `รายการเดินบัญชี > จัดการเครดิต`
- เพิ่ม `จัดการเครดิต`
- เพิ่ม `จัดการโบนัส`
- เพิ่ม `จัดการเทิร์น`
- เพิ่ม `จัดการแต้ม`
- เพิ่ม `จัดการกล่องสุ่ม`
- เพิ่ม `จัดการยอดแนะนำเพื่อน`
- เพิ่ม `รายการเดินบัญชี > รายจ่าย`
- เพิ่ม `หน้ารายจ่าย`
- เพิ่ม `ประเภทรายจ่าย`
- เพิ่ม `เพิ่มรายจ่าย`
- เพิ่ม `Date picker / Date range picker`
- เพิ่ม mock interaction สำหรับ `ประเภทรายจ่าย`, `เพิ่มรายจ่าย`, `Export`, `ค้นหา`, `บันทึก`, `เพิ่ม/ลบแถว`, และ `ปรับราคา`
- เพิ่ม `รายการเดินบัญชี > เพิ่มรายการฝาก` จาก sidebar
- เพิ่ม `รายการเดินบัญชี > รายการโยกเงินอัตโนมัติ`
- เพิ่ม mock `Date picker` และ `Filter modal` สำหรับหน้า `รายการโยกเงินอัตโนมัติ`
- เพิ่ม `รายการเดินบัญชี > ตรวจรายการถอน`
- เพิ่ม `รายการเดินบัญชี > Payment`
- เพิ่ม top tabs, sub tabs, filter dropdown, modal เพิ่มบัญชีรับเงิน, และ error toast สำหรับหน้า `Payment`
- เพิ่มหมวด `ธนาคาร`
- เพิ่ม `ธนาคาร > สเตทเม้นบัญชีฝาก`
- เพิ่ม mock `Date range picker` และ `Filter modal` สำหรับหน้า `สเตทเม้นบัญชีฝาก`
- เพิ่ม `ธนาคาร > สเตทเม้นบัญชีถอน`
- เพิ่ม mock `Date range picker` และ `Filter modal` สำหรับหน้า `สเตทเม้นบัญชีถอน`
- เพิ่ม `ธนาคาร > จัดการบัญชี`
- เพิ่ม `ธนาคาร > ข้อมูลสเตทเม้นธนาคารบัญชีฝาก SMS`
- เพิ่ม top tabs / sub tabs / modal / action menu mock สำหรับหมวด `ธนาคาร`
- เพิ่มหน้า `บริการเสริม > ระบบแนะนำเพื่อน`
- เพิ่มหน้า `บริการเสริม > แรงกิ้ง`
- เพิ่มหน้า `บริการเสริม > เช็คอิน`
- เพิ่มหน้า `บริการเสริม > กงล้อ`
- เพิ่มหน้า `บริการเสริม > ส่งข้อความ`
- เพิ่มหน้า `บริการเสริม > กิจกรรมแจกแต้ม`
- เพิ่มหน้า `บริการเสริม > คูปอง`
- เพิ่มหน้า `บริการเสริม > บทความ`
- เพิ่มหน้า `บริการเสริม > ร้านค้า`
- เพิ่มหน้า `บริการเสริม > กล่องสุ่ม`
- เพิ่มหน้า `บริการเสริม > ทัวร์นาเมนต์`
- เพิ่มหน้า `บริการเสริม > สร้างโค้ด`
- เพิ่มหน้า main `กิจกรรมเช็คอิน`
- เพิ่ม modal `ตั้งค่ากิจกรรมเช็คอิน`
- เพิ่มแท็บ `ข้อมูลกงล้อ / รางวัล / กระเป๋ากงล้อ`
- รองรับแท็บ `ส่งข้อความ SMS` และ `SMS AUTO`
- รองรับตาราง `กิจกรรมแจกแต้ม`
- รองรับตาราง `ระบบคูปอง`
- รองรับตาราง `บทความ mock`
- รองรับ tabs `รายการแลกสินค้า / สินค้า / แบนเนอร์`
- รองรับตาราง `สินค้า mock`
- รองรับ tabs `รายการกล่องสุ่ม / แบนเนอร์`
- รองรับ card `ตั้งค่าทัวร์นาเมนต์`
- รองรับ modal `เพิ่ม/แก้ไขกิจกรรม`
- รองรับ modal `เพิ่ม/แก้ไขคูปอง`
- รองรับ modal `เพิ่ม/แก้ไขบทความ`
- รองรับ modal `เพิ่ม/แก้ไขสินค้า`
- รองรับ modal `เพิ่ม/แก้ไขแบนเนอร์`
- รองรับ modal `เพิ่ม/แก้ไขกล่องสุ่ม`
- รองรับ modal `ตั้งค่าทัวร์นาเมนต์`
- รองรับ form `เพิ่ม/แก้ไขกิจกรรมทัวร์นาเมนต์`
- รองรับ modal `ตั้งค่ารางวัล`
- รองรับ `ตั้งค่าแลกเปลี่ยน mock`
- รองรับ modal `รายละเอียดคูปอง + ประวัติการใช้งาน`
- รองรับ `editor mock`
- รองรับ `slug/tag mock`
- รองรับ `upload logo mock`
- รองรับ mock `dropdown / toggle / multi-select วันที่รับได้`
- รองรับ mock `dropdown / toggle / reward blocks / pagination / search`
- เพิ่ม modal `ตั้งค่ากงล้อ`
- เพิ่ม modal `ตั้งค่ารางวัลกงล้อ`
- เพิ่ม modal `ตั้งค่ากระเป๋ากงล้อ ถอนเครดิต/ถอนเงินสด`
- เพิ่ม mock `dropdown / toggle / game selector / color field / reward table`
- เพิ่ม mock dropdown/toggle/game selector/editor
- มี tabs:
  - `ตั้งค่าแรงกิ้ง`
  - `ตั้งค่าแบนเนอร์`
  - `ตั้งค่าคำนวณแรงกิ้ง`
- เป็น Static Mock และยังไม่ต่อ API/DB
- ยังไม่ต่อ API / Database
- หน้ากงล้อยังไม่ต่อ API / Database
- ข้อมูลกงล้อทั้งหมดใช้ mock data ใน `app.js`
- หน้าส่งข้อความทั้งหมดใช้ mock data
- หน้าส่งข้อความยังไม่ต่อ API / Database จริง
- หน้ากิจกรรมแจกแต้มทั้งหมดใช้ mock data
- หน้ากิจกรรมแจกแต้มยังไม่ต่อ API / Database จริง
- หน้าคูปองทั้งหมดใช้ mock data
- หน้าคูปองยังไม่ต่อ API / Database จริง
- หน้าบทความทั้งหมดใช้ mock data
- หน้าบทความยังไม่ต่อ API / Database จริง
- หน้าร้านค้าทั้งหมดใช้ mock data
- หน้าร้านค้ายังไม่ต่อ API / Database จริง
- หน้ากล่องสุ่มทั้งหมดใช้ mock data
- หน้ากล่องสุ่มยังไม่ต่อ API / Database จริง
- หน้าทัวร์นาเมนต์ทั้งหมดใช้ mock data
- หน้าทัวร์นาเมนต์ยังไม่ต่อ API / Database จริง
- หน้า `สร้างโค้ด / Code Center` ใช้ mock data ทั้งหมด
- รองรับ campaign ประเภท `เครดิตฟรี / เพชร / คูปอง / กล่องสุ่ม / โค้ดท้าประลอง / เพิ่มเทิร์น / ลดเทิร์น`
- รองรับสร้างโค้ดเดี่ยวและสร้างหลายโค้ดอัตโนมัติแบบ mock
- รองรับ redeem code จากหน้า member detail
- รองรับกำหนด `กลุ่มลูกค้า` ก่อนใช้โค้ด
- เครดิตฟรีต้องเลือกเกมที่ใช้ฟรีเครดิตเล่นได้ก่อนบันทึก และจะเก็บ `gameSelection / resolvedGames` ลง campaign + pending reward
- เพชรจะเข้ากระเป๋าทันที, กล่องสุ่มจะเข้าคลังทันที, ส่วนเครดิตฟรี/คูปอง/เพิ่มเทิร์น/ลดเทิร์น/โค้ดท้าประลอง จะเข้า `รางวัลรอใช้`
- หน้า member detail มีศูนย์กลางรางวัลสำหรับดู coupon / pending reward / diamond / box inventory / challenge mission / reward history ในจุดเดียว
- เพิ่มเทิร์น/ลดเทิร์นต้องเลือกโปรโมชั่นที่ใช้ร่วมได้อย่างน้อย 1 โปร, ใช้ได้เฉพาะตอนมี `active promotion` ที่ตรงกัน และต้องใช้ก่อนเริ่มเดิมพัน
- โค้ดท้าประลองต้องเลือกโปรโมชั่นที่ใช้ร่วมได้อย่างน้อย 1 โปร, ใช้ได้เฉพาะหลังรับโปรแต่ก่อนเริ่มเดิมพัน และจะสร้าง mission mock ก่อนค่อยไปรอจ่ายตอนถอนเมื่อ complete
- promotion selector ของ Code Center ดึงจาก promotion mock list ปัจจุบันในหน้า `ตั้งค่า > ตั้งค่าโปรโมชั่น`
- ยังไม่เชื่อม API/backend จริง และยังเป็น frontend-only mock

## วิธีทดสอบ Code Center

1. เปิดเมนู `บริการเสริม > สร้างโค้ด`
2. สร้างโค้ด `เครดิตฟรี` แล้วกด `เลือกเกม` เพื่อเลือก `หมวดหลัก / Provider / เกมเฉพาะ / หมวดพิเศษ`
3. ถ้าไม่เลือกเกมแล้วกดบันทึก ต้องถูก validation block
4. บันทึก campaign แล้วเปิดหน้า member detail ของสมาชิก mock
5. กรอกโค้ดเครดิตฟรี ตรวจว่าเข้า `Reward Inbox / รางวัลรอใช้` ก่อน ไม่เข้ากระเป๋าทันที
6. กดใช้สิทธิ์จาก Reward Inbox แล้วตรวจว่ารายละเอียดระบุเกมที่เครดิตฟรีเล่นได้
7. สร้างโค้ด `เพชร` แล้วกรอกใน member detail ตรวจว่าเพชรเข้า wallet ทันที พร้อมมี ledger / audit / redeem log
8. สร้างโค้ด `กล่องสุ่ม` แล้วกรอกใน member detail ตรวจว่ากล่องเข้าคลังทันที และเห็นจำนวนกล่องใน member detail
9. สร้างโค้ด `โค้ดท้าประลอง` แล้วเลือกโปรโมชั่นที่ใช้ร่วมได้อย่างน้อย 1 โปร
10. กรอกโค้ดท้าประลอง ตรวจว่าเข้า `รางวัลรอใช้` ก่อน และเห็นโปรที่ใช้ร่วมได้ / เทิร์นที่เพิ่ม / รางวัลเมื่อทำถึง
11. สร้างโค้ด `เพิ่มเทิร์น` แล้วเลือกโปรอย่างน้อย 1 รายการ เช่น `BN-002 + BN-003`
12. ใน member detail ตั้ง `active promotion` เป็น `BN-002`, redeem โค้ดเพิ่มเทิร์น แล้วกดใช้ ต้องเพิ่มเทิร์นเข้าโปร mock ทันที
13. เปลี่ยน active promotion เป็นโปรที่ไม่ได้เลือก หรือกด `รับโปรโมชั่นอื่น` แล้วลองใช้อีกครั้ง ต้องโดน block
14. กด `เริ่มเดิมพัน mock` แล้วลองใช้โค้ดเพิ่มเทิร์น/ลดเทิร์น/โค้ดท้าประลอง ต้องโดน block
15. สร้างโค้ด `ลดเทิร์น` แล้วเลือก `BN-002`, redeem และกดใช้ ต้องลดเทิร์นลงได้และไม่ติดลบ
16. สร้างโค้ด `โค้ดท้าประลอง` เลือกโปรโมชั่นจาก list ปัจจุบัน แล้วใช้ก่อนเดิมพันกับโปรที่ตรง ต้องสร้าง mission mock สำเร็จ
17. กด `จำลองทำภารกิจสำเร็จ` แล้วตรวจว่าเกิดยอด `รางวัลท้าประลองรอจ่ายตอนถอน`
18. refresh หน้าแล้ว campaign / redeem code / redeem log / pending reward / challenge mission / member boxes / wallet / ledger / audit log ต้องยังอยู่
- มี tabs: `เงื่อนไขการคำนวณ`, `กระเป๋าแนะนำเพื่อน`, `แนะนำเพื่อนรับเครดิตฟรี`
- ยังเป็น Static Mock
- ยังไม่ต่อ API จริง
- ยังไม่ต่อ Database
- หน้าตั้งค่าระบบทั้งหมดใช้ mock data
- หน้าตั้งค่าระบบยังไม่ต่อ API / Database จริง
- หน้าตั้งค่าเกมส์ทั้งหมดใช้ mock data
- หน้าตั้งค่าเกมส์ยังไม่ต่อ API / Database จริง
- หน้าตั้งค่าโปรโมชั่นทั้งหมดใช้ mock data
- หน้าตั้งค่าโปรโมชั่นยังไม่ต่อ API / Database จริง
- หน้าตั้งค่าเว็บไซต์ทั้งหมดใช้ mock data
- หน้าตั้งค่าเว็บไซต์ยังไม่ต่อ API / Database จริง
- เพิ่มหน้า `ตั้งค่า > ตั้งค่าคอมมิชชั่น`
- รองรับการ์ดสรุประบบ, แท็บประเภทเกม, ช่องทางการรับยอด และกฎกิจกรรมแบบ mock
- รองรับ modal `ตั้งค่าคอมมิชชั่น` และ `ตั้งค่าคอมมิชชั่นแต่ละประเภท`
- หน้าตั้งค่าคอมมิชชั่นทั้งหมดใช้ mock data
- หน้าตั้งค่าคอมมิชชั่นยังไม่ต่อ API / Database จริง
- เพิ่ม mock ledger summary กลางสำหรับหมวด `ธนาคาร` และ `รายการเดินบัญชี`
- เพิ่ม `ธนาคาร > สเตทเม้นบัญชีฝาก` พร้อม search / filter / export / mock rows
- เพิ่ม `ธนาคาร > สเตทเม้นบัญชีถอน` พร้อม search / filter / export / mock rows
- เพิ่ม `ธนาคาร > จัดการบัญชี` พร้อม tabs, ตารางบัญชีฝาก mock, modal เพิ่มบัญชีฝาก และ action menu mock
- เพิ่ม `ธนาคาร > ข้อมูลสเตทเม้นธนาคารบัญชีฝาก SMS` พร้อม mock rows
- เพิ่ม `รายการเดินบัญชี > รายการฝาก` พร้อม mock data 5 แถว และ modal เพิ่มรายการฝาก mock
- เพิ่ม `รายการเดินบัญชี > รายการถอน` พร้อม mock data 5 แถว, อนุมัติ/ยกเลิก/ดูรายละเอียด
- เพิ่ม `สรุปยอดเงินในบัญชี > เพิ่มทุนบัญชีถอน` พร้อม modal เพิ่มทุนและอัปเดต summary แบบ mock
- เพิ่ม `รายการเดินบัญชี > จัดการเครดิต` พร้อม tabs `จัดการเครดิต / โบนัส / เทิร์น / แต้ม / กล่องสุ่ม / ยอดแนะนำเพื่อน`
- เพิ่ม mock state กลาง `wallet summary / ledger entries / audit log`
- ผูกบาง action กับ ledger/audit แล้ว เช่น `เพิ่มรายการฝาก`, `อนุมัติถอน`, `ยกเลิกถอน`, `เพิ่มบัญชีฝาก`, `เพิ่มทุนบัญชีถอน`
- เพิ่มฟอร์ม `เพิ่มเครดิต / ลบเครดิต / โบนัส / เทิร์น / แต้ม / กล่องสุ่ม / ยอดแนะนำเพื่อน` พร้อม validation และ history table
- เพิ่ม section `Audit Log` สำหรับดู admin action สำคัญแบบ mock
- ทั้งหมดเป็น frontend-only mock state
- ยังไม่มี API จริง / Database จริง / เชื่อมธนาคารจริง / Payment Gateway จริง / Game API จริง

## Agent Fix v0.10.0

- แก้ dropdown `จัดการเครดิต` ในหน้ารายละเอียดสมาชิกให้เปิดได้จริง
- แก้ routing/sidebar หมวด `ธนาคาร` ให้มี submenu และ active state แยกตามหน้า
- เพิ่ม toolbar `date range / filter / export / search` ให้หน้าธนาคาร
- แก้ `CHECK CREDIT` ในรายการเดินบัญชีให้เปิด modal ตรวจเครดิตจริง
- แก้หน้า `รายจ่าย` ให้มีฟอร์ม ตาราง action mock และข้อความ `รวม 0.00 บาท`
- เติมรายงาน minimal structure ให้หน้า report สำคัญไม่เป็น shell โล่ง
- ยังเป็น Static Mock ทั้งหมด ไม่ต่อ API และไม่ต่อ Database
