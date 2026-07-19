"use strict";

const { spawnSync } = require("node:child_process");
const path = require("node:path");

function run() {
  const testPath = path.join(__dirname, "oroplayTransferPersistenceSmoke.test.js");
  const result = spawnSync(process.execPath, ["--test", testPath], {
    cwd: path.join(__dirname, "../.."),
    encoding: "utf8",
    stdio: "inherit",
    shell: false,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error("ORO-4 persistence contract smoke failed.");
  }
}

if (require.main === module) {
  run();
}

module.exports = { run };
