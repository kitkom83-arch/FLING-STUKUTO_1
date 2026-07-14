"use strict";

require("dotenv").config();

const { spawn } = require("child_process");
const path = require("path");

const rootDir = path.resolve(__dirname, "..", "..");
const baseUrl = "http://localhost:4000";

let activeChild = null;
let shuttingDown = false;

function runCommand(label, command, args) {
  console.log(`[P1] ${label}`);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: rootDir,
      env: process.env,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    activeChild = child;

    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (activeChild === child) activeChild = null;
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

async function waitForApiToStop() {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (!(await requestHealth())) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("P1 Local Demo blocked: the P0 API did not release localhost:4000.");
}

async function waitForHealth(server) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`P1 Local Demo server exited before becoming healthy (exit ${server.exitCode}).`);
    }
    if (await requestHealth()) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  server.kill("SIGTERM");
  throw new Error("P1 Local Demo server did not become healthy within 15 seconds.");
}

function startLocalServer() {
  console.log("[P1] starting guarded Local Demo on localhost:4000");
  const server = spawn(process.execPath, ["src/server.js"], {
    cwd: rootDir,
    env: { ...process.env, HOST: "localhost", PORT: "4000" },
    stdio: "inherit",
  });
  activeChild = server;
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("spawn", () => resolve(server));
  });
}

function stopActiveChild(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[P1] ${signal} received, stopping Local Demo`);
  if (activeChild && activeChild.exitCode === null && !activeChild.killed) {
    activeChild.kill("SIGTERM");
  }
}

function waitForServerExit(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("exit", (code, signal) => {
      if (activeChild === server) activeChild = null;
      if (shuttingDown || signal === "SIGTERM") return resolve();
      return reject(new Error(`P1 Local Demo server stopped unexpectedly${signal ? ` (${signal})` : ` (exit ${code})`}.`));
    });
  });
}

async function main() {
  if (await requestHealth()) {
    throw new Error("P1 Local Demo blocked: localhost:4000 is already serving an API. Stop it before continuing.");
  }

  await runCommand("run guarded P0 safety and browser gate", "npm", ["run", "p0:local"]);
  await waitForApiToStop();

  const server = await startLocalServer();
  await waitForHealth(server);

  await runCommand("prepare P3 local admin fixture", "node", ["src/local-smoke-tests/seedPlaywrightLocalMoneyUi.js"]);
  await runCommand("run P3 member/admin local mock withdrawal flow", "npm", ["run", "smoke:ui:withdraw"]);
  console.log("P3 Local Mock withdrawal-to-ledger: PASS");

  server.kill("SIGTERM");
  await waitForServerExit(server);
}

process.once("SIGINT", () => stopActiveChild("SIGINT"));
process.once("SIGTERM", () => stopActiveChild("SIGTERM"));

main().catch((error) => {
  if (!shuttingDown) console.error(error.message);
  process.exitCode = shuttingDown ? 0 : 1;
});
