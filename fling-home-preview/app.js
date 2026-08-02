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

/* =========================================================
   Activity Hub — member activity popups (mock, standalone)
   Data-driven; does NOT modify existing sidebar markup.
   ========================================================= */
(function () {
  "use strict";
  var overlay = document.getElementById("activityOverlay");
  if (!overlay) return;
  var bodyEl = document.getElementById("activityBody");
  var titleEl = document.getElementById("actTitle");
  var backBtn = document.getElementById("actBack");
  var fab = document.getElementById("actFab");
  var docBody = document.body;
  var stack = [];

  function openOv() {
    overlay.classList.add("is-open");
    overlay.setAttribute("aria-hidden", "false");
    docBody.style.overflow = "hidden";
  }
  function closeOv() {
    overlay.classList.remove("is-open");
    overlay.setAttribute("aria-hidden", "true");
    docBody.style.overflow = "";
    stack = [];
  }
  overlay.querySelectorAll('[data-close="activity"]').forEach(function (b) {
    b.addEventListener("click", closeOv);
  });

  /* ---------- reusable components ---------- */
  function hero(o) {
    return '<div class="act-hero act-hero--' + (o.tone || "violet") + '">' +
      '<div class="act-hero__ico"><i class="' + o.icon + '"></i></div>' +
      '<div class="act-hero__txt"><h3>' + o.title + "</h3><p>" + (o.sub || "") + "</p></div>" +
      (o.stat ? '<div class="act-hero__stat"><b>' + o.stat + "</b><span>" + (o.statLabel || "") + "</span></div>" : "") +
      "</div>";
  }
  function sec(title, inner) {
    return '<div class="act-sec"><div class="act-sec__title">' + title + "</div>" + inner + "</div>";
  }
  function progress(label, cur, max, unit) {
    var pct = max ? Math.min(100, Math.round((cur / max) * 100)) : 0;
    return '<div class="act-prog">' +
      '<div class="act-prog__top"><span>' + label + "</span><b>" + cur + " / " + max + (unit ? " " + unit : "") + "</b></div>" +
      '<div class="act-prog__track"><span style="width:' + pct + '%"></span></div></div>';
  }
  function reward(o) {
    return '<div class="act-reward">' +
      '<div class="act-reward__ico act-reward__ico--' + (o.tone || "gold") + '"><i class="' + (o.icon || "ph-fill ph-coins") + '"></i></div>' +
      '<div class="act-reward__info"><b>' + o.title + "</b><small><i class=\"ph ph-clock\"></i> " + o.note + "</small></div>" +
      '<button class="act-reward__btn">' + (o.btn || "รับเลย") + "</button></div>";
  }
  function hist(rows) {
    return '<div class="act-hist">' + rows.map(function (r) {
      return '<div class="act-hist__row"><span class="act-hist__t">' + r.t + "</span>" +
        '<span class="act-hist__m">' + r.m + "</span>" +
        '<span class="act-hist__s act-hist__s--' + (r.tone || "ok") + '">' + r.s + "</span></div>";
    }).join("") + "</div>";
  }
  function chips(list) {
    return '<div class="act-chips">' + list.map(function (c) {
      return '<div class="act-chip"><span>' + c.k + "</span><b>" + c.v + "</b></div>";
    }).join("") + "</div>";
  }

  /* ---------- activity registry ---------- */
  var ACT = {
    freeCredit: {
      icon: "ph-fill ph-gift", tile: "เครดิตฟรี", tone: "violet", badge: "2",
      title: "เครดิตฟรี",
      html: function () {
        return hero({ icon: "ph-fill ph-gift", tone: "violet", title: "เครดิตฟรี", sub: "รางวัลเครดิตรอกดรับของคุณ", stat: "2", statLabel: "รายการ" }) +
          sec("รางวัลรอรับ",
            reward({ title: "รับฟรี! 500.00 เครดิต", note: "ใช้งานก่อน 01/05/2026", icon: "ph-fill ph-coins", tone: "gold" }) +
            reward({ title: "รับฟรี! 100.00 เครดิต", note: "ใช้งานก่อน 01/05/2026", icon: "ph-fill ph-coins", tone: "gold" })) +
          sec("สถานะเทิร์นโบนัส", progress("ทำเทิร์นเครดิตฟรี", 0, 20, "เท่า"));
      }
    },
    promotion: {
      icon: "ph-fill ph-megaphone", tile: "โปรโมชั่น", tone: "amber",
      title: "โปรโมชั่น",
      html: function () {
        function promo(o) {
          return '<div class="act-promo">' +
            '<div class="act-promo__badge act-promo__badge--' + o.tone + '">' + o.badge + "</div>" +
            "<h4>" + o.name + "</h4>" +
            '<div class="act-promo__meta">' +
            '<span><i class="ph-fill ph-arrow-down"></i> ฝาก ' + o.dep + "</span>" +
            '<span><i class="ph-fill ph-gift"></i> โบนัส ' + o.bonus + "</span>" +
            '<span><i class="ph-fill ph-repeat"></i> เทิร์น ' + o.turn + "</span>" +
            '<span><i class="ph-fill ph-arrow-up"></i> ถอนสูงสุด ' + o.max + "</span></div>" +
            '<button class="act-promo__btn">รับโปรนี้</button></div>';
        }
        return hero({ icon: "ph-fill ph-megaphone", tone: "amber", title: "โปรโมชั่น", sub: "เลือกโปรที่ใช่สำหรับคุณ", stat: "3", statLabel: "โปร" }) +
          sec("โปรโมชั่นทั้งหมด",
            promo({ name: "ฝากครั้งแรกของวัน", badge: "HOT", tone: "hot", dep: "100–1,000", bonus: "20%", turn: "3 เท่า", max: "1,000" }) +
            promo({ name: "สมาชิกใหม่", badge: "NEW", tone: "new", dep: "10–100", bonus: "100%", turn: "5 เท่า", max: "500" }) +
            promo({ name: "1 รับ 50", badge: "LIMITED", tone: "lim", dep: "39.00–39.99", bonus: "50 เครดิต", turn: "2 เท่า", max: "300" }));
      }
    },
    freeDiamond: {
      icon: "ph-fill ph-diamond", tile: "รับเพชรฟรี", tone: "cyan", badge: "2",
      title: "รับเพชรฟรี",
      html: function () {
        return hero({ icon: "ph-fill ph-diamond", tone: "cyan", title: "รับเพชรฟรี", sub: "ยอดเพชรปัจจุบันของคุณ", stat: "47", statLabel: "เพชร" }) +
          sec("เพชรรอรับ",
            reward({ title: "รับเพชรฟรี! 20.00 เพชร", note: "ใช้งานก่อน 30/11/2026", icon: "ph-fill ph-diamond", tone: "cyan" }) +
            reward({ title: "รับเพชรฟรี! 5.00 เพชร", note: "ใช้งานก่อน 30/11/2026", icon: "ph-fill ph-diamond", tone: "cyan" }));
      }
    },
    couponCode: {
      icon: "ph-fill ph-ticket", tile: "กรอกโค้ด", tone: "pink",
      title: "กรอกโค้ด / คูปอง",
      html: function () {
        return hero({ icon: "ph-fill ph-ticket", tone: "pink", title: "กรอกโค้ดคูปอง", sub: "มีโค้ดโปรโมชั่น? กรอกรับรางวัลได้เลย" }) +
          sec("กรอกโค้ดของคุณ",
            '<div class="act-coupon">' +
            '<input class="field-input" id="actCouponInp" type="text" placeholder="กรอกโค้ด เช่น PG77FREE100" />' +
            '<button class="btn-primary" id="actCouponBtn">ยืนยันโค้ด</button>' +
            '<div class="act-coupon__msg" id="actCouponMsg"></div></div>') +
          sec("โค้ดตัวอย่างที่ใช้ได้",
            '<div class="act-codepills">' +
            '<button class="act-codepill" data-code="PG77FREE100">PG77FREE100</button>' +
            '<button class="act-codepill" data-code="CODE100">CODE100</button>' +
            '<button class="act-codepill" data-code="DIAMOND20">DIAMOND20</button></div>');
      },
      after: function () {
        var inp = document.getElementById("actCouponInp");
        var msg = document.getElementById("actCouponMsg");
        var VALID = ["PG77FREE100", "CODE100", "DIAMOND20"];
        function submit() {
          var v = (inp.value || "").trim().toUpperCase();
          if (!v) return;
          if (VALID.indexOf(v) >= 0) {
            msg.className = "act-coupon__msg is-ok";
            msg.innerHTML = '<i class="ph-fill ph-check-circle"></i> ใช้โค้ด ' + v + " สำเร็จ! รับเครดิตแล้ว";
          } else {
            msg.className = "act-coupon__msg is-bad";
            msg.innerHTML = '<i class="ph-fill ph-x-circle"></i> โค้ดไม่ถูกต้องหรือหมดอายุ';
          }
        }
        var btn = document.getElementById("actCouponBtn");
        if (btn) btn.addEventListener("click", submit);
        overlay.querySelectorAll(".act-codepill").forEach(function (p) {
          p.addEventListener("click", function () { inp.value = p.getAttribute("data-code"); submit(); });
        });
      }
    },
    randomBox: {
      icon: "ph-fill ph-package", tile: "กล่องสุ่ม", tone: "orange",
      title: "กล่องสุ่ม",
      html: function () {
        return hero({ icon: "ph-fill ph-package", tone: "orange", title: "กล่องสุ่ม", sub: "เปิดกล่องลุ้นรางวัลด้วยพอยต์", stat: "1000", statLabel: "พอยต์" }) +
          sec("เปิดกล่อง",
            '<div class="act-openbox" id="actOpenbox">' +
              '<div class="act-openbox__scene">' +
                '<span class="act-openbox__ray" aria-hidden="true"></span>' +
                '<div class="act-openbox__box" id="actBox">' +
                  '<span class="act-openbox__glow"></span>' +
                  '<span class="act-openbox__lid"><i class="ph-fill ph-seal"></i></span>' +
                  '<span class="act-openbox__front"><i class="ph-fill ph-package"></i></span>' +
                '</div>' +
                '<div class="act-openbox__burst" id="actBurst" aria-hidden="true">' +
                  Array.apply(null, Array(12)).map(function (_, i) {
                    return '<i style="--a:' + (i * 30) + 'deg"></i>';
                  }).join("") +
                '</div>' +
                '<div class="act-openbox__prize" id="actPrize"><span class="act-openbox__coin"><i class="ph-fill ph-coins"></i></span><b id="actPrizeVal">0</b><small>เครดิต</small></div>' +
              '</div>' +
              '<button class="btn-primary act-openbox__btn" id="actBoxBtn"><i class="ph-fill ph-hand-tap"></i> เปิดกล่อง (ใช้ 27 พอยต์)</button>' +
            '</div>') +
          sec("กล่องของคุณ",
            '<div class="act-boxgrid">' +
            '<button class="act-box act-box--gold" data-open-box="952"><i class="ph-fill ph-package"></i><b>กล่องสุ่ม 2</b><small>952 พอยต์</small></button>' +
            '<button class="act-box act-box--blue" data-open-box="27"><i class="ph-fill ph-package"></i><b>กล่องสุ่ม</b><small>27 พอยต์</small></button></div>') +
          sec("รางวัลที่เป็นไปได้", chips([{ k: "เครดิต", v: "20" }, { k: "เครดิต", v: "50" }, { k: "เครดิต", v: "100" }, { k: "เครดิต", v: "300" }, { k: "เครดิต", v: "500" }])) +
          sec("ประวัติการเปิด", '<div id="actBoxHist">' + hist([
            { t: "01/08 20:14", m: "100.00 เครดิต", s: "สำเร็จ", tone: "ok" },
            { t: "31/07 11:02", m: "500.00 เครดิต", s: "สำเร็จ", tone: "ok" }
          ]) + '</div>');
      },
      after: function () {
        var box = document.getElementById("actBox");
        var wrap = document.getElementById("actOpenbox");
        var btn = document.getElementById("actBoxBtn");
        var prize = document.getElementById("actPrize");
        var prizeVal = document.getElementById("actPrizeVal");
        var burst = document.getElementById("actBurst");
        var hist = document.getElementById("actBoxHist");
        if (!box || !btn) return;
        var pool = [20, 50, 100, 300, 500];
        var busy = false;

        function open() {
          if (busy) return;
          busy = true;
          btn.disabled = true;
          wrap.classList.remove("is-won");
          box.classList.remove("is-open");
          void box.offsetWidth;               // restart animation
          box.classList.add("is-shaking");
          setTimeout(function () {
            box.classList.remove("is-shaking");
            box.classList.add("is-open");
            burst.classList.add("is-on");
            var win = pool[Math.floor(Math.random() * pool.length)];
            prizeVal.textContent = win.toFixed(2);
            wrap.classList.add("is-won");
            if (navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} }
            if (hist) {
              var now = new Date();
              var dd = String(now.getDate()).padStart(2, "0") + "/" + String(now.getMonth() + 1).padStart(2, "0");
              var hh = dd + " " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
              var row = document.createElement("div");
              row.className = "act-hist__row";
              row.innerHTML = '<span class="act-hist__t">' + hh + '</span>' +
                '<span class="act-hist__m">' + win.toFixed(2) + ' เครดิต</span>' +
                '<span class="act-hist__s act-hist__s--ok">สำเร็จ</span>';
              hist.insertBefore(row, hist.firstChild);
            }
            setTimeout(function () { burst.classList.remove("is-on"); busy = false; btn.disabled = false; }, 900);
          }, 620);
        }

        btn.addEventListener("click", open);
        [].forEach.call(document.querySelectorAll("[data-open-box]"), function (b) {
          b.addEventListener("click", function () {
            open();
            wrap.scrollIntoView({ behavior: "smooth", block: "center" });
          });
        });
      }
    },
    wheel: {
      icon: "ph-fill ph-flying-saucer", tile: "กงล้อ", tone: "violet",
      title: "กงล้อนำโชค",
      html: function () {
        var seg = ["เครดิต 20", "เครดิต 50", "เพชร 5", "คูปอง", "ฟรีสปิน", "Mystery"];
        return hero({ icon: "ph-fill ph-flying-saucer", tone: "violet", title: "กงล้อนำโชค", sub: "หมุนวงล้อลุ้นรางวัลใหญ่", stat: "47", statLabel: "สิทธิ์หมุน" }) +
          '<div class="act-wheelwrap">' +
          '<div class="act-wheel" id="actWheel"><span class="act-wheel__hub"><i class="ph-fill ph-star"></i></span></div>' +
          '<div class="act-wheel__pin"></div></div>' +
          '<button class="btn-primary act-wheel__spin" id="actSpin">หมุน (ใช้ 10 สิทธิ์)</button>' +
          sec("รางวัลบนวงล้อ", '<div class="act-seglist">' + seg.map(function (s) {
            return '<span class="act-seg">' + s + "</span>";
          }).join("") + "</div>") +
          sec("ประวัติการหมุน", hist([
            { t: "01/08 19:40", m: "เครดิตฟรี 20", s: "สำเร็จ", tone: "ok" },
            { t: "30/07 09:15", m: "Mystery Gift", s: "สำเร็จ", tone: "ok" }
          ]));
      },
      after: function () {
        var wheel = document.getElementById("actWheel");
        var spin = document.getElementById("actSpin");
        var rot = 0;
        if (spin && wheel) spin.addEventListener("click", function () {
          rot += 360 * 4 + Math.floor(Math.random() * 360);
          wheel.style.transform = "rotate(" + rot + "deg)";
        });
      }
    },
    ranking: {
      icon: "ph-fill ph-crown", tile: "Ranking", tone: "gold",
      title: "Ranking",
      html: function () {
        return hero({ icon: "ph-fill ph-crown", tone: "gold", title: "นางเงือกสาว", sub: "เลเวลปัจจุบันของคุณ" }) +
          sec("เส้นทางเลเวล",
            '<div class="act-levels">' +
            '<span class="act-level done">นางเงือกน้อย</span>' +
            '<span class="act-level cur">นางเงือกสาว</span>' +
            '<span class="act-level">นางเงือกราชินี</span></div>') +
          sec("ความคืบหน้า",
            progress("ฝากสะสมตลอดชีพ", 100, 1000) +
            progress("ยอดเล่นสะสมตลอดชีพ", 100, 1000) +
            progress("ฝากสะสม 1 เดือน", 0, 500) +
            progress("ยอดเล่นสะสม 1 เดือน", 0, 500));
      }
    },
    income: {
      icon: "ph-fill ph-handshake", tile: "สร้างรายได้", tone: "green",
      title: "สร้างรายได้ (แนะนำเพื่อน)",
      html: function () {
        return hero({ icon: "ph-fill ph-handshake", tone: "green", title: "แนะนำเพื่อน", sub: "ชวนเพื่อนมาเล่น รับรายได้ตลอดชีพ" }) +
          sec("ลิงก์แนะนำของคุณ",
            '<div class="act-reflink"><input class="field-input" id="actRef" readonly value="https://demo.example/register?ref=ima00180" />' +
            '<button class="act-reflink__copy" data-copy="https://demo.example/register?ref=ima00180">คัดลอก</button></div>' +
            '<div class="act-share">' +
            '<button class="act-share__b"><i class="ph-fill ph-chat-circle"></i>SMS</button>' +
            '<button class="act-share__b line"><i class="ph-fill ph-line-logo"></i>LINE</button>' +
            '<button class="act-share__b fb"><i class="ph-fill ph-facebook-logo"></i>Facebook</button>' +
            '<button class="act-share__b tw"><i class="ph-fill ph-twitter-logo"></i>Twitter</button>' +
            '<button class="act-share__b"><i class="ph-fill ph-envelope-simple"></i>Email</button></div>') +
          sec("สรุปเครือข่ายของคุณ", chips([
            { k: "ยอดเล่น", v: "0.00" }, { k: "ยอดเสีย", v: "0.00" },
            { k: "ยอดฝาก", v: "0.00" }, { k: "รับเครดิตฟรี", v: "0.00" },
            { k: "สมาชิกแนะนำ", v: "0" }
          ])) +
          '<p class="act-foot-note"><i class="ph-fill ph-info"></i> ฝากขั้นต่ำ 100 · สูงสุด 5,000 ต่อรายการ</p>';
      }
    },
    cashback: {
      icon: "ph-fill ph-coins", tile: "คืนยอดเสีย", tone: "teal",
      title: "รับยอดเสีย / คืนยอดเสีย",
      html: function () {
        return hero({ icon: "ph-fill ph-coins", tone: "teal", title: "คืนยอดเสีย & คอมมิชชั่น", sub: "รับเงินคืนทุกการเล่น" }) +
          sec("คืนยอดเสียตามเกม", chips([
            { k: "สล็อต", v: "10%" }, { k: "บาคาร่า", v: "0.5%" }, { k: "ยิงปลา", v: "0%" }
          ])) +
          sec("คอมมิชชั่น", chips([
            { k: "รวม", v: "0.00" }, { k: "วันนี้", v: "0.00" }, { k: "เดือนนี้", v: "0.00" }
          ])) +
          sec("คอมมิชชั่นตามเกม", chips([
            { k: "บาคาร่า", v: "0.30%" }, { k: "สล็อต", v: "0.10%" }, { k: "ยิงปลา", v: "0.00%" }
          ]));
      }
    },
    bonusTracker: {
      icon: "ph-fill ph-target", tile: "ตัวจับโบนัส", tone: "red",
      title: "ตัวจับโบนัส",
      html: function () {
        return hero({ icon: "ph-fill ph-target", tone: "red", title: "ตัวจับโบนัส", sub: "ติดตามยอดเทิร์นที่กำลังทำอยู่", stat: "0/20", statLabel: "เทิร์น" }) +
          sec("สถานะเทิร์นปัจจุบัน", progress("ทำเทิร์นโบนัส", 0, 20, "เท่า")) +
          sec("โบนัสล่าสุด", hist([
            { t: "รายการ #1", m: "โบนัส 120", s: "สำเร็จ", tone: "ok" },
            { t: "รายการ #2", m: "โบนัส 50", s: "รอทำเทิร์น", tone: "warn" },
            { t: "รายการ #3", m: "โบนัส 80", s: "สำเร็จ", tone: "ok" }
          ]));
      }
    },
    shop: {
      icon: "ph-fill ph-storefront", tile: "ร้านค้า", tone: "amber",
      title: "ร้านค้า (แลกพอยต์)",
      html: function () {
        var items = [
          { n: "เครดิตฟรี 10", p: 30, i: "ph-fill ph-coins" },
          { n: "เครดิตฟรี 100", p: 100, i: "ph-fill ph-coins" },
          { n: "เครดิตฟรี 500", p: 500, i: "ph-fill ph-coins" },
          { n: "Coupon Bonus", p: 45, i: "ph-fill ph-ticket" },
          { n: "Mystery Gift", p: 250, i: "ph-fill ph-gift" },
          { n: "Trophy Reward", p: 1000, i: "ph-fill ph-trophy" }
        ];
        return hero({ icon: "ph-fill ph-storefront", tone: "amber", title: "ร้านค้าแลกพอยต์", sub: "ใช้พอยต์แลกของรางวัล", stat: "47", statLabel: "พอยต์" }) +
          sec("ของรางวัล", '<div class="act-shopgrid">' + items.map(function (it) {
            return '<div class="act-shopitem"><div class="act-shopitem__ico"><i class="' + it.i + '"></i></div>' +
              "<b>" + it.n + '</b><span class="act-shopitem__p"><i class="ph-fill ph-coin"></i> ' + it.p + "</span>" +
              '<button class="act-shopitem__btn">แลก</button></div>';
          }).join("") + "</div>") +
          sec("ประวัติการแลก", hist([
            { t: "29/07 14:20", m: "เครดิตฟรี 10", s: "สำเร็จ", tone: "ok" }
          ]));
      }
    },
    checkin: {
      icon: "ph-fill ph-calendar-check", tile: "เช็คอิน", tone: "green",
      title: "เช็คอินรับรางวัล",
      html: function () {
        var cells = "";
        for (var d = 1; d <= 30; d++) {
          var cls = d === 1 ? "done" : (d === 2 ? "today" : "");
          cells += '<div class="act-day ' + cls + '"><span>' + d + "</span><i class=\"ph-fill ph-coin\"></i></div>";
        }
        var legend = [
          ["wait", "ฝากเพื่อรับรางวัล"], ["bonus", "ฝากของโบนัส"], ["done", "รับแล้ว"],
          ["fail", "ไม่ผ่านเงื่อนไข"], ["miss", "ไม่ได้รับวันนี้"], ["lock", "ยังไม่ถึงวัน"]
        ];
        return hero({ icon: "ph-fill ph-calendar-check", tone: "green", title: "เช็คอินรายวัน", sub: "รางวัลวันนี้: 10 เครดิต", stat: "1/30", statLabel: "วัน" }) +
          sec("ปฏิทินเช็คอิน", '<div class="act-caldays">' + cells + "</div>") +
          sec("คำอธิบายสถานะ", '<div class="act-legend">' + legend.map(function (l) {
            return '<span class="act-legend__i"><i class="act-dot act-dot--' + l[0] + '"></i>' + l[1] + "</span>";
          }).join("") + "</div>");
      }
    }
  };

  var ORDER = ["freeCredit", "promotion", "freeDiamond", "couponCode", "randomBox", "wheel", "ranking", "income", "cashback", "bonusTracker", "shop", "checkin"];

  /* ---------- copy-to-clipboard (scoped) ---------- */
  overlay.addEventListener("click", function (e) {
    var t = e.target.closest("[data-copy]");
    if (!t) return;
    var val = t.getAttribute("data-copy");
    try { navigator.clipboard.writeText(val); } catch (err) {}
    var old = t.textContent; t.textContent = "คัดลอกแล้ว!";
    setTimeout(function () { t.textContent = old; }, 1400);
  });

  /* ---------- render ---------- */
  function renderHub() {
    stack = ["hub"];
    titleEl.textContent = "กิจกรรมสมาชิก";
    backBtn.classList.add("is-hidden");
    var html = '<div class="act-hubgrid">' + ORDER.map(function (k) {
      var a = ACT[k];
      return '<button class="act-tile act-tile--' + (a.tone || "violet") + '" data-act="' + k + '">' +
        (a.badge ? '<span class="act-tile__badge">' + a.badge + "</span>" : "") +
        '<span class="act-tile__ico"><i class="' + a.icon + '"></i></span>' +
        '<span class="act-tile__label">' + a.tile + "</span></button>";
    }).join("") + "</div>";
    bodyEl.innerHTML = html;
    bodyEl.scrollTop = 0;
    overlay.querySelectorAll("[data-act]").forEach(function (b) {
      b.addEventListener("click", function () { renderDetail(b.getAttribute("data-act")); });
    });
  }

  function renderDetail(key) {
    var a = ACT[key];
    if (!a) return;
    stack.push(key);
    titleEl.textContent = a.title;
    backBtn.classList.remove("is-hidden");
    bodyEl.innerHTML = a.html();
    bodyEl.scrollTop = 0;
    if (typeof a.after === "function") a.after();
  }

  if (backBtn) backBtn.addEventListener("click", function () { renderHub(); });

  /* ---------- triggers ---------- */
  if (fab) fab.addEventListener("click", function () { renderHub(); openOv(); });

  /* map existing sidebar / promo buttons by text -> open detail (listeners only) */
  var TEXTMAP = [
    ["เครดิตฟรี", "freeCredit"], ["โปรโมชั่น", "promotion"], ["กงล้อ", "wheel"],
    ["เช็คอิน", "checkin"], ["ranking", "ranking"], ["แนะนำเพื่อน", "income"]
  ];
  function wire(el) {
    var txt = (el.textContent || "").toLowerCase();
    for (var i = 0; i < TEXTMAP.length; i++) {
      if (txt.indexOf(TEXTMAP[i][0].toLowerCase()) >= 0) {
        el.addEventListener("click", function (key) {
          return function () { renderDetail(key); openOv(); };
        }(TEXTMAP[i][1]));
        return;
      }
    }
  }
  document.querySelectorAll(".side-nav .nav-item, .promo-card, .refer-btn").forEach(wire);
})();


