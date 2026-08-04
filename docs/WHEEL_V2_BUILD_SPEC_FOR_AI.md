# สเปคสร้างกงล้อรุ่นใหม่ (Wheel V2) — พร้อมเสียบกับ FLING77 backend

> ไฟล์นี้คือ "คำสั่ง/สเปค" สำหรับส่งให้ AI สร้างคอมโพเนนต์วงล้อ (Wheel) รุ่นใหม่
> ที่ต่อกับ backend PG77/FLING77 ได้ทันที **โดยไม่ต้องแก้ backend เลย**
> backend + API ทำงานพร้อมแล้ว (ทดสอบหมุนจริงผ่าน 2026-08-04)

---

## 🎯 โจทย์ (คัดลอกส่วนนี้ไปให้ AI ได้เลย)

สร้างคอมโพเนนต์ **"วงล้อนำโชค" (Lucky Wheel)** สำหรับเว็บ member ของเรา (FLING77)
ที่เป็น **วงกลมหมุนได้จริง** (ไม่ใช่ตาราง/กริด) มีเข็มชี้ หมุนแล้วค่อย ๆ ช้าลงจนหยุดที่ช่องรางวัลที่ backend เลือก

**ข้อกำหนดสำคัญ:**
1. **frontend ต้องไม่เลือกผลรางวัลเอง** — ต้องยิง API แล้วรอ `prizeIndex` จาก backend เท่านั้น แล้วหมุนวงล้อไปหยุดที่ index นั้น (anti-cheat: ผลถูกเลือกฝั่ง server)
2. เป็น **standalone HTML/JS หรือ web component** ที่ฝังใน `src/fling-home-ui/` ได้ (vanilla JS ดีสุด — ไม่ต้อง build) หรือถ้าใช้ Canvas/SVG/Phaser ก็ได้แต่ต้อง build เป็น static
3. **mobile-first** — ต้องสวยและใช้ได้ดีบนมือถือแนวตั้ง (เว็บ member เป็น mobile)
4. **ต้องส่ง header 2 ตัวทุก request:** `Authorization: Bearer <member_token>` + `X-Site-Code: FLING77`
5. รับ member token จาก `localStorage.getItem('pg77_member_token')`
6. base API = `window.location.origin + '/api'` (เช่น `https://fling77.duckdns.org/api`)

**สไตล์:** ธีมมืด (dark) + สีทอง `#f5b301` (สีแบรนด์), ฟอนต์ Kanit, มุมมน, เงานุ่ม

---

## 🔌 API Contract (พร้อมใช้ — อย่าแก้ backend)

### 1) GET `/api/member/wheel/config` — โหลดข้อมูลวงล้อ
**Headers:** `Authorization: Bearer <token>`, `X-Site-Code: FLING77`

**Response 200:**
```json
{
  "success": true,
  "data": {
    "campaignId": "wheel_main",
    "name": "กงล้อนำโชค",
    "status": "active",
    "costType": "point",          // "point" | "ticket" | "free" — ค่าที่ต้องจ่ายต่อ 1 หมุน
    "costAmount": 10,             // จำนวน (ถ้า free = 0)
    "dailySpinLimit": 100,
    "remainingSpinsToday": 97,    // เหลือหมุนวันนี้
    "memberBalance": { "points": 70, "tickets": 5, "credit": 0 },
    "rewards": [                  // ช่องรางวัลบนวงล้อ (เรียงตาม sortOrder = ตำแหน่งช่อง)
      { "id": "wheel_reward_1", "label": "Credit 10", "type": "credit",
        "displayValue": "10 credit", "segmentColor": "#c41d1d",
        "imageUrl": null, "sortOrder": 1 }
      // ... 8 ช่อง
    ],
    "rulesText": "กติกา...",
    "serverTime": "2026-08-04T..."
  }
}
```
> **สำคัญ:** จำนวนช่องวงล้อ = `rewards.length` (ตอนนี้ 8). ลำดับช่องเรียงตาม array index (sortOrder asc). `type` = credit/point/ticket/physical/no_reward.

