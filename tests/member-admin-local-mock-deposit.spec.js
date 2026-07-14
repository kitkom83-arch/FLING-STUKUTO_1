import "dotenv/config";
import { test, expect } from "@playwright/test";

const baseUrl = "http://localhost:4000";
const adminUsername = "local_money_flow_admin";
const adminPassword = String(process.env.LOCAL_ADMIN_PASSWORD || "");

test("member and admin complete local mock deposit to wallet flow", async ({ browser }) => {
  if (!adminPassword) throw new Error("LOCAL_ADMIN_PASSWORD is required for the local P2 browser smoke.");

  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  await member.goto(`${baseUrl}/member-money-demo`);
  await member.getByRole("button", { name: "Create Demo Member" }).click();
  await expect(member.locator("#member-session-status")).toHaveText("ready", { timeout: 15000 });
  await expect(member.locator("#deposit-bank-account option")).toHaveCount(2, { timeout: 15000 });

  const memberUsername = await member.locator("#member-username").inputValue();
  await member.locator("#deposit-amount").fill("100.00");
  await member.getByRole("button", { name: "Create Deposit" }).click();
  await expect(member.locator("#member-status-text")).toContainText("Manual deposit request created", { timeout: 15000 });
  await expect(member.locator("#deposits-rows")).toContainText("pending");

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  admin.on("dialog", (dialog) => dialog.accept("P2 local mock deposit approval"));
  await admin.goto(`${baseUrl}/admin-money-demo`);
  await admin.locator("#admin-username").fill(adminUsername);
  await admin.locator("#admin-password").fill(adminPassword);
  await admin.getByRole("button", { name: "Admin Login" }).click();

  const depositRow = admin.locator("#admin-deposit-rows tr").filter({ hasText: memberUsername });
  await expect(depositRow).toHaveCount(1, { timeout: 15000 });
  await depositRow.getByRole("button", { name: "Approve" }).click();
  await expect(depositRow).toHaveCount(0, { timeout: 15000 });

  await member.getByRole("button", { name: "Refresh Data" }).click();
  await expect(member.locator("#wallet-balance")).toHaveText("100.00", { timeout: 15000 });
  await expect(member.locator("#deposits-rows")).toContainText("approved");
  await expect(member.locator("#ledger-rows")).toContainText("deposit");

  await adminContext.close();
  await memberContext.close();
});