/* =========================================================
   THEME SWITCHER — remembers choice, isolated from app logic
   ========================================================= */
(function () {
  var KEY = 'fling.theme';
  var root = document.getElementById('themeSwitch');
  if (!root) return;
  var btn = document.getElementById('themeSwitchBtn');
  var menu = document.getElementById('themeMenu');
  var opts = root.querySelectorAll('[data-theme-set]');

  function applyTheme(name) {
    if (name) document.body.setAttribute('data-theme', name);
    else document.body.removeAttribute('data-theme');
    opts.forEach(function (o) {
      o.classList.toggle('is-active', (o.getAttribute('data-theme-set') || '') === (name || ''));
    });
  }

  function close() {
    root.classList.remove('is-open');
    btn.setAttribute('aria-expanded', 'false');
  }

  // restore saved choice
  var saved = '';
  try { saved = localStorage.getItem(KEY) || ''; } catch (e) {}
  applyTheme(saved);

  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    var open = root.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  opts.forEach(function (o) {
    o.addEventListener('click', function () {
      var name = o.getAttribute('data-theme-set') || '';
      applyTheme(name);
      try { localStorage.setItem(KEY, name); } catch (e) {}
      close();
    });
  });

  document.addEventListener('click', function (e) {
    if (!root.contains(e.target)) close();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });
})();

