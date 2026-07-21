// ============================================================================
// reset-members.js  —  Wipe ALL member-side data for a clean handover.
//
// DELETES (member-side only): users + wallet + ledger + bank accounts +
//   deposits/withdrawals + game sessions/balances/transfers/bet history +
//   promotion claims + turnover + point ledger + wheel spins + member rewards +
//   code redeem logs + checkin + shop redemptions + box open logs +
//   auth identities + password recovery + otp challenges + telegram sessions +
//   auth event logs + oauth state challenges.
//
// KEEPS: Admin, Site, SiteSetting/Theme/Domain, Game catalog (GameProvider/Game),
//   Promotion definitions, ActivityConfig, ShopItem, MysteryBox, WheelCampaign/
//   Reward, CodeCampaign/Code, AuthProviderConfig/Secret, TenantAuthPolicy.
//
// SAFETY: DRY_RUN=1 (default) only prints counts. Set CONFIRM=WIPE to execute.
// ============================================================================
const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

const DRY = process.env.CONFIRM !== "WIPE";

async function main() {
  const site = await p.site.findFirst({ where: { code: "PG77" } });
  if (!site) throw new Error("Site PG77 not found");

  const memberCount = await p.user.count({ where: { siteId: site.id } });
  const adminCount = await p.admin.count();
  const gameCount = await p.game.count();

  console.log("=== BEFORE ===");
  console.log("members (users):", memberCount);
  console.log("admins (KEEP):  ", adminCount);
  console.log("games (KEEP):   ", gameCount);
  console.log("");

  if (DRY) {
    console.log(">>> DRY RUN (nothing deleted). Set CONFIRM=WIPE to execute. <<<");
    process.exit(0);
  }

  // Delete children first, then User. Wrap in a transaction.
  const ops = [
    // auth / telegram / otp
    p.authEventLog.deleteMany({}),
    p.oAuthStateChallenge.deleteMany({}),
    p.telegramLinkSession.deleteMany({}),
    p.otpChallenge.deleteMany({}),
    p.passwordRecoveryRequest.deleteMany({}),
    p.authIdentity.deleteMany({}),
    // activities / rewards
    p.boxOpenLog.deleteMany({}),
    p.shopRedemption.deleteMany({}),
    p.checkinRecord.deleteMany({}),
    p.memberRewardWalletEntry.deleteMany({}),
    p.codeRedeemLog.deleteMany({}),
    p.memberReward.deleteMany({}),
    p.wheelSpin.deleteMany({}),
    p.pointLedger.deleteMany({}),
    p.turnoverRequirement.deleteMany({}),
    p.promotionClaim.deleteMany({}),
    // game runtime
    p.gameBetHistoryMock.deleteMany({}),
    p.gameTransfer.deleteMany({}),
    p.gameBalance.deleteMany({}),
    p.gameSession.deleteMany({}),
    // money
    p.withdrawTransaction.deleteMany({}),
    p.depositTransaction.deleteMany({}),
    p.walletLedger.deleteMany({}),
    p.walletAccount.deleteMany({}),
    p.userBankAccount.deleteMany({}),
    // finally the members themselves
    p.user.deleteMany({ where: { siteId: site.id } }),
  ];

  const results = await p.$transaction(ops);
  console.log("=== DELETED (rows per step) ===");
  const labels = [
    "authEventLog", "oAuthStateChallenge", "telegramLinkSession", "otpChallenge",
    "passwordRecoveryRequest", "authIdentity", "boxOpenLog", "shopRedemption",
    "checkinRecord", "memberRewardWalletEntry", "codeRedeemLog", "memberReward",
    "wheelSpin", "pointLedger", "turnoverRequirement", "promotionClaim",
    "gameBetHistoryMock", "gameTransfer", "gameBalance", "gameSession",
    "withdrawTransaction", "depositTransaction", "walletLedger", "walletAccount",
    "userBankAccount", "user",
  ];
  results.forEach((r, i) => console.log(labels[i].padEnd(26), r.count));

  console.log("");
  console.log("=== AFTER ===");
  console.log("members:", await p.user.count({ where: { siteId: site.id } }));
  console.log("admins :", await p.admin.count(), "(kept)");
  console.log("games  :", await p.game.count(), "(kept)");
  process.exit(0);
}

main().catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
