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
      { title: "สล็อต", emoji: "🎰", meta: "5,120 กำลังเล่น" },
      { title: "คาสิโนสด", emoji: "🎥", meta: "3,880 กำลังเล่น" },
      { title: "ยิงปลา", emoji: "🐟", meta: "2,410 กำลังเล่น" },
      { title: "แทงหวย", emoji: "🎫", meta: "1,970 กำลังเล่น" }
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

/* =========================================================
   Login popup + Deposit sheet — open/close & interactions
   (mock only; standalone)
   ========================================================= */
(function () {
  "use strict";
  var body = document.body;
  function overlay(id) { return document.getElementById(id); }

  function openOverlay(node) {
    if (!node) return;
    node.classList.add("is-open");
    node.setAttribute("aria-hidden", "false");
    body.style.overflow = "hidden";
  }
  function closeOverlay(node) {
    if (!node) return;
    node.classList.remove("is-open");
    node.setAttribute("aria-hidden", "true");
    body.style.overflow = "";
  }
  function closeAll() {
    document.querySelectorAll(".overlay-root.is-open").forEach(closeOverlay);
  }

  var authO = overlay("authOverlay");
  var depO = overlay("depositOverlay");

  /* ---- close handlers (backdrop / close btn) ---- */
  document.querySelectorAll("[data-close]").forEach(function (b) {
    b.addEventListener("click", function () {
      closeOverlay(b.getAttribute("data-close") === "auth" ? authO : depO);
    });
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeAll();
  });

  /* ---- open triggers ---- */
  var profile = document.querySelector(".profile");
  if (profile) profile.addEventListener("click", function () { openOverlay(authO); });

  function openDeposit() { openOverlay(depO); }
  var depBtn = document.querySelector(".btn-deposit");
  if (depBtn) depBtn.addEventListener("click", openDeposit);
  var heroCta = document.querySelector(".hero__cta");
  if (heroCta) heroCta.addEventListener("click", openDeposit);
  /* bottom-nav "ฝาก-ถอน" (4th item) */
  var bnavs = document.querySelectorAll(".bottom-nav .bnav");
  if (bnavs[3]) bnavs[3].addEventListener("click", openDeposit);

  /* ---- auth tab switching ---- */
  document.querySelectorAll("[data-auth-tab]").forEach(function (t) {
    t.addEventListener("click", function () {
      var name = t.getAttribute("data-auth-tab");
      document.querySelectorAll("[data-auth-tab]").forEach(function (x) {
        x.classList.toggle("is-active", x === t);
      });
      document.querySelectorAll("[data-auth-view]").forEach(function (v) {
        v.classList.toggle("is-hidden", v.getAttribute("data-auth-view") !== name);
      });
    });
  });

  /* ---- password show/hide ---- */
  document.querySelectorAll("[data-toggle-pw]").forEach(function (b) {
    b.addEventListener("click", function () {
      var inp = document.getElementById(b.getAttribute("data-toggle-pw"));
      if (!inp) return;
      var show = inp.type === "password";
      inp.type = show ? "text" : "password";
      b.textContent = show ? "ซ่อน" : "แสดง";
    });
  });

  /* ---- deposit tab switching ---- */
  document.querySelectorAll("[data-dep-tab]").forEach(function (t) {
    t.addEventListener("click", function () {
      var name = t.getAttribute("data-dep-tab");
      document.querySelectorAll("[data-dep-tab]").forEach(function (x) {
        x.classList.toggle("is-active", x === t);
        x.classList.toggle("withdraw", x === t && name === "withdraw");
      });
      document.querySelectorAll("[data-dep-view]").forEach(function (v) {
        v.classList.toggle("is-hidden", v.getAttribute("data-dep-view") !== name);
      });
    });
  });

  /* ---- deposit method selection ---- */
  var depTitle = document.getElementById("depFormTitle");
  document.querySelectorAll("#methodCarousel .method-card").forEach(function (c) {
    c.addEventListener("click", function () {
      document.querySelectorAll("#methodCarousel .method-card").forEach(function (x) {
        x.classList.toggle("is-active", x === c);
      });
      if (depTitle) depTitle.textContent = "ฟอร์มฝากเงิน: " + c.getAttribute("data-method");
    });
  });

  /* ---- quick amount buttons ---- */
  var amtInput = document.getElementById("depAmount");
  document.querySelectorAll("#amountGrid .amount-btn").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll("#amountGrid .amount-btn").forEach(function (x) {
        x.classList.toggle("is-active", x === b);
      });
      if (amtInput) amtInput.value = b.getAttribute("data-amt");
    });
  });
  if (amtInput) amtInput.addEventListener("input", function () {
    document.querySelectorAll("#amountGrid .amount-btn").forEach(function (x) {
      x.classList.toggle("is-active", x.getAttribute("data-amt") === amtInput.value);
    });
  });
})();

