const crypto = require("crypto");
const prisma = require("../../config/prisma");
const { assertPositiveAmount, toDecimal } = require("../../utils/money");
const { transactionId } = require("../../utils/ids");
const {
  createWalletMovement,
  ensureWallet,
  forfeitBonus,
  unfreezeAllCash,
} = require("../../services/wallet.service");
const turnoverService = require("../../services/turnover.service");
const GameProviderAdapter = require("./GameProviderAdapter");

// While a promotion is in effect, game funding/settlement flows through the
// bonus wallet; otherwise it uses the free cash wallet.
async function resolvePlayWalletKind(tx, userId, siteId) {
  const inPromo = await turnoverService.hasActivePromotion(userId, siteId, tx);
  return inPromo ? "bonus" : "cash";
}

// Rule: when the bonus wallet drops below 1 baht while turnover is still unmet,
// the promotion is lost — forfeit the dust, clear the turnover, and release the
// frozen cash so the member returns to a free (bonus-free) state.
async function settleBustIfBonusEmpty(tx, user, siteId) {
  const unmet = await turnoverService.hasUnmetTurnover(user.id, siteId, tx);
  if (!unmet) return { busted: false };
  const wallet = await ensureWallet(user.id, tx, siteId);
  if (toDecimal(wallet.bonusBalance).gte(1)) return { busted: false };

  const ref = { referenceType: "promotion_bust", referenceId: `${user.id}:${Date.now()}` };
  await forfeitBonus({ tx, userId: user.id, siteId, ...ref, note: "Bonus emptied before turnover met" });
  await unfreezeAllCash({ tx, userId: user.id, siteId, ...ref, note: "Release frozen cash after promo lost" });
  const cleared = await turnoverService.clearPromotion(user.id, siteId, tx, "failed");
  return { busted: true, cleared };
}

const PROVIDERS = [
  { code: "PG", name: "PG Soft" },
  { code: "JILI", name: "JILI" },
  { code: "PRAGMATIC", name: "Pragmatic Play" },
  { code: "EVO", name: "Evolution" },
  { code: "JOKER", name: "Joker Gaming" },
];

const GAMES = {
  PG: [
    { code: "fortune_tiger", name: "Fortune Tiger", category: "slot" },
    { code: "fortune_rabbit", name: "Fortune Rabbit", category: "slot" },
  ],
  JILI: [{ code: "mahjong_ways", name: "Mahjong Ways", category: "slot" }],
  PRAGMATIC: [{ code: "sweet_bonanza", name: "Sweet Bonanza", category: "slot" }],
  EVO: [{ code: "baccarat_mock", name: "Baccarat Mock", category: "live" }],
  JOKER: [{ code: "joker_treasure_mock", name: "Joker Treasure Mock", category: "slot" }],
};

const THUMBNAIL = "/oroplay-demo/game-art.svg";

class MockGameProviderAdapter extends GameProviderAdapter {
  listProviders() {
    return PROVIDERS;
  }

  listGames(providerCode) {
    return (GAMES[providerCode] || []).map((game, index) => ({
      ...game,
      vendorCode: providerCode,
      provider: (PROVIDERS.find((item) => item.code === providerCode) || {}).name || providerCode,
      thumbnail: THUMBNAIL,
      isNew: index === 0,
      underMaintenance: game.code === "fortune_rabbit",
    }));
  }

  listCatalog() {
    return PROVIDERS.flatMap((provider) => this.listGames(provider.code));
  }

  createPlayer(user) {
    return {
      provider_player_id: `MOCK-${user.id}`,
      username: user.username || user.phone,
      status: "created",
    };
  }

  async getBalance(user, provider = "PG", siteId = null) {
    const resolvedSiteId = siteId || user.siteId;
    const balance = await prisma.gameBalance.findUnique({
      where: {
        siteId_userId_provider: {
          siteId: resolvedSiteId,
          userId: user.id,
          provider,
        },
      },
    });
    return {
      provider,
      balance: balance ? balance.balance : toDecimal("0.00"),
      currency: "THB",
    };
  }

