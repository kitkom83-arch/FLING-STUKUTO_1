import { test, expect } from '@playwright/test';

test('member guest menu smoke', async ({ page }) => {
  await page.goto('http://localhost:4000/member');
  await expect(page.getByRole('button', { name: 'menu' })).toBeVisible();

  await page.getByRole('button', { name: 'menu' }).click();
  await page.getByText('T78ยังไม่ได้เข้าสู่ระบบกดเข้าสู่ระบบหรือสมัครสมาชิกเพื่อดูเมนูสมาชิกเต็มรูปแบบ').click();
  await page.getByRole('button', { name: '🔐 เข้าสู่ระบบ' }).click();
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).nth(3).click();
  await page.locator('#overlay-root').getByRole('button', { name: 'สมัครสมาชิก' }).click();
  await page.getByRole('button', { name: 'ถัดไป' }).click();
  await page.locator('#overlay-root').getByRole('button', { name: '✕' }).click();

  await page.getByRole('button', { name: 'menu' }).click();
  await page.getByRole('button', { name: '📝 สมัครสมาชิก' }).click();
  await page.locator('#overlay-root').getByRole('button', { name: '✕' }).click();

  await page.getByRole('button', { name: 'menu' }).click();
  await page.getByRole('button', { name: '🛟 ติดต่อบริการ 24 ชั่วโมง' }).click();

  await page.getByRole('button', { name: 'menu' }).click();
  await page.getByRole('button', { name: 'ศูนย์ข่าวสาร' }).click({ force: true });
});
