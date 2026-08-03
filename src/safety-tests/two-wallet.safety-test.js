const assert = require("assert");
const { Prisma } = require("@prisma/client");
const walletService = require("../services/wallet.service");

// Minimal in-memory Prisma-transaction mock exercising the REAL wallet.service
// money logic (not a reimplementation). Only the methods createWalletMovement
// and its helpers touch are implemented.
function createTxMock({ userId, siteId = "site_1", balances = {} }) {
  const dec = (v) => new Prisma.Decimal(v || "0.00");
  const account = {
    id: "wallet_1",
    userId,
    siteId,
    currency: "THB",
    balance: dec(balances.balance),
    cashBalance: dec(balances.cashBalance),
    bonusBalance: dec(balances.bonusBalance),
    frozenCashBalance: dec(balances.frozenCashBalance),
  };
  const ledger = [];
  const tx = {
    user: {
      findUnique: async () => ({ siteId }),
    },
    walletAccount: {
      findUnique: async ({ where }) => (where.userId === userId ? account : null),
      create: async ({ data }) => Object.assign(account, data),
      update: async ({ data }) => Object.assign(account, data),
    },
    walletLedger: {
      create: async ({ data }) => {
        const row = { id: `ledger_${ledger.length + 1}`, ...data };
        ledger.push(row);
        return row;
      },
    },
  };
  return { tx, account, ledger };
}

function assertInvariant(account, label) {
  const total = new Prisma.Decimal(account.cashBalance)
    .plus(account.bonusBalance)
    .plus(account.frozenCashBalance);
  assert.strictEqual(
    total.toFixed(2),
    new Prisma.Decimal(account.balance).toFixed(2),
    `[${label}] balance must equal cash+bonus+frozen`
  );
}

