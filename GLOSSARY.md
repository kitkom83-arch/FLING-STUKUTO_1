# GLOSSARY — อภิธานชื่อ (เรียกให้ตรงกัน)

จุดประสงค์: ในระบบมีหลายชื่อปนกัน ไฟล์นี้กำหนดว่า "แต่ละชื่อหมายถึงอะไร" เพื่อคน/AI เรียกตรงกัน
ถ้าจะเพิ่ม/เปลี่ยนนิยาม ให้ต่อท้ายและระบุวันที่ อย่าลบของเก่าทิ้งเฉย ๆ

---

## ชื่อระบบ / แบรนด์
| คำ | หมายถึง | ใช้ตรงไหน | หมายเหตุ |
|---|---|---|---|
| **PG77** | ชื่อ**เทคนิค**ของ backend + `site-code` | repo "PG77 Real Core Backend", DB `pg77_real_core`, seed `code:"PG77"`, header `X-Site-Code: PG77` | ⚠️ ผูกกับ DB/seed/siteResolver — **ห้ามเปลี่ยนถ้าไม่ได้วางแผน migration** |
| **FLING STUKUTO** | แบรนด์ฝั่ง **admin/หลังบ้าน** | title ของ admin-portal / admin-hub / admin-login / admin-money / admin-games | แบรนด์ที่ทีมงานเห็น |
| **FLING77** | แบรนด์ฝั่ง **member หน้าใหม่** | `src/fling-home-ui` ("FLING77 — Lobby"), `fling-home-preview` | แบรนด์ที่ลูกค้าเห็น (หน้าใหม่) |
| **PG77 (member เก่า)** | หน้า member รุ่นเดิม | `src/member-portal-ui` ("PG77 Member Demo"), `src/member-game-lobby` ("PG77 Game Lobby") | รอตัดสินใจว่าจะทิ้งหรือคงไว้ |
| **SITE2** | site ตัวอย่างที่สองใน seed | seed `code:"SITE2"` | ไว้ทดสอบ multi-site |

> สรุป: **PG77 = ชั้นเทคนิค (คงไว้)**, **FLING77 / FLING STUKUTO = ชั้นแบรนด์ (กำลังจัดให้เป็นระบบ)**.
> เป้าหมาย: member ใช้ **FLING77**, admin ใช้ **FLING STUKUTO**, แต่ `site-code` ภายในยังเป็น `PG77`.

## ศัพท์เทคนิคในระบบ
| คำ | หมายถึง |
|---|---|
| **site / site-code** | ลูกค้าหนึ่งแบรนด์บน backend เดียว ระบุด้วย header `X-Site-Code` (multi-tenant) |
| **siteResolver** | middleware ที่แปลง `X-Site-Code` → site ปัจจุบันของ request |
| **provider mode** | โหมดของ provider ภายนอก: `mock` / `sandbox` / `disabled` / (จริง) — ตอนนี้ยัง mock ทั้งหมด |
| **OroPlay** | provider เกมภายนอก (live catalog read-only เปิดเฉพาะ VPS whitelist) |
| **vendor / vendorCode** | ค่ายเกม เช่นรหัสที่ใช้ตอน launch เกม |
| **gameCode** | รหัสเกมภายในค่าย ใช้คู่กับ vendorCode ตอน `/games/launch` |
| **ledger** | บัญชีเดินเงิน (wallet transactions) — แกนความถูกต้องของเงิน |
| **turnover** | ยอดเทิร์น (เงื่อนไขก่อนถอน/รับโปร) |
| **bank SMS collector** | แอป Android ที่อ่าน SMS ธนาคาร ส่งเข้าระบบเพื่อแมตช์เงินฝากอัตโนมัติ |
| **V1 API** | backend ชุดปัจจุบันที่ frontend หน้าใหม่เรียก (`/api/*`) |

## URL หน้าเว็บสำคัญ
| path | หน้า |
|---|---|
| `/admin`, `/admin-login`, `/admin-hub`, `/admin-money`, `/admin-games`, `/admin-wheel` | FLING STUKUTO (admin) |
| `/member`, `/member/games`, `/member/lucky-wheel` | member เก่า (PG77) |
| `/fling-home` | FLING77 (member ใหม่) |
| `/api/*` | REST API |
