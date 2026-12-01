// Runs Vitest from the canonical path. On Windows, a terminal opened at "c:\..." (lowercase
// drive, as VS Code often does) makes Vitest load two copies of itself and every suite fails
// with "failed to find the current suite". realpathSync.native restores the real casing.
import { realpathSync } from "node:fs";
import { spawnSync } from "node:child_process";

const cwd = realpathSync.native(process.cwd());
const { status } = spawnSync("npx", ["vitest", "run", ...process.argv.slice(2)], {
  cwd,
  stdio: "inherit",
  shell: true,
});
process.exit(status ?? 1);
