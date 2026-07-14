(() => {
  const query = new URLSearchParams(location.search);
  const provider = query.get("provider") || "PG";
  const gameCode = query.get("game") || "fortune_tiger";
  const elements = Object.fromEntries(
    ["balance", "amount", "msg", "round", "in", "out", "play", "title"].map((id) => [
      id,
      document.getElementById(id),
    ])
  );

  elements.title.textContent = gameCode.replace(/_/g, " ");

  function token() {
    const memberToken = localStorage.getItem("pg77_member_token");
    if (memberToken) return memberToken;
    try {
      return JSON.parse(localStorage.getItem("pg77_member_session_v1") || "{}").token || "";
    } catch {
      return "";
    }
  }

  function note(message, isError) {
    elements.msg.textContent = message;
    elements.msg.className = isError ? "msg error" : "msg";
  }

  function amount() {
    const value = Number(elements.amount.value);
    if (!Number.isFinite(value) || value <= 0) throw new Error("ระบุจำนวนมากกว่า 0");
    return value.toFixed(2);
  }

  async function api(path, options = {}) {
    const response = await fetch("/api" + path, {
      method: options.method || "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: "Bearer " + token(),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || !data.success) {
      throw new Error((data && data.message) || "ทำรายการไม่สำเร็จ");
    }
    return data.data;
  }

  function lock(isLocked) {
    ["in", "out", "play"].forEach((key) => {
      elements[key].disabled = isLocked;
    });
  }

  async function refresh() {
    if (!token()) {
      lock(true);
      note("กรุณาเข้าสู่ระบบจากหน้า Member Portal ก่อน", true);
      return;
    }
    const data = await api("/game/balance/mock?provider=" + encodeURIComponent(provider));
    elements.balance.textContent = data.balance + " " + data.currency;
    lock(false);
    note("พร้อมเล่นด้วยเครดิตในเกม");
  }

  async function transfer(direction) {
    lock(true);
    try {
      const data = await api("/game/transfer-" + direction + "/mock", {
        method: "POST",
        body: { provider, amount: amount() },
      });
      elements.balance.textContent = data.gameBalance.balance + " THB";
      note(direction === "in" ? "นำเครดิตเข้าเกมแล้ว" : "นำเครดิตออกเกมแล้ว");
    } catch (error) {
      note(error.message, true);
    } finally {
      lock(false);
    }
  }

  async function play() {
    lock(true);
    try {
      const data = await api("/game/play/mock", {
        method: "POST",
        body: { provider, game_code: gameCode, bet_amount: amount() },
      });
      elements.balance.textContent = data.gameBalance.balance + " THB";
      elements.round.textContent =
        data.outcome.result === "win"
          ? "ชนะ " + data.round.winAmount + " เครดิต"
          : "รอบนี้ไม่ชนะ";
      note("บันทึกรอบเกมใน local DB แล้ว");
    } catch (error) {
      note(error.message, true);
    } finally {
      lock(false);
    }
  }

  elements.in.onclick = () => transfer("in");
  elements.out.onclick = () => transfer("out");
  elements.play.onclick = play;
  refresh().catch((error) => note(error.message, true));
})();