/* =========================================================
   Extended deposit + register interactions (mock, standalone)
   ========================================================= */
(function () {
  "use strict";

  /* ---------- helper: pseudo QR onto a canvas ---------- */
  function makeQR(size) {
    var cv = document.createElement("canvas");
    var n = 25, px = Math.floor(size / n);
    cv.width = cv.height = n * px;
    var ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#0d1b6b";
    var seed = Date.now();
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      if (rnd() > 0.55) ctx.fillRect(x * px, y * px, px, px);
    }
    // finder squares
    function finder(ox, oy) {
      ctx.fillStyle = "#0d1b6b"; ctx.fillRect(ox, oy, px * 7, px * 7);
      ctx.fillStyle = "#fff"; ctx.fillRect(ox + px, oy + px, px * 5, px * 5);
      ctx.fillStyle = "#0d1b6b"; ctx.fillRect(ox + px * 2, oy + px * 2, px * 3, px * 3);
    }
    finder(0, 0); finder((n - 7) * px, 0); finder(0, (n - 7) * px);
    return cv.toDataURL("image/png");
  }

  /* ---------- deposit method -> panel switching ---------- */
  var panels = document.querySelectorAll("[data-dep-panel]");
  function showPanels(names) {
    var set = (names || "").split(/\s+/).filter(Boolean);
    panels.forEach(function (p) {
      p.classList.toggle("is-hidden", set.indexOf(p.getAttribute("data-dep-panel")) === -1);
    });
  }
  document.querySelectorAll("#methodCarousel .method-card").forEach(function (c) {
    c.addEventListener("click", function () {
      showPanels(c.getAttribute("data-panels"));
      if (c.getAttribute("data-panels") === "qr") refreshQR();
    });
  });
  // default = accounts (first card is active on load)
  showPanels("accounts");

  /* ---------- QR PromptPay ---------- */
  var qrImg = document.getElementById("qrImg");
  var qrAmount = document.getElementById("qrAmount");
  var qrCountdown = document.getElementById("qrCountdown");
  var qrStatus = document.getElementById("qrStatus");
  var qrCheckBtn = document.getElementById("qrCheckBtn");
  var qrSaveBtn = document.getElementById("qrSaveBtn");
  var depAmount = document.getElementById("depAmount");
  var qrTimer = null, qrLeft = 600, qrData = "";

  function fmtBaht(v) {
    var n = Number(v) || 0;
    return "฿" + n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function refreshQR() {
    qrData = makeQR(200);
    if (qrImg) qrImg.style.backgroundImage = "url(" + qrData + ")";
    if (qrAmount) qrAmount.textContent = fmtBaht(depAmount && depAmount.value);
    if (qrStatus) { qrStatus.textContent = ""; qrStatus.className = "qr-pay__status"; }
    qrLeft = 600; startQRTimer();
  }
  function startQRTimer() {
    if (qrTimer) clearInterval(qrTimer);
    tickQR();
    qrTimer = setInterval(tickQR, 1000);
  }
  function tickQR() {
    if (!qrCountdown) return;
    var m = Math.floor(qrLeft / 60), s = qrLeft % 60;
    qrCountdown.textContent = m + ":" + (s < 10 ? "0" + s : s);
    if (qrLeft <= 0) { clearInterval(qrTimer); qrCountdown.textContent = "หมดอายุ"; }
    qrLeft--;
  }
  if (qrCheckBtn) qrCheckBtn.addEventListener("click", function () {
    qrStatus.className = "qr-pay__status wait";
    qrStatus.textContent = "กำลังตรวจสอบการชำระเงิน...";
    setTimeout(function () {
      qrStatus.className = "qr-pay__status ok";
      qrStatus.textContent = "✔ ได้รับยอดชำระแล้ว กำลังเติมเครดิต";
    }, 1600);
  });
  if (qrSaveBtn) qrSaveBtn.addEventListener("click", function () {
    if (!qrData) return;
    var a = document.createElement("a");
    a.href = qrData; a.download = "promptpay-qr.png"; a.click();
  });

  /* ---------- copy buttons ---------- */
  document.querySelectorAll("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var txt = b.getAttribute("data-copy");
      if (navigator.clipboard) navigator.clipboard.writeText(txt);
      var old = b.textContent; b.textContent = "คัดลอกแล้ว!";
      setTimeout(function () { b.textContent = old; }, 1200);
    });
  });

  /* ---------- slip upload ---------- */
  var slipInput = document.getElementById("slipInput");
  var slipPreview = document.getElementById("slipPreview");
  var slipInner = document.getElementById("slipInner");
  var slipClear = document.getElementById("slipClear");
  if (slipInput) slipInput.addEventListener("change", function () {
    var f = slipInput.files && slipInput.files[0];
    if (!f) return;
    var url = URL.createObjectURL(f);
    slipPreview.src = url;
    slipPreview.classList.remove("is-hidden");
    slipInner.classList.add("is-hidden");
    slipClear.classList.remove("is-hidden");
  });
  if (slipClear) slipClear.addEventListener("click", function (e) {
    e.preventDefault();
    slipInput.value = "";
    slipPreview.src = "";
    slipPreview.classList.add("is-hidden");
    slipInner.classList.remove("is-hidden");
    slipClear.classList.add("is-hidden");
  });

  /* ---------- turnover calc ---------- */
  var promo = document.getElementById("promoSelect");
  var turnoverBar = document.getElementById("turnoverBar");
  var turnBonus = document.getElementById("turnBonus");
  var turnCond = document.getElementById("turnCond");
  var turnTotal = document.getElementById("turnTotal");
  function calcTurnover() {
    if (!promo) return;
    var opt = promo.options[promo.selectedIndex];
    var turn = Number(opt.getAttribute("data-turn")) || 0;
    var bonusPct = Number(opt.getAttribute("data-bonus")) || 0;
    var amt = Number(depAmount && depAmount.value) || 0;
    if (turn === 0) { turnoverBar.classList.add("is-hidden"); return; }
    var bonus = amt * bonusPct / 100;
    var total = (amt + bonus) * turn;
    turnBonus.textContent = fmtBaht(bonus);
    turnCond.textContent = "x" + turn;
    turnTotal.textContent = fmtBaht(total);
    turnoverBar.classList.remove("is-hidden");
  }
  if (promo) promo.addEventListener("change", calcTurnover);
  if (depAmount) depAmount.addEventListener("input", function () {
    calcTurnover();
    if (qrAmount && !document.querySelector('[data-dep-panel="qr"]').classList.contains("is-hidden"))
      qrAmount.textContent = fmtBaht(depAmount.value);
  });

  /* ---------- OTP flow ---------- */
  var otpSendBtn = document.getElementById("otpSendBtn");
  var otpBlock = document.getElementById("otpBlock");
  var otpResend = document.getElementById("otpResend");
  var otpTimer = document.getElementById("otpTimer");
  var otpInputs = document.getElementById("otpInputs");
  var otpItv = null;
  function startOtpTimer() {
    var left = 60;
    otpResend.disabled = true;
    otpTimer.textContent = left;
    if (otpItv) clearInterval(otpItv);
    otpItv = setInterval(function () {
      left--; otpTimer.textContent = left;
      if (left <= 0) { clearInterval(otpItv); otpResend.disabled = false; otpResend.innerHTML = "ส่งอีกครั้ง"; }
    }, 1000);
  }
  if (otpSendBtn) otpSendBtn.addEventListener("click", function () {
    otpBlock.classList.remove("is-hidden");
    startOtpTimer();
    var cells = otpInputs.querySelectorAll(".otp-cell");
    if (cells[0]) cells[0].focus();
  });
  if (otpResend) otpResend.addEventListener("click", function () {
    if (otpResend.disabled) return;
    otpResend.innerHTML = 'ส่งอีกครั้ง (<b id="otpTimer">60</b>)';
    otpTimer = document.getElementById("otpTimer");
    startOtpTimer();
  });
  if (otpInputs) {
    var cells = otpInputs.querySelectorAll(".otp-cell");
    cells.forEach(function (cell, i) {
      cell.addEventListener("input", function () {
        cell.value = cell.value.replace(/\D/g, "").slice(0, 1);
        if (cell.value && cells[i + 1]) cells[i + 1].focus();
      });
      cell.addEventListener("keydown", function (e) {
        if (e.key === "Backspace" && !cell.value && cells[i - 1]) cells[i - 1].focus();
      });
    });
  }
})();
