"use strict";

require("dotenv").config();

const { spawn } = require("child_process");
const path = require("path");

const rootDir = path.resolve(__dirname, "..", "..");
const baseUrl = "http://127.0.0.1:4000";
const loopbackHosts = new Set(["localhost", "127.0.0.1", "::1"]);
const modeNames = [
  "GAME_PROVIDER_MODE",
  "PAYMENT_PROVIDER_MODE",
  "BANK_STATEMENT_MODE",
  "SMS_PROVIDER_MODE",
  "SLIP_OCR_MODE",
];

function fail(message) {
  throw new Error(`P0 Local Mock blocked: ${message}`);
}

function assertLocalMockEnvironment() {
  const rawDatabaseUrl = String(process.env.DATABASE_URL || "");
  if (!rawDatabaseUrl) fail("DATABASE_URL is required and must target a loopback PostgreSQL database.");

  let databaseUrl;
  try {
    databaseUrl = new URL(rawDatabaseUrl);
  } catch (_error) {
    fail("DATABASE_URL must be a valid PostgreSQL URL. Its value is not printed.");
  }

  if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
    fail("DATABASE_URL must use PostgreSQL.");
  }
  const databaseHost = databaseUrl.hostname.replace(/^\[|\]$/g, "");
  if (!loopbackHosts.has(databaseHost)) {
    fail("DATABASE_URL must use localhost, 127.0.0.1, or ::1.");
  }

  if (String(process.env.NODE_ENV || "").trim().toLowerCase() === "production") {
    fail("NODE_ENV=production is not allowed.");
  }
  if (String(process.env.OROPLAY_ENABLED || "").trim() === "1") {
    fail("OROPLAY_ENABLED must remain disabled.");
  }
  if (String(process.env.PORT || "4000").trim() !== "4000") {
    fail("PORT must be 4000 because the P0 browser smoke targets localhost:4000.");
  }

  for (const name of modeNames) {
    const value = String(process.env[name] || "mock").trim().toLowerCase();
    if (value !== "mock") fail(`${name} must be mock.`);
  }

  for (const name of ["JWT_SECRET", "LOCAL_ADMIN_PASSWORD", "LOCAL_MEMBER_PASSWORD"]) {
    if (!String(process.env[name] || "").trim()) {
      fail(`${name} must be configured locally. Its value is not printed.`);
    }
  }
}

function commandName(name) {
  return process.platform === "win32" ? `${name}.cmd` : name;
}

function runCommand(label, command, args) {
  console.log(`[P0] ${label}`);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      env: process.env,
      stdio: "inherit",
    });

    child.once("error", (error) => reject(error));
    child.once("exit", (code, signal) => {
      if (code === 0) return resolve();
      return reject(new Error(`${label} failed${signal ? ` (${signal})` : ` (exit ${code})`}.`));
    });
  });
}

async function requestHealth() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 800);
  try {
    const response = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
    return response.ok;
  } catch (_error) {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForHealth(server) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await requestHealth()) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  server.kill("SIGTERM");
  fail("local API did not become healthy within 15 seconds.");
}

function startLocalServer() {
  console.log("[P0] starting local API on 127.0.0.1:4000");
  const server = spawn(process.execPath, ["src/server.js"], {
    cwd: rootDir,
    env: { ...process.env, HOST: "127.0.0.1", PORT: "4000" },
    stdio: "inherit",
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("spawn", () => resolve(server));
  });
}

async function main() {
  assertLocalMockEnvironment();

  if (await requestHealth()) {
    fail("port 4000 already has a running API. Stop it, then run p0:local so this runner can start the guarded local API.");
  }

  let server;
  try {
    await runCommand("apply local migrations", commandName("npx"), ["--no-install", "prisma", "migrate", "deploy"]);
    await runCommand("seed local mock fixtures", commandName("npm"), ["run", "seed"]);
    server = await startLocalServer();
    await waitForHealth(server);
    await runCommand("run member/admin P0 browser flow", commandName("npm"), ["run", "smoke:ui"]);
    console.log("P0 Local Mock: PASS");
  } finally {
    if (server && !server.killed) {
      server.kill("SIGTERM");
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});