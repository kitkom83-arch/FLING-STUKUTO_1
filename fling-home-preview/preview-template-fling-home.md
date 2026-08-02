# PREVIEW TEMPLATE — FLING / PG77 Home Lobby (standalone)

> เทมเพลตหน้า **Home Lobby** แบบ standalone (HTML/CSS/JS ล้วน ไม่มี framework/ไม่ต้อง build)
> โครงสร้างเลียนแบบหน้า "HOME PAGE PREVIEW" รีแบรนด์เป็น **FLING / PG77**
> ใช้ชุดสีธีมจากโปรเจกต์ (navy + lime + gold) และ **เน้นแสดงผลบนมือถือให้ลื่นไหล**
>
> เอกสารนี้อธิบายว่าเทมเพลตประกอบด้วยอะไร + แก้/นำไปใช้ต่อยังไง
> (ตัวเทมเพลต **แยกอิสระ ไม่แตะโค้ดเดิม** ของโปรเจกต์)

---

## 1. ไฟล์ในเทมเพลต

| ไฟล์ | หน้าที่ |
|---|---|
| `index.html` | โครงหน้า: sidebar ซ้าย · top bar · เนื้อหากลาง · แชทขวา · bottom nav (มือถือ) |
| `styles.css` | สไตล์ทั้งหมด + CSS variables ธีม + responsive (desktop → tablet → phone) |
| `app.js` | ข้อมูลจำลอง (เกม/แชท/กีฬา) + interaction (drawer, chat, tabs, drag-scroll) |
| `README.md` | วิธีเปิดดู / รันเซิร์ฟเวอร์ |
| `preview-template-fling-home.md` | ไฟล์นี้ — สเปก/คู่มือเทมเพลต |

**เปิดดู:** ดับเบิลคลิก `index.html` หรือ
```powershell
cd fling-home-preview
python -m http.server 5599   # เปิด http://localhost:5599
```

---

## 2. ชุดสีธีม (แก้ที่เดียว เปลี่ยนทั้งหน้า)

อยู่ที่ `:root { ... }` หัวไฟล์ `styles.css`

### Layer A — ธีมหลัก (`--color-*`)
| ตัวแปร | ค่า |
|---|---|
| `--color-primary` | `#e0a116` (ทอง) |
| `--color-primary-dark` | `#b47a00` |
| `--color-secondary` | `#4f6d5a` |
| `--color-bg` | `#121110` |
| `--color-text` | `#ffffff` |
| `--color-muted` | `#a8bac7` |

### Layer B — หน้าโฮม (`--v2-*`)
| ตัวแปร | ค่า | ใช้ทำอะไร |
|---|---|---|
| `--v2-bg` | `#06111c` | พื้นหลังหน้าโฮม |
| `--v2-surface` | `#0a2231` | พื้นการ์ด |
| `--v2-surface-2` | `#10364a` | พื้นผิวรอง |
| `--v2-lime` | `#a7d93b` | accent หลัก (ปุ่ม/ไฮไลต์พื้นใหญ่) |
| `--v2-lime-bright` | `#4bea15` | **สีไอคอน** (สดกว่า สำหรับองค์ประกอบเล็ก) |
| `--v2-gold` | `#d8a63a` | accent รอง (เงิน/VIP/รางวัล) |
| `--v2-text` | `#ffffff` | ตัวหนังสือหลัก |
| `--v2-muted` | `#a8bac7` | ตัวหนังสือจาง |
| `--v2-danger` | `#ff4d6d` | แดง/แจ้งเตือน |

> อยากเปลี่ยนธีม (เช่น แดง-ทอง) แก้แค่ค่าพวกนี้ ทั้งหน้าจะเปลี่ยนตาม

---

## 3. โครงสร้างเลย์เอาต์ (ตามภาพต้นฉบับ)

```
┌──────────┬───────────────────────────────┬──────────┐
│ SIDEBAR  │  TOP BAR (pills · ยอดเงิน ·    │  CHAT    │
│  ซ้าย    │   ค้นหา · โปรไฟล์)            │  ขวา     │
│          ├───────────────────────────────┤          │
│ โลโก้    │  rail เกมแจ็คพอต (เลื่อนได้)   │ Online   │
│ การ์ดโปรฯ│  HERO: รับ 1000FS + ฿50,000   │ Chat /   │
│ Refer    │  แท็บหมวด (เลื่อนได้)          │ Rules    │
│ เมนู     │  การ์ด CRASH/LIVE/ROULETTE... │ ข้อความ  │
│ Casino   │  กริดเกม + View All           │ ช่องพิมพ์│
│ + Other  │  Sports                       │          │
│ Community│                               │          │
└──────────┴───────────────────────────────┴──────────┘
                 ▼ มือถือ ▼
   sidebar → drawer (☰) · chat → ปุ่ม 💬 เลื่อนเข้า
   + BOTTOM NAV: Menu / Explore / Home / Sports / Chats
```

