import "dotenv/config";
import { test, expect } from "@playwright/test";

const baseUrl = "http://localhost:4000";
const adminUsername = "local_money_flow_admin";
const adminPassword = String(process.env.LOCAL_ADMIN_PASSWORD || "");

test("withdrawal safety keeps the local mock ledger and wallet consistent", async ({ browser }) => {
  if (!adminPassword) throw new Error("LOCAL_ADMIN_PASSWORD is required for the local P4 browser smoke.");

  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  const pageErrors = [];
  member.on("pageerror", (error) => {
    pageErrors.push(String((error && error.message) || "browser initialization error").replace(/(?:token|password|secret)\\s*[:=]\\s*[^\\s,;]+/gi, "$1=[redacted]").slice(0, 240));
  });

  await member.goto(`${baseUrl}/member-money-demo`);
  await member.getByRole("button", { name: "Create Demo Member" }).click();
  const readyDeadline = Date.now() + 15000;
  while (Date.now() < readyDeadline && (await member.locator("#member-session-status").innerText()) !== "ready") {
    await member.waitForTimeout(250);
  }
  const memberSessionStatus = await member.locator("#member-session-status").innerText();
  if (memberSessionStatus !== "ready") {
    const memberStatus = await member.locator("#member-status-text").innerText();
    throw new Error(`P4 member initialization did not become ready: status=${memberSessionStatus}; detail=${memberStatus.slice(0, 240)}; browserErrors=${pageErrors.join(" | ") || "none"}`);
  }

  const memberUsername = await member.locator("#member-username").inputValue();
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  admin.on("dialog", (dialog) => dialog.accept("P4 local mock review"));
  await admin.goto(`${baseUrl}/admin-money-demo`);
  await admin.locator("#admin-username").fill(adminUsername);
  await admin.locator("#admin-password").fill(adminPassword);
  await admin.getByRole("button", { name: "Admin Login" }).click();

  const bankRow = admin.locator("#admin-bank-rows tr").filter({ hasText: memberUsername });
  await expect(bankRow).toHaveCount(1, { timeout: 15000 });
  await bankRow.getByRole("button", { name: "Approve" }).click();
  await expect(bankRow).toHaveCount(0, { timeout: 15000 });

  await member.getByRole("button", { name: "Refresh Data" }).click();
  await expect(member.locator("#withdraw-bank-account option")).toHaveCount(2, { timeout: 15000 });

  await member.locator("#withdraw-amount").fill("1.00");
  await member.getByRole("button", { name: "Create Withdrawal" }).click();
  await expect(member.locator("#member-status-text")).toContainText("Insufficient wallet balance", { timeout: 15000 });
  await expect(member.locator("#withdrawals-rows tr")).toHaveCount(0);

  await member.locator("#deposit-amount").fill("100.00");
  await member.getByRole("button", { name: "Create Deposit" }).click();
  await expect(member.locator("#member-status-text")).toContainText("Manual deposit request created", { timeout: 15000 });
  await admin.getByRole("button", { name: "Refresh Queues" }).click();

  const depositRow = admin.locator("#admin-deposit-rows tr").filter({ hasText: memberUsername });
  await expect(depositRow).toHaveCount(1, { timeout: 15000 });
  await depositRow.getByRole("button", { name: "Approve" }).click();
  await expect(depositRow).toHaveCount(0, { timeout: 15000 });

  await member.getByRole("button", { name: "Refresh Data" }).click();
  await expect(member.locator("#wallet-balance")).toHaveText("100.00", { timeout: 15000 });

  await member.locator("#withdraw-amount").fill("40.00");
  await member.getByRole("button", { name: "Create Withdrawal" }).click();
  await expect(member.locator("#member-status-text")).toContainText("Manual withdrawal request created", { timeout: 15000 });
  await admin.getByRole("button", { name: "Refresh Queues" }).click();

  const rejectedWithdrawalRow = admin.locator("#admin-withdraw-rows tr").filter({ hasText: memberUsername });
  await expect(rejectedWithdrawalRow).toHaveCount(1, { timeout: 15000 });
  await rejectedWithdrawalRow.getByRole("button", { name: "Reject" }).click();
  await expect(rejectedWithdrawalRow).toHaveCount(0, { timeout: 15000 });
  await expect(admin.locator("#admin-audit-rows")).toContainText("withdraw.reject", { timeout: 15000 });

  await member.getByRole("button", { name: "Refresh Data" }).click();
  await expect(member.locator("#wallet-balance")).toHaveText("100.00", { timeout: 15000 });
  await expect(member.locator("#withdrawals-rows")).toContainText("rejected");
  await expect(member.locator("#ledger-rows tr").filter({ hasText: "withdraw" })).toHaveCount(0);

  await member.locator("#withdraw-amount").fill("40.00");
  await member.getByRole("button", { name: "Create Withdrawal" }).click();
  await expect(member.locator("#member-status-text")).toContainText("Manual withdrawal request created", { timeout: 15000 });
  await admin.getByRole("button", { name: "Refresh Queues" }).click();

  const approvedWithdrawalRow = admin.locator("#admin-withdraw-rows tr").filter({ hasText: memberUsername });
  await expect(approvedWithdrawalRow).toHaveCount(1, { timeout: 15000 });

  let approvalRequest = null;
  admin.on("request", (request) => {
    if (request.method() === "POST" && /\/api\/admin\/withdrawals\/[^/]+\/approve$/.test(request.url())) {
      const headers = request.headers();
      approvalRequest = { url: request.url(), authorization: headers.authorization || "" };
    }
  });
  await approvedWithdrawalRow.getByRole("button", { name: "Approve" }).click();
  await expect(approvedWithdrawalRow).toHaveCount(0, { timeout: 15000 });
  expect(approvalRequest).not.toBeNull();
  expect(approvalRequest.authorization).not.toBe("");

  const duplicateApproval = await admin.request.post(approvalRequest.url, {
    headers: {
      Authorization: approvalRequest.authorization,
      "Content-Type": "application/json",
      "X-Site-Code": "PG77",
    },
    data: { note: "P4 duplicate approval assertion" },
  });
  expect(duplicateApproval.status()).toBe(400);
  const duplicateBody = await duplicateApproval.json();
  expect(String(duplicateBody.message || "")).toContain("Withdrawal is not pending");

  await member.getByRole("button", { name: "Refresh Data" }).click();
  await expect(member.locator("#wallet-balance")).toHaveText("60.00", { timeout: 15000 });
  await expect(member.locator("#withdrawals-rows")).toContainText("approved");
  await expect(member.locator("#ledger-rows tr").filter({ hasText: "withdraw" })).toHaveCount(1);

  await adminContext.close();
  await memberContext.close();
});
