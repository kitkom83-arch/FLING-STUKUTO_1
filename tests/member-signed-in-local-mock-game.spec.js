import { test, expect } from '@playwright/test';

const baseUrl = 'http://localhost:4000';

test.use({ storageState: 'playwright/.auth/member-local-game.json' });

async function memberApi(page, path) {
  return page.evaluate(async (requestPath) => {
    const token = localStorage.getItem('pg77_member_token');
    if (!token) return { status: 0, payload: null };
    const response = await fetch(`/api${requestPath}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { status: response.status, payload: await response.json() };
  }, path);
}

function gameBalanceFromUi(value) {
  return Number(String(value).replace(/\s*THB\s*$/i, '').trim());
}

test('member signed-in local mock game UI smoke', async ({ page }) => {
  await page.goto(`${baseUrl}/member`);

  const walletBefore = await memberApi(page, '/wallet');
  expect(walletBefore.status).toBe(200);
  expect(Number(walletBefore.payload?.data?.balance)).toBeGreaterThanOrEqual(0.02);

  const gameBefore = await memberApi(page, '/game/balance/mock?provider=PG');
  expect(gameBefore.status).toBe(200);
  expect(Number(gameBefore.payload?.data?.balance)).toBe(0);

  const historyBefore = await memberApi(page, '/game/bet-history/mock');
  expect(historyBefore.status).toBe(200);
  expect(historyBefore.payload?.data || []).toEqual([]);
  const historyIdsBefore = new Set((historyBefore.payload?.data || []).map((row) => row.id));

  await page.goto(`${baseUrl}/member/games`);
  const gameCard = page.locator('.game-card').filter({ hasText: 'Fortune Tiger' });
  const launchButton = gameCard.getByRole('button', { name: 'เข้าเล่น Local Mock' });
  await expect(launchButton).toBeEnabled();
  await launchButton.click();
  await expect(page).toHaveURL(/\/mock-game\/?\?provider=PG&game=fortune_tiger/);
  await expect(page.locator('#msg')).toHaveText('พร้อมเล่นด้วยเครดิตในเกม');

  await page.locator('#amount').fill('0.02');
  await page.locator('#in').click();
  await expect(page.locator('#msg')).toHaveText('นำเครดิตเข้าเกมแล้ว');

  await page.locator('#amount').fill('0.01');
  await page.locator('#play').click();
  await expect(page.locator('#msg')).toHaveText('บันทึกรอบเกมใน local DB แล้ว');
  await expect(page.locator('#round')).toHaveText(/ชนะ|รอบนี้ไม่ชนะ/);

  const historyAfterPlay = await memberApi(page, '/game/bet-history/mock');
  expect(historyAfterPlay.status).toBe(200);
  const newRound = (historyAfterPlay.payload?.data || []).find((row) => !historyIdsBefore.has(row.id));
  expect(newRound).toMatchObject({ provider: 'PG', gameCode: 'fortune_tiger' });

  const gameBalance = gameBalanceFromUi(await page.locator('#balance').innerText());
  expect(gameBalance).toBeGreaterThanOrEqual(0.01);
  await page.locator('#amount').fill(gameBalance.toFixed(2));
  await page.locator('#out').click();
  await expect(page.locator('#msg')).toHaveText('นำเครดิตออกเกมแล้ว');

  await expect(page.locator('#balance')).toHaveText('0.00 THB');

  await page.goto(`${baseUrl}/member`);
  await page.getByRole('button', { name: 'menu' }).click();
  const historyMenu = page.locator('button.side-link[data-item="ประวัติการใช้งาน"]');
  await expect(historyMenu).toBeVisible();
  await historyMenu.click();
  const historyModal = page.locator('#overlay-root');
  await expect(historyModal.getByRole('heading', { name: 'ประวัติการใช้งาน' })).toBeVisible();
  await expect(historyModal.getByText('ประวัติ Local Mock จากฐานข้อมูล', { exact: true })).toBeVisible();
  const fortuneTigerHistory = historyModal.locator('.table-list .table-row').filter({ hasText: 'Fortune Tiger' }).first();
  await expect(fortuneTigerHistory).toContainText('Fortune Tiger');
  await expect(fortuneTigerHistory).toContainText('ค่าย PG');
});
