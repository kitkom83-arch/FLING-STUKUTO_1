(() => {
  "use strict";
  const query = new URLSearchParams(location.search);
  const provider = query.get("provider") || "PG";
  const gameCode = query.get("game") || "fortune_tiger";
  const siteCode = (query.get("site") || "PG77").toUpperCase();

  const $ = (id) => document.getElementById(id);
  const el = {
    balance: $("balance"), amount: $("amount"), msg: $("msg"), outcome: $("outcome"),
    reels: $("reels"), title: $("title"), providerLabel: $("provider-label"),
    in: $("in"), out: $("out"), play: $("play"), back: $("back"),
    loader: $("loader"), history: $("history"), refreshHistory: $("refresh-history"),
  };

  const REEL_SYMBOLS = ["🍒", "🔔", "💎", "7️⃣", "⭐", "🍀", "🐯", "👑"];

  el.title.textContent = gameCode.replace(/_/g, " ");
  el.providerLabel.textContent = provider;

  function token() {
    return localStorage.getItem("pg77_member_token") || "";
  }

  function note(message, isError) {
    el.msg.textContent = message || "";
    el.msg.className = isError ? "msg error" : "msg";
  }

  function showToast(message, type) {
    const t = $("toast");
    t.textContent = message;
    t.className = "game-toast " + (type || "");
    t.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { t.hidden = true; }, 2200);
  }

  function amount() {
    const value = Number(el.amount.value);
    if (!Number.isFinite(value) || value <= 0) throw new Error("ระบุจำนวนมากกว่า 0");
    return value.toFixed(2);
  }

  function money(v) {
    return Number(v || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  async function api(path, options = {}) {
    const res = await fetch("/api" + path, {
      method: options.method || "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Site-Code": siteCode,
        Authorization: "Bearer " + token(),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.success) {
      throw new Error((data && data.message) || "ทำรายการไม่สำเร็จ");
    }
    return data.data;
  }

  function lock(isLocked) {
    [el.in, el.out, el.play].forEach((b) => { b.disabled = isLocked; });
  }

  function hideLoader() {
    el.loader.classList.add("hide");
    setTimeout(() => { el.loader.style.display = "none"; }, 350);
  }

  // Instant Back to the game lobby.
  el.back.addEventListener("click", () => {
    // Prefer browser back if we came from the lobby; else go to lobby URL.
    if (document.referrer && document.referrer.includes("/member")) {
      history.back();
    } else {
      location.assign("/member/games?site=" + encodeURIComponent(siteCode));
    }
  });

  // Bet step buttons.
  document.querySelectorAll(".step").forEach((btn) => {
    btn.addEventListener("click", () => {
      const step = Number(btn.dataset.step) || 0;
      const next = Math.max(1, (Number(el.amount.value) || 0) + step);
      el.amount.value = next;
    });
  });

  async function refreshBalance() {
    const data = await api("/game/balance/mock?provider=" + encodeURIComponent(provider));
    el.balance.textContent = money(data.balance);
  }

  async function transfer(direction) {
    lock(true);
    note(direction === "in" ? "กำลังเติมเข้าเกม..." : "กำลังถอนออก...");
    try {
      const data = await api("/game/transfer-" + direction + "/mock", {
        method: "POST",
        body: { provider, amount: amount() },
      });
      el.balance.textContent = money(data.gameBalance.balance);
      showToast(direction === "in" ? "เติมเข้าเกมแล้ว" : "ถอนออกจากเกมแล้ว", "win");
      note("");
    } catch (error) {
      note(error.message, true);
      showToast(error.message, "err");
    } finally {
      lock(false);
    }
  }

  function spinReels() {
    el.reels.classList.add("spinning");
    const interval = setInterval(() => {
      Array.from(el.reels.children).forEach((s) => {
        s.textContent = REEL_SYMBOLS[Math.floor(Math.random() * REEL_SYMBOLS.length)];
      });
    }, 90);
    return interval;
  }

  async function play() {
    lock(true);
    el.outcome.textContent = "";
    el.outcome.className = "outcome";
    const spin = spinReels();
    // Fire the API and a minimum spin duration together for a smooth feel.
    const [data] = await Promise.all([
      api("/game/play/mock", { method: "POST", body: { provider, game_code: gameCode, bet_amount: amount() } })
        .catch((error) => ({ __error: error })),
      new Promise((r) => setTimeout(r, 700)),
    ]);
    clearInterval(spin);
    el.reels.classList.remove("spinning");

    if (data && data.__error) {
      note(data.__error.message, true);
      showToast(data.__error.message, "err");
      lock(false);
      return;
    }

    el.balance.textContent = money(data.gameBalance.balance);
    const win = data.outcome.result === "win";
    // Settle reels to a themed result.
    Array.from(el.reels.children).forEach((s) => {
      s.textContent = win ? "7️⃣" : REEL_SYMBOLS[Math.floor(Math.random() * REEL_SYMBOLS.length)];
    });
    el.outcome.textContent = win ? `🎉 ชนะ +${money(data.round.winAmount)}` : "เสียใจด้วย ลองใหม่";
    el.outcome.className = "outcome " + (win ? "win" : "lose");
    note("");
    lock(false);
    loadHistory();
  }

  async function loadHistory() {
    try {
      const rows = await api("/game/bet-history/mock");
      if (!rows || !rows.length) {
        el.history.innerHTML = '<div class="history-empty">ยังไม่มีประวัติ</div>';
        return;
      }
      el.history.innerHTML = rows.slice(0, 20).map((r) => {
        const win = Number(r.winAmount) > 0;
        const d = new Date(r.playedAt || r.createdAt);
        const p = (x) => String(x).padStart(2, "0");
        const time = `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
        return `<div class="history-row">
          <span class="h-time">${time}</span>
          <span>เดิมพัน ฿${money(r.betAmount)}</span>
          <span class="h-result ${win ? "win" : "lose"}">${win ? "+฿" + money(r.winAmount) : "แพ้"}</span>
        </div>`;
      }).join("");
    } catch (_e) {
      el.history.innerHTML = '<div class="history-empty">โหลดประวัติไม่สำเร็จ</div>';
    }
  }

  el.in.addEventListener("click", () => transfer("in"));
  el.out.addEventListener("click", () => transfer("out"));
  el.play.addEventListener("click", play);
  el.refreshHistory.addEventListener("click", loadHistory);

  // ---- Boot: instant-feel entry ----
  async function boot() {
    if (!token()) {
      hideLoader();
      lock(true);
      note("กรุณาเข้าสู่ระบบจากหน้า Member Portal ก่อน", true);
      return;
    }
    try {
      await refreshBalance();
      // Auto-transfer a small starter amount if the in-game balance is 0,
      // so the player can start immediately (mock convenience).
      if (Number(el.balance.textContent.replace(/,/g, "")) <= 0) {
        try {
          const data = await api("/game/transfer-in/mock", { method: "POST", body: { provider, amount: "50.00" } });
          el.balance.textContent = money(data.gameBalance.balance);
          showToast("เติมเครดิตเริ่มต้น ฿50 เข้าเกม", "win");
        } catch (_e) { /* wallet may be empty; ignore */ }
      }
      note("พร้อมเล่น");
      loadHistory();
    } catch (error) {
      note(error.message, true);
    } finally {
      hideLoader();
      lock(false);
    }
  }
  boot();
})();