---

## 4. ไอคอน (Phosphor Icons)

- โหลดผ่าน CDN: `<script src="https://unpkg.com/@phosphor-icons/web"></script>`
- ใช้แบบ fill: `<i class="ph-fill ph-<ชื่อ>"></i>` (เส้นบาง: `ph ph-<ชื่อ>`)
- สีไอคอน accent = `--v2-lime-bright` (`#4bea15`)
- License: **MIT** (ใช้ฟรี เชิงพาณิชย์ได้)
- ตัวอย่างที่ใช้: `ph-poker-chip`, `ph-compass`, `ph-fire`, `ph-diamond`,
  `ph-cards`, `ph-rocket-launch`, `ph-crown`, `ph-gift`, `ph-coins`, `ph-house`,
  `ph-chat-circle-dots`, `ph-magnifying-glass`, `ph-x-logo`, `ph-telegram-logo`
- emoji ที่ยังเหลือ = "อาร์ตรูปเกม/มาสคอต" (🦏 💰 💎 และไอคอนในการ์ดเกม) เป็น
  **placeholder แทนรูปจริง** เปลี่ยนเป็นรูปเกมของจริงได้ที่ `.rail-card / .cat-card / .game-card`

---

## 5. Interaction (ใน `app.js`)

- **Drag-to-scroll** — แถบที่มี class `drag-scroll` (pills บน, tabs หมวด, rail แจ็คพอต)
  - คอม: ลากเมาส์ค้างเลื่อน + หมุน scroll wheel เลื่อนแนวนอน
  - มือถือ: ปัดนิ้ว (snap)
  - กันคลิกพลาดตอนลาก (ลากเกิน 6px ไม่ยิงคลิก)
- **Drawer** เมนูซ้าย (เปิดด้วย ☰ / bottom-nav "Menu", ปิดด้วยพื้นหลัง/✕/Esc)
- **Chat** เลื่อนเข้าจากขวา (ปุ่ม 💬 / bottom-nav "Chats")
- **Tabs/Nav/Bottom-nav** สลับสถานะ active
- **Chat form** พิมพ์แล้วส่งข้อความจำลองเข้าห้องได้

---

## 6. จุดแก้ข้อมูล (array ใน `app.js`)

| ต้องการแก้ | ที่ |
|---|---|
| การ์ดหมวดใหญ่ (CRASH/LIVE/ROULETTE/LIMBO) | ตัวแปร `cats` |
| รายชื่อเกม Slots / New releases | `fillGrid("slotsGrid", [...])` / `"newGrid"` |
| คู่บอล/ราคาต่อรอง | ตัวแปร `games` (ส่วน sports) |
| ข้อความแชทเริ่มต้น | ตัวแปร `seed` |
| ปุ่ม pill บน top bar | แก้ใน `index.html` (`.topbar__pills`) |

---

## 7. Responsive breakpoints

| ขนาดจอ | พฤติกรรม |
|---|---|
| `> 1100px` | 3 คอลัมน์เต็ม (เมนู · เนื้อหา · แชท) |
| `≤ 1100px` | ซ่อนแชท → ปุ่ม 💬 เลื่อนเข้าจากขวา |
| `≤ 760px` | เมนูเป็น drawer, pills เลื่อนได้, โชว์ **bottom nav**, hero เรียงแนวตั้ง |
| `≤ 420px` | กริดเกม 2 คอลัมน์ |

รองรับ: `safe-area` (notch), ปุ่มแตะ ≥44px, `prefers-reduced-motion`,
`font-variant: tabular-nums` (ตัวเลขเงินเรียงตรง)

---

## 8. ฟอนต์

- **Kanit** — เนื้อหาไทย/อังกฤษทั่วไป
- **Chakra Petch** — หัวข้อ/ตัวเลขเด่น (โลโก้, ยอดเงิน, hero) ให้ดูเป็นเกมมิ่ง

---

## 9. นำไปใช้ต่อ / ทำเป็นหลายธีม

1. ก็อปโฟลเดอร์ `fling-home-preview/` ไปตั้งชื่อธีมใหม่
2. แก้ค่าใน `:root { --v2-* }` เป็น palette ธีมนั้น
3. (ถ้าจะสลับหลายธีมในหน้าเดียว) ทำเป็นชุด class เช่น `.theme-red { --v2-lime: ...; }`
   แล้วสลับที่ `<body>` ด้วย JS ได้

---

*เอกสารคู่กับ: `README.md` (วิธีเปิด) · ไฟล์ธีมโปรเจกต์ `THEME_TEMPLATE_GUIDE_TH.md` / `THEME_TEMPLATE_SPEC_AI.md`*
