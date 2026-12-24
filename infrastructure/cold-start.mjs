import { spawnSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import "dotenv/config";
if (
  process.argv[2] !== "--rehearse" ||
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.CAREGRAPH_TEST_DB ||
  process.env.CG_PROFILE === "managed" ||
  process.env.DOCKER_HOST
)
  throw Error("Local maintenance rehearsal only");
const origin = "http://127.0.0.1:4430";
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
const id = (s) => "caregraph-" + s + "-1";
function docker(...args) {
  const result = spawnSync("docker", args, {
    encoding: "utf8",
    timeout: 210000,
    windowsHide: true,
  });
  if (result.status !== 0) throw Error("Container step failed: " + args[0]);
  return result.stdout.trim();
}
const count = () =>
  docker(
    "exec",
    id("db"),
    "psql",
    "-U",
    "caregraph_owner",
    "-d",
    "caregraph",
    "-Atc",
    "select (select count(*) from patient),(select count(*) from hospital),(select count(*) from migrations),(select count(*) from federation)",
  );
assert.match(
  docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
  /^(npipe:\/\/|unix:\/\/)/,
);
for (const service of services) {
  assert.equal(
    docker(
      "inspect",
      "--format",
      '{{index .Config.Labels "com.docker.compose.project"}} {{.State.Running}}',
      id(service),
    ),
    "caregraph true",
  );
}
const read = async (path) =>
  await (
    await fetch(origin + path, {
      signal: AbortSignal.timeout(4000),
      redirect: "error",
    })
  ).json();
assert.equal((await read("/api/ready")).ready, true);
assert.equal((await read("/api/demo")).demo, false);
const before = count();
const pending = docker(
  "exec",
  id("db"),
  "psql",
  "-U",
  "caregraph_owner",
  "-d",
  "caregraph",
  "-Atc",
  "select (select count(*) from publication where status='Queued')+(select count(*) from delivery_job where status in ('Queued','Sending'))",
);
assert.equal(
  pending,
  "0",
  "Drain outbound jobs before the maintenance rehearsal",
);
let start;
const shutdown = Date.now();
try {
  docker("stop", "-t", "140", id("worker"), id("api"), id("snapshots"));
  docker("stop", "-t", "75", ...services.slice(0, 7).map(id));
} finally {
  start = Date.now();
  // Attempt all starts even if an individual service failed to stop.
  for (const s of services) {
    const p = spawnSync("docker", ["start", id(s)], {
      timeout: 60000,
      windowsHide: true,
    });
    if (p.status !== 0) console.error("Start failed for", s);
  }
}
const timings = {};
let held = false,
  ready = false;
for (let i = 0; i < 360; i++) {
  try {
    const result = await read("/api/ready");
    const elapsed = Date.now() - start;
    if (result.database) timings.database ??= elapsed;
    if (!result.ready) held = true;
    for (const [k, v] of Object.entries(result.services))
      if (v.ready) timings[k] ??= elapsed;
    if (
      result.ready &&
      result.services.model.ready &&
      result.services.worker.ready &&
      result.services.exchange.ready
    ) {
      timings.complete = elapsed;
      ready = true;
      break;
    }
  } catch {}
  await wait(1000);
}
assert.ok(ready, "Dependency startup deadline exceeded");
assert.equal(count(), before);
assert.deepEqual(await read("/api/demo"), {
  demo: false,
  sso: true,
  managed: true,
  accounts: [],
});
for (const path of ["login", "enroll", "smart/authorize"]) {
  const r = await fetch(origin + "/api/" + path, {
    method: "POST",
    body: '{"id":"organization"}',
    headers: { origin, "content-type": "application/json", "x-caregraph": "1" },
  });
  assert.equal(r.status, path === "login" ? 403 : 404);
}
const modelStart = Date.now();
const session = spawnSync(process.execPath, ["tests/sso-browser.ts"], {
  stdio: "inherit",
  windowsHide: true,
  timeout: 120000,
});
assert.equal(session.status, 0);
const end = Date.now();
const record = [
  "# Private cold start rehearsal",
  "",
  "Measured " +
    new Date(start).toISOString() +
    " on Docker Desktop. All ten long-running containers stopped before the first start command. Images, database files, the verified model volume and operating system caches were retained. This does not time downloads or a host reboot.",
  "",
  "|First successful observation|Seconds from first start command|",
  "|---|---:|",
  ...Object.entries(timings).map(
    ([k, t]) => "|" + k + "|" + (t / 1000).toFixed(2) + "|",
  ),
  "",
  "Shutdown took " +
    ((start - shutdown) / 1000).toFixed(1) +
    " seconds. " +
    (held
      ? "The API reported pending dependencies before full readiness."
      : "All dependencies were already ready at the first successful poll.") +
    " Observations are upper bounds because polling begins after container start commands return. The model check includes inference on fictional headings. Exchange requires a valid R4 search response. The worker checks SMTP and R4 separately.",
  "",
  "After readiness the first Dex browser login, scoped chart, real Qwen response, visible citations and logout took " +
    ((end - modelStart) / 1000).toFixed(1) +
    " seconds. Hospital, patient, federation and schema counts matched. The private API rejected direct fixture login, invitation redemption and local training SMART authorization.",
  "",
].join("\n");
writeFileSync("docs/cold-start.md", record);
console.log(record);
