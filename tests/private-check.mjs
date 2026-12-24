import "dotenv/config";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const args = process.argv.slice(2);
const all = args.length === 1 && args[0] === "--all";
assert.ok(!args.length || all, "Usage: npm run private:verify [-- --all]");
assert.ok(
  !process.env.CAREGRAPH_TEST_DB &&
    process.env.DB_HOST === "127.0.0.1" &&
    process.env.APP_ORIGIN === "http://127.0.0.1:4430",
  "Only the local synthetic installation can be verified.",
);
// Check Docker context, deployment folder, image versions, dependency health and sign-in mode.
await import("../infrastructure/resume-private.mjs");

function check(command, env = {}) {
  console.log("Checking", command.join(" "));
  const r = spawnSync(process.execPath, command, {
    stdio: "inherit",
    windowsHide: true,
    env: { ...process.env, PRIVATE_CHECK: "false", SUITE: "", ...env },
  });
  if (r.error) throw r.error;
  if (r.status !== 0)
    throw Error("Verification failed in " + command.join(" "));
}
if (all) {
  check(["node_modules/typescript/bin/tsc", "--noEmit"]);
  check(["node_modules/vite/bin/vite.js", "build", "apps/web"]);
  check(["tests/run.mjs"], { SCREENS: "true" });
  check([
    "--test",
    "tests/managed-http.mjs",
    "tests/smart-service.mjs",
    "tests/archive-schedule.mjs",
    "tests/archive-stream.mjs",
  ]);
}
check(["tests/sso-browser.ts"]);
check(["tests/run.mjs"], { PRIVATE_CHECK: "true" });
if (all) {
  check(["tests/browser.ts"]);
  check(["tests/clinical-browser.ts"], { CHECK_DELIVERY: "true" });
  check(["tests/roles.ts"], { CHECK_SERVICES: "true" });
  check(["infrastructure/recovery.mjs", "--snapshot"]);
}
console.log(
  all
    ? "Full local verification passed."
    : "Private sign-in and provider verification passed.",
);
