(() => {
  "use strict";

  const searchInput = document.getElementById("search");
  const providerSelect = document.getElementById("provider");
  const gamesElement = document.getElementById("games");
  const countElement = document.getElementById("count");
  const statusElement = document.getElementById("status");
  const siteLabelElement = document.getElementById("site-label");

  const parameters = new URLSearchParams(window.location.search);
  const siteCode = String(parameters.get("site") || "PG77").trim().toUpperCase();

  let allGames = [];

  siteLabelElement.textContent = "Site: " + siteCode;

  function setStatus(message, type) {
    statusElement.textContent = message;
    statusElement.dataset.type = type || "info";
  }

  function visibleGames() {
    const search = searchInput.value.trim().toLocaleLowerCase();
    const provider = providerSelect.value;

    return allGames.filter((game) => {
      const searchable = [
        game.gameName,
        game.gameCode,
        game.provider,
      ].join(" ").toLocaleLowerCase();

      return (!search || searchable.includes(search)) &&
        (!provider || game.provider === provider);
    });
  }

  function createCard(game) {
    const card = document.createElement("article");
    card.className = "game-card";

    const media = document.createElement("div");
    media.className = "game-media";

    if (game.thumbnail) {
      const image = document.createElement("img");
      image.src = game.thumbnail;
      image.alt = "";
      image.loading = "lazy";
      image.referrerPolicy = "no-referrer";
      image.addEventListener("error", () => {
        image.remove();
        media.classList.add("thumbnail-missing");
      });
      media.append(image);
    } else {
      media.classList.add("thumbnail-missing");
    }

    const body = document.createElement("div");
    body.className = "game-body";

    const provider = document.createElement("p");
    provider.className = "provider";
    provider.textContent = game.provider || "OroPlay";

    const name = document.createElement("h2");
    name.textContent = game.gameName || game.gameCode || "Unknown game";

    const code = document.createElement("p");
    code.className = "game-code";
    code.textContent = game.gameCode || "";

    const unavailable = document.createElement("span");
    unavailable.className = "read-only";
    unavailable.textContent = game.underMaintenance
      ? "กำลังปรับปรุง"
      : "ดูรายการ בלבד";

    body.append(provider, name, code, unavailable);
    card.append(media, body);
    return card;
  }

  function render() {
    const games = visibleGames();
    gamesElement.replaceChildren(...games.map(createCard));
    countElement.textContent = "พบ " + games.length + " เกม";

    if (!games.length) {
      setStatus("ไม่พบเกมที่ตรงกับคำค้น", "info");
    } else {
      setStatus("Catalog อัปเดตแล้ว · การเปิดเกมปิดอยู่", "success");
    }
  }

  function populateProviders() {
    const providers = [...new Set(
      allGames.map((game) => game.provider).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b));

    for (const provider of providers) {
      const option = document.createElement("option");
      option.value = provider;
      option.textContent = provider;
      providerSelect.append(option);
    }
  }

  async function loadCatalog() {
    setStatus("กำลังโหลด catalog...", "info");

    try {
      const response = await fetch("/api/games/catalog", {
        headers: {
          Accept: "application/json",
          "X-Site-Code": siteCode,
        },
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok || !payload.success || !Array.isArray(payload.data)) {
        throw new Error("Catalog is unavailable.");
      }

      allGames = payload.data
        .filter((game) => game && game.gameCode)
        .sort((left, right) =>
          String(left.gameName || left.gameCode).localeCompare(
            String(right.gameName || right.gameCode)
          )
        );

      populateProviders();
      render();
    } catch (_error) {
      countElement.textContent = "ไม่สามารถโหลดเกม";
      gamesElement.replaceChildren();
      setStatus("Catalog ยังไม่พร้อม กรุณาลองใหม่ภายหลัง", "error");
    }
  }

  searchInput.addEventListener("input", render);
  providerSelect.addEventListener("change", render);

  loadCatalog();
})();
