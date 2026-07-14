import { test, expect } from '@playwright/test';

test('admin reports menu smoke', async ({ page }) => {
  await page.goto('http://localhost:4000/admin');
  await expect(page.locator('h1')).toHaveText('Dashboard');

  await page.getByRole('button', { name: 'รายงาน +' }).click();
  await page.getByRole('button', { name: 'จัดการสมาชิก +' }).click();
  await page.getByRole('button', { name: 'ธนาคาร +' }).click();
  await page.getByRole('button', { name: 'ตั้งค่า +' }).click();

  await page.getByRole('button', { name: 'รายงาน +' }).click();
  await page.getByRole('button', { name: 'ระบบ' }).click();
  await page.getByRole('button', { name: 'โปรโมชั่น/โบนัส' }).click();
  await page.getByRole('button', { name: 'กำไรขาดทุน' }).click();
  await page.getByRole('button', { name: 'สมาชิกใหม่' }).click();
  await page.getByRole('button', { name: 'สมาชิกออนไลน์' }).click();
  await page.getByRole('button', { name: 'แนะนำเพื่อน' }).click();
  await page.getByRole('button', { name: 'สมาชิก VIP' }).click();
  await page.getByRole('button', { name: 'กงล้อ' }).click();
  await page.getByRole('button', { name: 'Admin Logs' }).click();
});
