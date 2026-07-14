require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
const { createWalletMovement } = require('../services/wallet.service');

const BASE_URL = 'http://localhost:4000';
const SITE_CODE = process.env.LOCAL_SMOKE_SITE_CODE || 'PG77';
const AUTH_FILE = path.join(process.cwd(), 'playwright', '.auth', 'member-local-game.json');

function assertLocalOnly() {
  const databaseUrl = String(process.env.DATABASE_URL || '');
  if (!databaseUrl) {
    throw new Error('Playwright local game fixture requires DATABASE_URL for the local database.');
  }
  const parsed = new URL(databaseUrl);
  const allowedHosts = new Set(['localhost', '127.0.0.1', '::1']);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error('Playwright local game fixture requires a loopback DATABASE_URL.');
  }
  const providerMode = String(process.env.GAME_PROVIDER_MODE || '').toLowerCase();
  if (providerMode && providerMode !== 'mock') {
    throw new Error('Playwright local game fixture requires GAME_PROVIDER_MODE=mock.');
  }
  if (String(process.env.OROPLAY_ENABLED || '') === '1') {
    throw new Error('Playwright local game fixture requires OROPLAY_ENABLED to stay disabled.');
  }
}

async function main() {
  assertLocalOnly();
  const prisma = new PrismaClient();
  try {
    const site = await prisma.site.findUnique({ where: { code: SITE_CODE } });
    if (!site) throw new Error(`Local smoke site ${SITE_CODE} was not found.`);

    const runId = crypto.randomUUID().replace(/-/g, '');
    const phone = `099${runId.slice(0, 9)}`;
    const password = `LocalGameUi-${runId}`;
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          siteId: site.id,
          phone,
          username: `ui_game_${runId.slice(0, 12)}`,
          passwordHash: await bcrypt.hash(password, 10),
          acceptTerms: true,
          status: 'active',
          walletAccount: { create: { siteId: site.id, balance: '0.00', currency: 'THB' } },
        },
      });
      await createWalletMovement({
        tx,
        siteId: site.id,
        userId: created.id,
        type: 'bonus',
        amount: '1.00',
        referenceType: 'playwright_local_game_ui_fixture',
        referenceId: created.id,
        createdByType: 'system',
        note: 'Local-only Playwright game UI fixture',
      });
      return created;
    });

    const response = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Site-Code': SITE_CODE },
      body: JSON.stringify({ phone, password }),
    });
    const payload = await response.json().catch(() => null);
    const token = payload && payload.success && payload.data && payload.data.token;
    if (!response.ok || typeof token !== 'string' || !token) {
      throw new Error('Local fixture member login failed. Ensure the local backend is running.');
    }

    fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
    fs.writeFileSync(
      AUTH_FILE,
      JSON.stringify({ origins: [{ origin: BASE_URL, localStorage: [{ name: 'pg77_member_token', value: token }] }] })
    );
    console.log('Playwright local game fixture: PASS');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Playwright local game fixture: FAIL');
  console.error(error.message);
  process.exitCode = 1;
});
