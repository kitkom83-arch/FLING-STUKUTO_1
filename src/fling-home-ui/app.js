// ===== FLING77 Lobby — ตรรกะหน้าเว็บ (ข้อมูลตัวอย่างก่อน) =====
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);

  // ---- เมนู sidebar ----
  const CASINO = [
    { icon: "🏠", label: "Lobby", active: true },
    { icon: "🧭", label: "Explore" },
    { icon: "🔥", label: "Popular Games" },
    { icon: "💎", label: "Originals" },
    { icon: "🎰", label: "Slots" },
  ];
  const OTHER = [
    { icon: "⚽", label: "Sports" },
    { icon: "🎁", label: "Promotions" },
    { icon: "🪙", label: "Block Token" },
  ];

  // ---- แถวไอคอนเกมด้านบน (ตัวเลข + สีทอง) ----
  const QUICK = ["7", "7", "3", "5", "5", "6", "7", "5"];
  const QUICK_COLORS = [
    "#e0a52e", "#2f6bff", "#7a3ecf", "#2fb56b", "#e0a52e", "#2f6bff", "#222", "#2fb56b",
  ];

  // ---- การ์ดเกม Latest Releases ----
  const GAMES = [
    { name: "Atlantis", grad: "#2f7bd6, #103a6b" },
    { name: "Wild West Gold", grad: "#c98a2e, #6e3a12" },
    { name: "Fruit Party", grad: "#3fb56b, #176b3a" },
    { name: "Sweet Bonanza", grad: "#e05fb0, #7a1f6b" },
    { name: "Gates of Olympus", grad: "#4aa0d6, #163a6b" },
    { name: "Joker", grad: "#2a2f3a, #101014" },
  ];

  // ---- แท็บกรอง ----
  const TABS = ["Explore", "Popular Games", "Originals", "Slots"];

  // ---- ข่าวสาร / ประกาศ ----
  const NEWS = [
    { tag: "โปรโมชั่น", cls: "gold", title: "โบนัสฝากแรก 100% สูงสุด 5,000฿", text: "รับทันทีเมื่อฝากครั้งแรกวันนี้ ทำเทิร์นน้อย ถอนง่าย", time: "วันนี้ 10:30" },
    { tag: "ประกาศ", cls: "blue", title: "ปิดปรับปรุงระบบ 04:00–04:30", text: "อาจเข้าเล่นบางเกมไม่ได้ชั่วคราว ขออภัยในความไม่สะดวก", time: "เมื่อวาน 21:00" },
    { tag: "กิจกรรม", cls: "purple", title: "แจกเครดิตฟรีทุกวันศุกร์", text: "กดรับได้ที่เมนูกิจกรรม ลุ้นสูงสุด 777฿", time: "2 วันก่อน" },
    { tag: "อัปเดต", cls: "", title: "เพิ่มเกมใหม่ 12 เกมจากค่าย PG", text: "ลองเล่นเกมมาใหม่ได้แล้วที่หมวดสล็อต", time: "3 วันก่อน" },
  ];

  const menuHtml = (items) => items.map((m) =>
    `<a href="#" class="${m.active ? "active" : ""}"><span class="mi">${m.icon}</span>${m.label}</a>`
  ).join("");

  function render() {
    $("menuCasino").innerHTML = menuHtml(CASINO);
    $("menuOther").innerHTML = menuHtml(OTHER);

    $("quickRail").innerHTML = QUICK.map((n, i) =>
      `<div class="quick-item" style="background:${QUICK_COLORS[i]}">${n}</div>`
    ).join("");

    $("gameGrid").innerHTML = GAMES.map((g) =>
      `<div class="game-card" style="background:linear-gradient(160deg, ${g.grad})">${g.name}</div>`
    ).join("");

    $("filterTabs").innerHTML = TABS.map((t, i) =>
      `<button class="ftab ${i === 0 ? "active" : ""}">${t}</button>`
    ).join("");

    $("newsBody").innerHTML = NEWS.map((n) => `
      <a href="#" class="news-item">
        <span class="news-tag ${n.cls}">${n.tag}</span>
        <div class="news-title">${n.title}</div>
        <div class="news-text">${n.text}</div>
        <div class="news-time">${n.time}</div>
      </a>`
    ).join("");
  }

  // สลับ active ของแท็บกรองเมื่อคลิก
  document.addEventListener("click", (e) => {
    const tab = e.target.closest(".ftab");
    if (tab) {
      document.querySelectorAll(".ftab").forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
    }
    const link = e.target.closest(".menu a");
    if (link) {
      e.preventDefault();
      document.querySelectorAll(".menu a").forEach((a) => a.classList.remove("active"));
      link.classList.add("active");
    }
  });

  document.addEventListener("DOMContentLoaded", render);
})();
