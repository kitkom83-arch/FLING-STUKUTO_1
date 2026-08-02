const assert = require("assert");
const {
  normalizeHistory,
} = require("../game-provider-oroplay/oroplayProductionTransferClient");
const { toDecimal } = require("../utils/money");

// Regression guard: OroPlay /betting/history/by-date-v2 rows carry BOTH betAmount
// and winAmount (confirmed live in docs/API_MAPPING.md). normalizeHistory used to
// drop winAmount, so the admin Winlose report always rolled up win=0 / profit=bet.
// This locks in that winAmount (and profit) survive normalization.
function run() {
  // 1) Live-evidence shape from API_MAPPING.md (a pure loss round).
  const loss = normalizeHistory({
    histories: [
      {
        transactionId: "T-LOSS",
        gameCode: "fortune-tiger",
        betAmount: "10.00",
        winAmount: "0.00",
        beforeBalance: "10.00",
        afterBalance: "0.00",
        status: "1",
      },
    ],
  });
  assert.strictEqual(loss.length, 1, "one row expected");
  assert.strictEqual(loss[0].betAmount, 10, "betAmount must be extracted");
  assert.strictEqual(loss[0].winAmount, 0, "winAmount must be extracted (loss)");
  assert.strictEqual(loss[0].profitAmount, -10, "player net on a full loss is -bet");

  // 2) A winning round must expose the real win so the report is not always 0.
  const win = normalizeHistory([
    { transactionId: "T-WIN", gameCode: "fortune-tiger", betAmount: "10.00", winAmount: "25.00" },
  ]);
  assert.strictEqual(win[0].winAmount, 25, "winAmount must survive normalization");
  assert.strictEqual(win[0].profitAmount, 15, "player net = win - bet");

  // 3) The admin rollup (bet, win, house profit) must reflect wins. With the bug,
  //    win would be 0 and house profit would wrongly show +20 instead of -5.
  const rows = normalizeHistory({
    histories: [
      { betAmount: "10.00", winAmount: "25.00" },
      { betAmount: "10.00", winAmount: "0.00" },
    ],
  });
  let bet = toDecimal("0.00");
  let winTotal = toDecimal("0.00");
  for (const row of rows) {
    bet = bet.plus(toDecimal(row.betAmount || 0));
    winTotal = winTotal.plus(toDecimal(row.winAmount || 0));
  }
  const houseProfit = bet.minus(winTotal);
  assert.strictEqual(bet.toFixed(2), "20.00", "total bet");
  assert.strictEqual(winTotal.toFixed(2), "25.00", "total win must not be zero");
  assert.strictEqual(houseProfit.toFixed(2), "-5.00", "house profit must reflect the payout");

  // 4) Alternate provider field spellings still map to winAmount.
  const alt = normalizeHistory([{ bet_amount: "5.00", payout: "8.00" }]);
  assert.strictEqual(alt[0].betAmount, 5, "snake_case betAmount");
  assert.strictEqual(alt[0].winAmount, 8, "payout maps to winAmount");

  console.log("oroplay betting-history winAmount safety: PASS");
}

try {
  run();
} catch (error) {
  console.error("oroplay betting-history winAmount safety: FAIL", error.message);
  process.exit(1);
}
