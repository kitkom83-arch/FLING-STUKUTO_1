import { test, expect } from '@playwright/test';

test.use({ storageState: 'playwright/.auth/member.json' });

test('member signed-in read-only smoke', async ({ page }) => {
  await page.goto('http://localhost:4000/member');

  await page.getByRole('button', { name: 'profile' }).click();
  await expect(page.getByRole('heading', { name: 'ข้อมูลโปรไฟล์' })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh Profile / Bank' }).click();
  await page.locator('#overlay-root').getByRole('button', { name: '✕' }).click();

  await page.getByRole('button', { name: 'กระเป๋า' }).click();
  await page.locator('#overlay-root').getByRole('button', { name: '✕' }).click();

  await page.getByRole('button', { name: 'ศูนย์ข่าวสาร' }).click({ force: true });
});