### 2) POST `/api/member/wheel/spin` — หมุน 1 ครั้ง
**Headers:** เหมือนข้างบน + `Content-Type: application/json`
**Body:** `{}` (ว่าง! ห้ามส่ง rewardId/prizeIndex — backend จะ reject ถ้าส่งมา)

**Response 201 (สำเร็จ):**
```json
{
  "success": true,
  "data": {
    "spinId": "cms...",
    "rewardId": "wheel_reward_2",
    "prizeIndex": 1,              // ← index ช่องที่วงล้อต้องหยุด (0-based ตรงกับ rewards[])
    "reward": { "label": "Credit 50", "type": "credit", "amount": 50, "displayValue": "50 credit" },
    "remainingSpinsToday": 96,
    "balanceAfter": { "points": 60, "tickets": 5, "credit": 50 }
  }
}
```
> **หัวใจ:** เอา `prizeIndex` มาคำนวณมุมหมุนให้เข็มไปหยุดที่ `rewards[prizeIndex]` แล้วโชว์ `reward.label`

**Response 400 (หมุนไม่ได้):**
```json
{ "success": false, "message": "Not enough points" }   // แต้ม/ตั๋วไม่พอ
{ "success": false, "message": "Daily spin limit reached" }  // ครบโควตาวันนี้
{ "success": false, "message": "Campaign not active" }
```
> ต้องจับ error แล้วโชว์ message ให้ member (เช่น "แต้มไม่พอ" / "ครบโควตาแล้ว")

### 3) GET `/api/member/wheel/history?limit=20` — ประวัติหมุน (optional)
### 4) GET `/api/member/wheel/my-rewards` — รางวัลที่ได้ (optional)

---

## 🧩 จุดเสียบเข้าระบบ (integration points)

- **ฝังที่ไหน:** ปุ่ม "🎡 กงล้อ" ใน [src/fling-home-ui/index.html](../src/fling-home-ui/index.html) sidebar
  - ตอนนี้เปิด popup ตาราง 8 ช่องใน [src/fling-home-ui/extras.js](../src/fling-home-ui/extras.js) (`renderWheel`) — **ให้แทนที่ตรงนี้ด้วยวงล้อจริง**
- **helper ที่มีให้ใช้แล้วใน extras.js:** `apiGet(path)`, `apiPost(path, body)` (จัดการ token + X-Site-Code + parse `data` ให้อัตโนมัติ), `toast(msg)`, `refreshWallet()`
- **เกม Phaser เก่า** อยู่ที่ [apps/lucky-wheel-game/](../apps/lucky-wheel-game/) เสิร์ฟที่ `/member/lucky-wheel` — ใช้เป็น reference ได้ (มี wheelApi.ts ต่อ API เดียวกัน) แต่พี่บอกเลิกใช้แล้ว จะสร้างใหม่

## ✅ Acceptance (ทดสอบว่าเสร็จ)
1. โหลด config → วงล้อโชว์ช่องรางวัลตรงกับ `rewards[]` (จำนวน/สี/label)
2. กด SPIN → ยิง POST /spin (body ว่าง) → วงล้อหมุนไปหยุดที่ `prizeIndex` เป๊ะ → โชว์ `reward.label`
3. แต้ม/โควตาอัปเดตจาก `balanceAfter` + `remainingSpinsToday`
4. error (แต้มไม่พอ/ครบโควตา) → โชว์ message ไม่ crash
5. สวยบนมือถือแนวตั้ง

## ⚙️ หมายเหตุ economy (ปัจจุบัน)
- costType = `point`, costAmount = `10` → หมุน 1 ครั้ง = 10 แต้ม. member ใหม่มี 0 แต้ม → กดแล้วขึ้น "Not enough points"
- ถ้าอยากให้ลูกค้าใหม่หมุนฟรี: เปลี่ยน campaign เป็น `costType: free` (แก้ที่ admin หรือ DB — ไม่เกี่ยว frontend)
- **UI ตอนนี้เขียน "หมุนฟรี" แต่ config จริง = point → ไม่ตรงกัน** ควรให้ UI อ่าน costType จาก config มาแสดงจริง
