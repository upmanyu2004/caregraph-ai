import { spawnSync } from "node:child_process";
function run(binary, ...args) {
  const r = spawnSync(binary, args, { stdio: "inherit" });
  if (r.status !== 0) throw Error("Private deployment failed at " + args[0]);
}
const compose = [
  "compose",
  ...[
    "compose.yaml",
    "infrastructure/app.yaml",
    "infrastructure/fhir.yaml",
    "infrastructure/private.yaml",
    "infrastructure/backup.yaml",
  ].flatMap((p) => ["-f", p]),
];
run(process.execPath, "infrastructure/setup.mjs");
run(process.execPath, "infrastructure/private.mjs");
run(process.execPath, "infrastructure/identities.ts", "--configure");
run("docker", ...compose, "config", "--quiet");
run(
  "docker",
  ...compose,
  "up",
  "-d",
  "--wait",
  "--wait-timeout",
  "600",
  "--build",
);
run(process.execPath, "infrastructure/federate.ts", "--private");
run(process.execPath, "infrastructure/identities.ts", "--bind");
run(process.execPath, "infrastructure/wait-ready.mjs");
