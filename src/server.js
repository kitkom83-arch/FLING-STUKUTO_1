const app = require("./app");
const env = require("./config/env");
const prisma = require("./config/prisma");
const { resolveServerHost } = require("./config/serverHost");
const { writeTelemetry } = require("./utils/telemetry");

const SHUTDOWN_TIMEOUT_MS = 10_000;

let server;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  writeTelemetry("info", { event: "server_shutdown", signal });
  const timeout = setTimeout(() => {
    writeTelemetry("error", { event: "server_shutdown_timeout" });
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  timeout.unref();

  if (server) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  await prisma.$disconnect();
  clearTimeout(timeout);
  process.exit(0);
}

async function start() {
  env.assertProductionConfig();
  const port = Number(process.env.PORT || env.port || 4000);
  const host = resolveServerHost(process.env.HOST, env.nodeEnv);

  if (env.isProduction) {
    await prisma.$queryRaw`SELECT 1`;
  }

  server = app.listen(port, host, () => {
    writeTelemetry("info", { event: "server_listening", host, port });
  });
}

process.on("SIGINT", () => shutdown("SIGINT").catch((error) => {
  writeTelemetry("error", { event: "server_shutdown_failed", errorType: error.name || "Error" });
  process.exit(1);
}));
process.on("SIGTERM", () => shutdown("SIGTERM").catch((error) => {
  writeTelemetry("error", { event: "server_shutdown_failed", errorType: error.name || "Error" });
  process.exit(1);
}));

start().catch(async (error) => {
  writeTelemetry("error", { event: "server_startup_failed", errorType: error.name || "Error" });
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
