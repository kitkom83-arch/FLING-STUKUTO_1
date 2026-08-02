# FLING / PG77 — Home Lobby Preview (standalone)

หน้าเว็บ **ตัวอย่าง (mockup)** ที่ทำโครงสร้าง/เลย์เอาต์ตามภาพ home page preview
แต่เปลี่ยนแบรนด์เป็น **FLING / PG77** และใช้ชุดสีธีมจากสเปกในโปรเจกต์
(navy `#06111c` + lime `#a7d93b` + gold `#d8a63a`) เน้น **มือถือลื่นไหล**

> ไฟล์ชุดนี้ **แยกอิสระ ไม่แตะโค้ดเดิม** ของโปรเจกต์เลย เอาไปดู/ปรับต่อได้ตามสบาย

## ไฟล์
- `index.html` — โครงหน้า (sidebar ซ้าย / top bar / เนื้อหา / แชทขวา / bottom nav)
- `styles.css` — สไตล์ + CSS variables ธีม + responsive (desktop → tablet → phone)
- `app.js` — mock data (เกม/แชท/กีฬา) + interaction (drawer, chat, tabs)

## วิธีเปิดดู
เปิดไฟล์ `index.html` ด้วยเบราว์เซอร์ได้เลย (double-click) — ไม่ต้อง build
หรือรันเซิร์ฟเวอร์เล็กๆ:

```powershell
cd fling-home-preview
python -m http.server 5599
# เปิด http://localhost:5599
```

## จุดที่ออกแบบมาให้แก้ต่อง่าย
- **สีทั้งหมด** อยู่ใน `:root { --v2-* }` ที่หัวไฟล์ `styles.css` — เปลี่ยนที่เดียวเปลี่ยนทั้งหน้า
- **รายการเกม / แชท / กีฬา** เป็น array ใน `app.js` แก้ข้อความได้ตรงๆ
- รูปเกม/ตัวการ์ตูนต้นฉบับเป็นงานลิขสิทธิ์ จึงใช้ **placeholder** (gradient + emoji)
  แทนไว้ก่อน เปลี่ยนเป็นรูปจริงได้ที่ `.rail-card / .cat-card / .game-card`

## Responsive
- **Desktop (>1100px):** 3 คอลัมน์ (เมนูซ้าย · เนื้อหา · แชทขวา)
- **Tablet (≤1100px):** แชทขวายุบเป็นปุ่ม 💬 เลื่อนเข้ามาจากขวา
- **Phone (≤760px):** เมนูซ้ายเป็น drawer (☰), มี **bottom nav** (Menu/Explore/Home/Sports/Chats),
  rail เลื่อนแนวนอนแบบ snap, รองรับ safe-area (notch), ระยะแตะ ≥44px