  async transferIn(user, amount, provider = "PG", siteId = null) {
    const transferAmount = assertPositiveAmount(amount);
    const resolvedSiteId = siteId || user.siteId;
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.gameTransfer.create({
        data: {
          siteId: resolvedSiteId,
          transactionId: transactionId("GTR"),
          userId: user.id,
          provider,
          type: "transfer_in",
          amount: transferAmount,
          status: "pending",
        },
      });

      const walletKind = await resolvePlayWalletKind(tx, user.id, resolvedSiteId);
      const movement = await createWalletMovement({
        tx,
        userId: user.id,
        siteId: resolvedSiteId,
        type: "game_debit_mock",
        amount: transferAmount,
        walletKind,
        referenceType: "game_transfer",
        referenceId: transfer.id,
        createdByType: "system",
        note: `Mock transfer in to ${provider}`,
      });

      const gameBalance = await tx.gameBalance.upsert({
        where: {
          siteId_userId_provider: {
            siteId: resolvedSiteId,
            userId: user.id,
            provider,
          },
        },
        update: { balance: { increment: transferAmount } },
        create: {
          siteId: resolvedSiteId,
          userId: user.id,
          provider,
          balance: transferAmount,
        },
      });

      const updatedTransfer = await tx.gameTransfer.update({
        where: { id: transfer.id },
        data: {
          walletLedgerId: movement.ledger.id,
          status: "success",
        },
      });

      return { transfer: updatedTransfer, wallet: movement.wallet, ledger: movement.ledger, gameBalance };
    });
  }

  async transferOut(user, amount, provider = "PG", siteId = null) {
    const transferAmount = assertPositiveAmount(amount);
    const resolvedSiteId = siteId || user.siteId;
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.gameTransfer.create({
        data: {
          siteId: resolvedSiteId,
          transactionId: transactionId("GTR"),
          userId: user.id,
          provider,
          type: "transfer_out",
          amount: transferAmount,
          status: "pending",
        },
      });

      const decrement = await tx.gameBalance.updateMany({
        where: {
          siteId: resolvedSiteId,
          userId: user.id,
          provider,
          balance: { gte: transferAmount },
        },
        data: { balance: { decrement: transferAmount } },
      });
      if (decrement.count !== 1) {
        const error = new Error("Insufficient game balance");
        error.statusCode = 400;
        throw error;
      }

      const gameBalance = await tx.gameBalance.findUnique({
        where: {
          siteId_userId_provider: {
            siteId: resolvedSiteId,
            userId: user.id,
            provider,
          },
        },
      });

      const walletKind = await resolvePlayWalletKind(tx, user.id, resolvedSiteId);
      const movement = await createWalletMovement({
        tx,
        userId: user.id,
        siteId: resolvedSiteId,
        type: "game_credit_mock",
        amount: transferAmount,
        walletKind,
        referenceType: "game_transfer",
        referenceId: transfer.id,
        createdByType: "system",
        note: `Mock transfer out from ${provider}`,
      });

      const updatedTransfer = await tx.gameTransfer.update({
        where: { id: transfer.id },
        data: {
          walletLedgerId: movement.ledger.id,
          status: "success",
        },
      });

      // Coming out of the game: if the bonus wallet is emptied before turnover
      // is met, the promotion is lost — settle the bust here.
      let bust = { busted: false };
      if (walletKind === "bonus") {
        bust = await settleBustIfBonusEmpty(tx, user, resolvedSiteId);
      }

      return { transfer: updatedTransfer, wallet: bust.busted ? await ensureWallet(user.id, tx, resolvedSiteId) : movement.wallet, ledger: movement.ledger, gameBalance, promotion: bust };
    });
  }

  async playRound(user, gameCode, amount, provider = "PG", siteId = null) {
    const betAmount = assertPositiveAmount(amount);
    const resolvedSiteId = siteId || user.siteId;
    return prisma.$transaction(async (tx) => {
      const debited = await tx.gameBalance.updateMany({
        where: { siteId: resolvedSiteId, userId: user.id, provider, balance: { gte: betAmount } },
        data: { balance: { decrement: betAmount } },
      });
      if (debited.count !== 1) {
        const error = new Error("Insufficient game balance");
        error.statusCode = 400;
        throw error;
      }
      const won = crypto.randomInt(100) < 45;
      const winAmount = won ? betAmount.mul(2) : toDecimal("0.00");
      if (winAmount.gt(0)) {
        await tx.gameBalance.updateMany({
          where: { siteId: resolvedSiteId, userId: user.id, provider },
          data: { balance: { increment: winAmount } },
        });
      }
      const round = await tx.gameBetHistoryMock.create({
        data: {
          siteId: resolvedSiteId, userId: user.id, provider, gameCode,
          betAmount, winAmount, profitAmount: winAmount.minus(betAmount),
          roundId: transactionId("GRD"),
        },
      });
      // Accrue real bet volume toward any active turnover requirement. No-op
      // when the member has no active promotion.
      await turnoverService.addTurnover(user.id, resolvedSiteId, betAmount, tx);
      const balance = await tx.gameBalance.findUnique({
        where: { siteId_userId_provider: { siteId: resolvedSiteId, userId: user.id, provider } },
      });
      return {
        round,
        gameBalance: { provider, balance: balance.balance, currency: "THB" },
        outcome: { result: won ? "win" : "lose", multiplier: won ? "2.00" : "0.00" },
      };
    });
  }

  async launchGame(user, gameCode, provider = "PG", siteId = null) {
    const launchUrl = `/mock-game?provider=${encodeURIComponent(provider)}&game=${encodeURIComponent(gameCode)}`;
    const session = await prisma.gameSession.create({
      data: {
        siteId: siteId || user.siteId,
        userId: user.id,
        provider,
        gameCode,
        launchUrl,
        status: "active",
      },
    });
    return { launch_url: launchUrl, session };
  }

  async getBetHistory(user, siteId = null, dateRange = {}) {
    const resolvedSiteId = siteId || user.siteId;
    return prisma.gameBetHistoryMock.findMany({
      where: { userId: user.id, siteId: resolvedSiteId },
      orderBy: { playedAt: "desc" },
      take: 50,
    });
  }
}

module.exports = MockGameProviderAdapter;
