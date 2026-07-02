const path = require("path");
const { spawnSync } = require("child_process");
const map = require("./longSmokeScriptMap.json");

const scriptName = process.env.npm_lifecycle_event;
const target = scriptName ? map[scriptName] : null;

if (!target) {
  console.error(`Unknown long smoke mapping for script: ${scriptName || "<empty>"}`);
  process.exit(1);
}

const result = spawnSync(process.execPath, [path.join(__dirname, target)], {
  stdio: "inherit",
});

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
