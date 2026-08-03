"use strict";

// Derive a member-lobby category from a game's providerCode/vendorCode.
//
// WHY: the synced OroPlay catalog stores almost every game with category
// "other" (the upstream proxy does not classify them). The vendorCode prefix
// (slot-*, casino-*, fishing-*, board-*, ...) is the reliable signal for
// grouping games into the lobby's categories (slot / live / fishing / card /
// lotto / sport). We only derive when the stored category is missing or the
// catch-all "other", so any real admin-set classification is preserved.

const KNOWN_CATEGORIES = new Set(["slot", "live", "fishing", "card", "lotto", "sport"]);

function deriveCategory(providerCode, storedCategory, gameName) {
  const stored = String(storedCategory || "").trim().toLowerCase();
  if (stored && stored !== "other" && KNOWN_CATEGORIES.has(stored)) return stored;

  const v = String(providerCode || "").toLowerCase();
  const n = String(gameName || "").toLowerCase();
  const hay = `${v} ${stored} ${n}`;

  if (/^slot|slot-|slots?\b/.test(v) || /slot/.test(stored)) return "slot";
  if (/^casino|casino-|live/.test(v) || /live|casino|baccarat|roulette|dragon|blackjack|sicbo|dealer/.test(hay)) return "live";
  if (/fish/.test(hay)) return "fishing";
  if (/lotto|lottery|keno|bingo/.test(hay)) return "lotto";
  if (/card|poker|dummy|pokdeng|holdem/.test(hay)) return "card";

  // Vendor-prefix fallbacks.
  if (v.startsWith("slot-")) return "slot";
  if (v.startsWith("casino-")) return "live";
  if (v.startsWith("fishing-")) return "fishing";
  if (v.startsWith("board-")) return "card";
  if (v.startsWith("sport-")) return "sport";
  if (v.startsWith("mini-")) return "slot"; // crash/instant games live under slots

  // Keep a meaningful stored value if we have one, else the safest default
  // (most OroPlay vendors are slots).
  return stored && stored !== "other" ? stored : "slot";
}

// Map a featured section's lobbyCategory to the providerCode prefixes that feed
// it, so the featured-section auto-fill can pull matching games from the DB
// with an indexed `startsWith` query.
function providerPrefixesForCategory(lobbyCategory) {
  const c = String(lobbyCategory || "").trim().toLowerCase();
  switch (c) {
    case "slot": return ["slot-", "mini-"];
    case "live":
    case "casino": return ["casino-"];
    case "fishing": return ["fishing-"];
    case "card":
    case "board": return ["board-", "card-"];
    case "sport": return ["sport-"];
    case "lotto": return ["lotto-", "lottery-"];
    default: return [];
  }
}

module.exports = { deriveCategory, providerPrefixesForCategory, KNOWN_CATEGORIES };
