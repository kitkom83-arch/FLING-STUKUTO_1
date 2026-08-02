/* =========================================================
   FLING / PG77 — Home Lobby preview interactions + mock data
   (standalone, no external deps, no framework)
   ========================================================= */
(function () {
  "use strict";

  var GRADS = [
    "linear-gradient(160deg,#12324a,#0a2231)",
    "linear-gradient(160deg,#3a2140,#180c22)",
    "linear-gradient(160deg,#123a2a,#07231a)",
    "linear-gradient(160deg,#3a2a12,#231607)",
    "linear-gradient(160deg,#122a3a,#071823)",
    "linear-gradient(160deg,#2a1230,#170722)",
    "linear-gradient(160deg,#1a3a12,#0e2307)",
    "linear-gradient(160deg,#3a1220,#230711)"
  ];
  function grad(i) { return GRADS[i % GRADS.length]; }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; }
  function baht(n) { return "฿" + n.toLocaleString("th-TH"); }

  /* ---------- jackpot rail ---------- */
  (function () {
    var track = document.getElementById("jackpotRail");
    var icons = ["🎰", "🍒", "💎", "🐯", "🔔", "7️⃣", "🍀", "👑", "🃏", "🎲", "🐉", "⚡"];
    for (var i = 0; i < icons.length; i++) {
      var amt = baht(Math.floor(5000 + Math.random() * 90000));
      var card = el(
        '<div class="rail-card" style="background:' + grad(i) + '">' +
        '<div class="rail-card__jp">JACKPOT</div>' +
        '<span>' + icons[i] + '</span>' +
        '<div class="rail-card__amt">' + amt + '</div></div>'
      );
      track.appendChild(card);
    }
  })();

  /* ---------- big category cards ---------- */
  (function () {
    var wrap = document.getElementById("catCards");
    var cats = [
      { title: "CRASH", emoji: "🚀", meta: "5,120 playing" },
      { title: "LIVE CASINO", emoji: "🎥", meta: "3,880 playing" },
      { title: "ROULETTE", emoji: "🎯", meta: "2,410 playing" },
      { title: "LIMBO", emoji: "📈", meta: "1,970 playing" }
    ];
    cats.forEach(function (c, i) {
      wrap.appendChild(el(
        '<button class="cat-card" style="background:' + grad(i + 1) + '">' +
        '<span class="cat-card__emoji">' + c.emoji + '</span>' +
        '<span class="cat-card__title">' + c.title + '</span>' +
        '<span class="cat-card__meta">🟢 ' + c.meta + '</span></button>'
      ));
    });
  })();

  /* ---------- game grids ---------- */
  function fillGrid(id, names, hotEvery) {
    var wrap = document.getElementById(id);
    var emo = ["🎰", "🐯", "🍭", "🌊", "🤠", "🎅", "🐵", "🔥", "🍀", "🐉", "💰", "🃏"];
    names.forEach(function (name, i) {
      var hot = hotEvery && i % hotEvery === 0 ? '<span class="game-card__hot">HOT</span>' : "";
      wrap.appendChild(el(
        '<button class="game-card" style="background:' + grad(i) + '">' + hot +
        '<span>' + emo[i % emo.length] + '</span>' +
        '<span class="game-card__name">' + name + '</span></button>'
      ));
    });
  }
  fillGrid("slotsGrid", ["Fortune Rhino", "Golden Tiger", "Sweet Candy", "Atlantis", "Gold Rush", "Fire Joker", "Lucky 777", "Dragon Gold", "Wild West", "Neon Fruits", "Mega Coin", "Joker Poker"], 4);
  fillGrid("newGrid", ["Bonanza", "Atlantis X", "Sugar Boom", "Ocean Riches", "Cowboy Cash", "Santa Spin"], 3);

  /* ---------- sports ---------- */
  (function () {
    var wrap = document.getElementById("sports");
    var games = [
      { league: "Italy · Serie A", time: "Tomorrow 17:30", home: "Parma Calcio", away: "ACF Fiorentina", o: ["8.36", "8.36", "2.16"] },
      { league: "England · Premier League", time: "Today 22:00", home: "Arsenal", away: "Chelsea", o: ["1.95", "3.60", "3.80"] },
      { league: "Spain · La Liga", time: "Tomorrow 03:00", home: "Sevilla", away: "Valencia", o: ["2.40", "3.10", "2.90"] },
      { league: "Germany · Bundesliga", time: "Sun 20:30", home: "Dortmund", away: "Leipzig", o: ["2.05", "3.70", "3.30"] }
    ];
    games.forEach(function (g) {
      wrap.appendChild(el(
        '<div class="sport-card">' +
        '<div class="sport-card__league"><span>' + g.league + '</span><span>' + g.time + '</span></div>' +
        '<div class="sport-card__row"><span>⚪ ' + g.home + '</span></div>' +
        '<div class="sport-card__row"><span>⚫ ' + g.away + '</span></div>' +
        '<div class="sport-card__odds">' +
        '<div class="odd">1<b>' + g.o[0] + '</b></div>' +
        '<div class="odd">X<b>' + g.o[1] + '</b></div>' +
        '<div class="odd">2<b>' + g.o[2] + '</b></div>' +
        '</div></div>'
      ));
    });
  })();

  /* ---------- chat mock ---------- */
  (function () {
    var body = document.getElementById("chatBody");
    var seed = [
      { name: "Jesse Kittikom", role: "admin", text: "ยินดีต้อนรับสู่ FLING77! วันนี้มีโปรฝากแรกรับโบนัส 100% นะครับ 🎁" },
      { name: "User62890", role: "", text: "ถอนเงินไวมากเลยครับ กดไป 2 นาทีเข้าแล้ว 🔥" },
      { name: "Coi Sarlee", role: "master", text: "ใครเล่น Crash บ้าง วันนี้ออก x50 มาแล้วรอบนึง" },
      { name: "User62890", role: "", text: "จองล็อบบี้ Fortune Rhino ไว้ก่อนนะ กำลังแตก" },
      { name: "Jesse Kittikom", role: "master", text: "กติกา: ห้ามสแปมลิงก์ พูดคุยสุภาพ ขอให้โชคดีทุกคน 🍀" }
    ];
    function addMsg(m) {
      var role = m.role
        ? '<span class="msg__role msg__role--' + m.role + '">' + m.role.toUpperCase() + "</span>"
        : "";
      body.appendChild(el(
        '<div class="msg"><div class="msg__head"><span class="msg__name">' +
        m.name + "</span>" + role + '</div><div class="msg__text">' + m.text + "</div></div>"
      ));
      body.scrollTop = body.scrollHeight;
    }
    seed.forEach(addMsg);

    document.getElementById("chatForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var inp = this.querySelector("input");
      var v = inp.value.trim();
      if (!v) return;
      addMsg({ name: "You", role: "", text: v });
      inp.value = "";
    });
  })();

  /* ---------- drawer + chat toggles ---------- */
  var sideLeft = document.getElementById("sideLeft");
  var backdrop = document.getElementById("backdrop");
  var chat = document.getElementById("chat");

  function openDrawer() { sideLeft.classList.add("is-open"); backdrop.classList.add("is-open"); }
  function closeDrawer() { sideLeft.classList.remove("is-open"); backdrop.classList.remove("is-open"); }
  function toggleChat() { chat.classList.toggle("is-open"); }

  document.getElementById("drawerOpen").addEventListener("click", openDrawer);
  document.getElementById("drawerClose").addEventListener("click", closeDrawer);
  document.getElementById("bnavMenu").addEventListener("click", openDrawer);
  backdrop.addEventListener("click", closeDrawer);

  document.getElementById("chatToggle").addEventListener("click", toggleChat);
  document.getElementById("chatClose").addEventListener("click", toggleChat);
  document.getElementById("bnavChat").addEventListener("click", toggleChat);

  /* close drawer on ESC */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { closeDrawer(); chat.classList.remove("is-open"); }
  });

  /* ---------- tab / nav active state (visual only) ---------- */
  function groupToggle(selector, activeClass) {
    var nodes = document.querySelectorAll(selector);
    nodes.forEach(function (n) {
      n.addEventListener("click", function () {
        nodes.forEach(function (x) { x.classList.remove(activeClass); });
        n.classList.add(activeClass);
      });
    });
  }
  groupToggle(".tabs .tab", "tab--active");
  groupToggle(".chat__tab", "chat__tab--active");
  groupToggle(".bottom-nav .bnav", "bnav--active");

  /* ---------- drag-to-scroll (mouse) for horizontal strips ---------- */
  function enableDragScroll(node) {
    var down = false, startX = 0, startScroll = 0, moved = 0;
    node.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      down = true; moved = 0;
      startX = e.pageX; startScroll = node.scrollLeft;
      node.classList.add("is-dragging");
    });
    window.addEventListener("mousemove", function (e) {
      if (!down) return;
      var dx = e.pageX - startX;
      moved = Math.max(moved, Math.abs(dx));
      node.scrollLeft = startScroll - dx;
    });
    window.addEventListener("mouseup", function () {
      if (!down) return;
      down = false;
      node.classList.remove("is-dragging");
    });
    /* prevent click after a real drag */
    node.addEventListener("click", function (e) {
      if (moved > 6) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    /* wheel: vertical wheel scrolls horizontally */
    node.addEventListener("wheel", function (e) {
      if (e.deltaY === 0) return;
      if (node.scrollWidth <= node.clientWidth) return;
      e.preventDefault();
      node.scrollLeft += e.deltaY;
    }, { passive: false });
  }
  document.querySelectorAll(".drag-scroll").forEach(enableDragScroll);
})();