async function run() {
  const userId = "user_two_wallet";
  const ref = { referenceType: "test", referenceId: "ref_1" };

  // 1) Deposit routes to cash pocket, total tracks it.
  {
    const { tx, account } = createTxMock({ userId });
    await walletService.createWalletMovement({
      tx,
      userId,
      type: "deposit",
      amount: "300.00",
      walletKind: "cash",
      ...ref,
      createdByType: "system",
    });
    assert.strictEqual(account.cashBalance.toFixed(2), "300.00");
    assert.strictEqual(account.bonusBalance.toFixed(2), "0.00");
    assert.strictEqual(account.balance.toFixed(2), "300.00");
    assertInvariant(account, "deposit-cash");
  }

  // 2) Claim promo: deposit 100 -> bonus, +50 bonus granted, freeze remaining 200 cash.
  {
    const { tx, account } = createTxMock({ userId, balances: { balance: "300", cashBalance: "300" } });
    await walletService.moveCashToBonus({ tx, userId, amount: "100.00", ...ref });
    await walletService.createWalletMovement({
      tx,
      userId,
      type: "promotion_bonus",
      amount: "50.00",
      walletKind: "bonus",
      ...ref,
      createdByType: "system",
    });
    await walletService.freezeCash({ tx, userId, amount: "200.00", ...ref });

    assert.strictEqual(account.cashBalance.toFixed(2), "0.00", "cash fully moved/frozen");
    assert.strictEqual(account.bonusBalance.toFixed(2), "150.00", "bonus = 100 deposit + 50 granted");
    assert.strictEqual(account.frozenCashBalance.toFixed(2), "200.00", "remaining cash frozen but shown");
    assert.strictEqual(account.balance.toFixed(2), "350.00", "total unchanged = 300 + 50 granted");
    assertInvariant(account, "claim-promo");
  }

  // 3) Bonus debit cannot dip into cash/frozen.
  {
    const { tx } = createTxMock({ userId, balances: { balance: "350", bonusBalance: "150", frozenCashBalance: "200" } });
    await assert.rejects(
      () =>
        walletService.createWalletMovement({
          tx,
          userId,
          type: "game_debit_mock",
          amount: "200.00",
          walletKind: "bonus",
          ...ref,
          createdByType: "system",
        }),
      /Insufficient bonus wallet balance/
    );
  }

  // 4) Forfeit remaining bonus + unfreeze all cash (bust / promo end).
  {
    const { tx, account } = createTxMock({
      userId,
      balances: { balance: "200.80", bonusBalance: "0.80", frozenCashBalance: "200" },
    });
    const forfeit = await walletService.forfeitBonus({ tx, userId, ...ref });
    assert.strictEqual(forfeit.forfeited.toFixed(2), "0.80");
    assert.strictEqual(account.bonusBalance.toFixed(2), "0.00");
    const unfreeze = await walletService.unfreezeAllCash({ tx, userId, ...ref });
    assert.strictEqual(unfreeze.released.toFixed(2), "200.00");
    assert.strictEqual(account.cashBalance.toFixed(2), "200.00");
    assert.strictEqual(account.frozenCashBalance.toFixed(2), "0.00");
    assert.strictEqual(account.balance.toFixed(2), "200.00", "bonus forfeited, cash restored");
    assertInvariant(account, "bust-clear");
  }

  // 5) activatePromotionWallet: deposit 100 landed on top of 500 old cash,
  //    promo locks the 100 deposit into bonus and freezes ALL remaining cash.
  {
    const { tx, account } = createTxMock({ userId, balances: { balance: "600", cashBalance: "600" } });
    const result = await walletService.activatePromotionWallet({
      tx,
      userId,
      depositPortion: "100.00",
      ...ref,
    });
    assert.strictEqual(result.moved.toFixed(2), "100.00");
    assert.strictEqual(result.frozen.toFixed(2), "500.00");
    assert.strictEqual(account.cashBalance.toFixed(2), "0.00", "no free cash during promo");
    assert.strictEqual(account.bonusBalance.toFixed(2), "100.00");
    assert.strictEqual(account.frozenCashBalance.toFixed(2), "500.00");
    assert.strictEqual(account.balance.toFixed(2), "600.00");
    assertInvariant(account, "activate-promo");
  }

  // 6) Withdraw cap settlement: turnover met, bonus ballooned to 10000, cap 600,
  //    200 cash still frozen. Pay 600, forfeit 9400 excess, release 200 cash.
  {
    const { tx, account } = createTxMock({
      userId,
      balances: { balance: "10200", bonusBalance: "10000", frozenCashBalance: "200" },
    });
    // approve debits the capped payout from the bonus wallet
    await walletService.createWalletMovement({
      tx,
      userId,
      type: "withdraw",
      amount: "600.00",
      walletKind: "bonus",
      ...ref,
      createdByType: "admin",
    });
    const forfeit = await walletService.forfeitBonus({ tx, userId, ...ref });
    assert.strictEqual(forfeit.forfeited.toFixed(2), "9400.00", "excess above cap forfeited");
    const unfreeze = await walletService.unfreezeAllCash({ tx, userId, ...ref });
    assert.strictEqual(unfreeze.released.toFixed(2), "200.00");
    assert.strictEqual(account.bonusBalance.toFixed(2), "0.00");
    assert.strictEqual(account.frozenCashBalance.toFixed(2), "0.00");
    assert.strictEqual(account.cashBalance.toFixed(2), "200.00", "back to free state with old cash");
    assert.strictEqual(account.balance.toFixed(2), "200.00");
    assertInvariant(account, "withdraw-cap");
  }

  // 7) maxBonus cap enforcement (metadata.maxBonus). 0/none = unlimited; >0 = clamp.
  {
    const promoSvc = require("../services/promotion.service");

    // percent bonus that exceeds cap gets clamped
    const pctCapped = promoSvc.calculateDepositBonus(
      { bonusType: "percent", bonusValue: "100", metadata: { maxBonus: 300 } },
      new Prisma.Decimal("1000")
    );
    assert.strictEqual(pctCapped.toFixed(2), "300.00", "percent bonus capped to maxBonus");

    // percent bonus below cap unchanged
    const pctUnder = promoSvc.calculateDepositBonus(
      { bonusType: "percent", bonusValue: "100", metadata: { maxBonus: 300 } },
      new Prisma.Decimal("100")
    );
    assert.strictEqual(pctUnder.toFixed(2), "100.00", "bonus below cap unchanged");

    // maxBonus = 0 => unlimited
    const noCap = promoSvc.calculateDepositBonus(
      { bonusType: "percent", bonusValue: "100", metadata: { maxBonus: 0 } },
      new Prisma.Decimal("5000")
    );
    assert.strictEqual(noCap.toFixed(2), "5000.00", "maxBonus=0 means unlimited");

    // no metadata => unlimited
    const noMeta = promoSvc.calculateDepositBonus(
      { bonusType: "percent", bonusValue: "50" },
      new Prisma.Decimal("5000")
    );
    assert.strictEqual(noMeta.toFixed(2), "2500.00", "missing metadata means unlimited");

    // fixed bonus above cap gets clamped
    const fixedCapped = promoSvc.calculateDepositBonus(
      { bonusType: "fixed", bonusValue: "1000", metadata: { maxBonus: 500 } },
      new Prisma.Decimal("100")
    );
    assert.strictEqual(fixedCapped.toFixed(2), "500.00", "fixed bonus capped to maxBonus");

    // claim-path calculateBonus also honours the cap
    const claimCapped = promoSvc.calculateBonus(
      { bonusType: "percent", bonusValue: "100", minDeposit: "1000", metadata: { maxBonus: 200 } }
    );
    assert.strictEqual(claimCapped.toFixed(2), "200.00", "claim bonus capped to maxBonus");

    // resolveMaxBonus returns null for invalid / <=0 values
    assert.strictEqual(promoSvc.resolveMaxBonus({ metadata: { maxBonus: -5 } }), null, "negative cap => null");
    assert.strictEqual(promoSvc.resolveMaxBonus({ metadata: {} }), null, "no cap => null");
    assert.strictEqual(promoSvc.resolveMaxBonus({}), null, "no metadata => null");
  }

  console.log("two-wallet safety: PASS");
}

run().catch((error) => {
  console.error("two-wallet safety: FAIL", error.message);
  process.exit(1);
});
