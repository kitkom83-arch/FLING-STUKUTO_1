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
  const menuHtml = (items) => items.map((m) =>
    `<a href="#" class="${m.active ? "active" : ""}"><span class="mi">${m.icon}</span>${m.label}</a>`
  ).join("");

  function render() {
    $("menuCasino").innerHTML = menuHtml(CASINO);
    $("menuOther").innerHTML = menuHtml(OTHER);

    // #quickRail (เกมแนะนำ) ถูกเรนเดอร์โดย home-editor.js

    $("gameGrid").innerHTML = GAMES.map((g) =>
      `<div class="game-card" style="background:linear-gradient(160deg, ${g.grad})">${g.name}</div>`
    ).join("");

    $("filterTabs").innerHTML = TABS.map((t, i) =>
      `<button class="ftab ${i === 0 ? "active" : ""}">${t}</button>`
    ).join("");

    // แผงข่าว (#newsBody) ถูกเติมข้อมูลจริงโดย articles.js (ศูนย์ข่าวสาร)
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
