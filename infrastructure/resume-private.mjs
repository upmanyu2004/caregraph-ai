// Resume an installed private stack. Never recreate, rebuild, reseed or fetch images here.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const services = [
  "db",
  "model",
  "fhir",
  "dex",
  "pacs",
  "mail",
  "metrics",
  "api",
  "worker",
  "snapshots",
];
const names = services.map((s) => "caregraph-" + s + "-1");
function docker(...args) {
  const r = spawnSync("docker", args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 120000,
  });
  if (r.status !== 0)
    throw Error(
      "Check Docker Desktop and the private installation. Use node infrastructure/start-private.mjs for first setup or an upgrade.",
    );
  return r.stdout.trim();
}
if (process.env.DOCKER_HOST) throw Error("A local Docker context is required");
assert.match(
  docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
  /^(npipe:\/\/|unix:\/\/)/,
);
const rows = docker(
  "inspect",
  "--format",
  '{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}|{{index .Config.Labels "com.docker.compose.project.working_dir"}}|{{.Config.Image}}|{{.State.Running}}',
  ...names,
).split(/\r?\n/);
assert.equal(rows.length, services.length);
const pending = [];
for (const [i, row] of rows.entries()) {
  const [project, service, root, image, running] = row.split("|");
  assert.equal(project, "caregraph");
  assert.equal(service, services[i]);
  assert.equal(
    resolve(root).toLowerCase(),
    resolve(".").toLowerCase(),
    "Use the folder that installed this stack",
  );
  if (["api", "worker"].includes(service))
    assert.equal(
      image,
      "caregraph-local:" + version,
      "Rebuild this release first",
    );
  if (service === "snapshots")
    assert.equal(image, "caregraph-backups:" + version);
  if (running !== "true") pending.push(names[i]);
}
if (pending.length) docker("start", ...pending);
console.log(
  "Private installation found. Started",
  pending.length,
  "stopped services.",
);
await import("./wait-ready.mjs");
const login = await (
  await fetch("http://127.0.0.1:4430/api/demo", {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  })
).json();
assert.ok(
  login.managed && login.sso && !login.demo && !login.accounts?.length,
  "Private sign-in checks failed",
);
