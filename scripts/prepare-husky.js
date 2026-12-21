const { spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");

const binary = path.join(
  process.cwd(),
  "node_modules",
  ".bin",
  process.platform === "win32" ? "husky.cmd" : "husky",
);

if (!existsSync(path.join(process.cwd(), ".git"))) {
  console.log("Skipping Husky setup because this module is not a Git root.");
  process.exit(0);
}

if (!existsSync(binary)) {
  console.log("Skipping Husky setup because its dev dependency is unavailable.");
  process.exit(0);
}

const result = spawnSync(binary, [], {
  cwd: process.cwd(),
  shell: process.platform === "win32",
  stdio: "inherit",
});

if (result.error) {
  console.error(`Husky setup failed: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
