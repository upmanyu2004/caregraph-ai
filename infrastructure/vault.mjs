// Private, coordinated recovery sets. No external stores or live restore targets.
import "dotenv/config";
import {
  capture,
  restoreTo,
  saveStream,
  verifyFile,
  decryptFile,
} from "./archive.mjs";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  readdirSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
const base = resolve(process.env.CG_PRIVATE_DIR || ".runtime");
const dir = resolve(process.env.CG_VAULT_DIR || join(base, "recovery-sets"));
const keyFile = resolve(
  process.env.CG_VAULT_KEY_FILE || join(base, "recovery-key"),
);
if (
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.CAREGRAPH_TEST_DB ||
  process.env.CG_PROFILE === "managed" ||
  process.env.DOCKER_HOST ||
  !existsSync(join(base, "dex-private.yaml"))
)
  throw Error("Use the private local installation only");
function docker(...args) {
  const p = spawnSync("docker", args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 180000,
  });
  if (p.status !== 0) throw Error("Docker step failed: " + args[0]);
  return p.stdout.trim();
}
const context = docker(
  "context",
  "inspect",
  "--format",
  "{{.Endpoints.docker.Host}}",
);
assert.match(context, /^(npipe:\/\/|unix:\/\/)/);
const volumes = ["r4", "studies"];
const pg = ["-U", "caregraph_owner", "-d", "caregraph"];
const name = (s) => "caregraph-" + s + "-1";
const runtime = ["api", "worker", "fhir", "pacs"];
const read = async (file, key) => {
  const chunks = [];
  for await (const part of decryptFile(file, key)) chunks.push(part);
  return JSON.parse(Buffer.concat(chunks).toString());
};
const scan = `const fs=require('fs'),h=require('crypto').createHash('sha256');
async function walk(root){
for(const n of fs.readdirSync(root).sort()){
const f=root+'/'+n,s=fs.lstatSync(f);if(s.isDirectory()){await walk(f);continue} if(!s.isFile())throw Error('Unexpected volume entry');
h.update(JSON.stringify([f,s.size]));for await(const data of fs.createReadStream(f))h.update(data);
}}
walk('/data').then(()=>{const actual=h.digest('hex');if(process.env.EXPECT){if(actual!==process.env.EXPECT)process.exitCode=1}else console.log(actual)});`;
const parts = ["database", "audit", "configuration", "r4", "studies"];
const key = () => {
  const data = Buffer.from(readFileSync(keyFile, "utf8").trim(), "hex");
  assert.equal(data.length, 32);
  return data;
};
const readFile = (name) => readFileSync(join(base, name), "utf8");
async function create() {
  const current = await fetch("http://127.0.0.1:4430/api/ready");
  if (!current.ok || !(await current.json()).services?.model?.ready)
    throw Error("Wait for healthy private services");
  for (const s of runtime) {
    const actual = docker(
      "inspect",
      "--format",
      '{{index .Config.Labels "com.docker.compose.project"}} {{.State.Running}}',
      name(s),
    );
    assert.equal(actual, "caregraph true");
  }
  for (const v of volumes)
    assert.equal(
      docker(
        "volume",
        "inspect",
        "--format",
        '{{index .Labels "com.docker.compose.project"}}',
        "caregraph_" + v,
      ),
      "caregraph",
    );
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existsSync(keyFile)) {
    if (readdirSync(dir).length)
      throw Error("Missing previously provisioned recovery key");
    writeFileSync(keyFile, randomBytes(32).toString("hex"), {
      flag: "wx",
      mode: 0o600,
    });
  }
  const secret = key(),
    id = "set-" + new Date().toISOString().replaceAll(":", "-");
  const destination = join(dir, id);
  mkdirSync(destination, { mode: 0o700 });
  const file = (part) => join(destination, part + ".cgd");
  const manifest = { id, parts: {}, volumes: {} };
  const credentials = {};
  for (const n of [
    "dex-private.yaml",
    "dex.yaml",
    "dex-password",
    "api-database",
    "worker-database",
    "archive-key",
    "pacs-basic",
    "orthanc.json",
    "db-password",
    "oidc-secret",
    "metrics-token",
  ])
    credentials[n] = readFile(n);
  credentials.identities = Object.fromEntries(
    readdirSync(join(base, "identities"))
      .filter((n) => /^[a-z0-9-]+$/.test(n))
      .map((n) => [n, readFile("identities/" + n)]),
  );
  credentials.settings = Object.fromEntries(
    [
      "DB_PASSWORD",
      "APP_PASSWORD",
      "WORKER_PASSWORD",
      "DEMO_PASSWORD",
      "APP_ORIGIN",
      "DB_HOST",
      "DB_PORT",
    ].map((k) => [k, process.env[k]]),
  );
  credentials.deployment = Object.fromEntries(
    [
      "compose.yaml",
      "infrastructure/app.yaml",
      "infrastructure/private.yaml",
      "infrastructure/backup.yaml",
      "infrastructure/fhir.yaml",
      "infrastructure/prometheus.yaml",
      "infrastructure/alerts.yaml",
    ].map((p) => [p, readFileSync(p, "utf8")]),
  );
  manifest.parts.configuration = await saveStream(
    file("configuration"),
    secret,
    [Buffer.from(JSON.stringify(credentials))],
  );
  console.log("Starting local maintenance window");
  try {
    docker("stop", "-t", "140", name("api"), name("worker"));
    docker("stop", "-t", "45", name("fhir"), name("pacs"));
    for (const v of volumes) {
      const mount = "caregraph_" + v + ":/data:ro";
      const start = [
        "run",
        "--rm",
        "--network",
        "none",
        "-v",
        mount,
        "node:24-alpine",
      ];
      manifest.volumes[v] = docker(...start, "node", "-e", scan);
      assert.match(manifest.volumes[v], /^[a-f0-9]{64}$/);
      manifest.parts[v] = await capture(file(v), secret, "docker", [
        ...start,
        "tar",
        "-C",
        "/data",
        "-cf",
        "-",
        ".",
      ]);
    }
    manifest.parts.database = await capture(
      file("database"),
      secret,
      "docker",
      ["exec", name("db"), "pg_dump", ...pg, "-Fc"],
    );
    manifest.parts.audit = await capture(file("audit"), secret, "docker", [
      "exec",
      name("db"),
      "psql",
      ...pg,
      "-c",
      "COPY (SELECT * FROM audit ORDER BY id) TO STDOUT WITH CSV HEADER",
    ]);
    manifest.counts = docker(
      "exec",
      name("db"),
      "psql",
      ...pg,
      "-Atc",
      "select (select count(*) from patient),(select count(*) from hospital),(select count(*) from audit),(select count(*) from migrations)",
    );
  } finally {
    for (const service of ["fhir", "pacs", "api", "worker"]) {
      const p = spawnSync("docker", ["start", name(service)], {
        windowsHide: true,
        timeout: 90000,
      });
      if (p.status !== 0) console.error("Check service", service);
    }
  }
  await saveStream(file("manifest"), secret, [
    Buffer.from(JSON.stringify(manifest)),
  ]);
  writeFileSync(join(dir, "latest.tmp"), id, { mode: 0o600 });
  renameSync(join(dir, "latest.tmp"), join(dir, "latest"));
  console.log("Encrypted recovery set committed", id);
}
async function verify() {
  const id = readFileSync(join(dir, "latest"), "utf8").trim();
  assert.match(id, /^set-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z$/);
  const file = (part) => join(dir, id, part + ".cgd");
  const secret = key(),
    m = await read(file("manifest"), secret);
  assert.equal(m.id, id);
  for (const p of parts)
    assert.deepEqual(await verifyFile(file(p), secret), m.parts[p]);
  const config = await read(file("configuration"), secret);
  assert.ok(
    config.settings.DB_PASSWORD &&
      config["archive-key"] &&
      config.deployment["compose.yaml"] &&
      Object.keys(config.identities).length === 31,
  );
  for (const v of volumes) {
    assert.match(m.volumes[v], /^[a-f0-9]{64}$/);
    const unpack =
      "if(require('child_process').spawnSync('tar',['-C','/data','-xf','-'],{stdio:'inherit'}).status!==0)process.exit(1);";
    await restoreTo(file(v), secret, "docker", [
      "run",
      "--rm",
      "-i",
      "--network",
      "none",
      "--tmpfs",
      "/data:rw,noexec,nosuid,size=512m",
      "-e",
      "EXPECT=" + m.volumes[v],
      "node:24-alpine",
      "node",
      "-e",
      unpack + scan,
    ]);
    console.log("Restored and reconciled volume files", v);
  }
  const cid = docker(
    "run",
    "--rm",
    "-d",
    "--network",
    "none",
    "--tmpfs",
    "/var/lib/postgresql/data:rw,size=512m",
    "-e",
    "POSTGRES_USER=caregraph_owner",
    "-e",
    "POSTGRES_DB=caregraph",
    "-e",
    "POSTGRES_HOST_AUTH_METHOD=trust",
    "postgres:17-alpine",
  );
  assert.match(cid, /^[0-9a-f]{64}$/);
  try {
    for (let i = 0; i < 60; i++) {
      if (
        spawnSync(
          "docker",
          ["exec", cid, "pg_isready", "-h", "127.0.0.1", ...pg],
          { windowsHide: true },
        ).status === 0
      )
        break;
      await delay(1000);
    }
    docker(
      "exec",
      cid,
      "psql",
      ...pg,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      "create role caregraph_app nologin;create role caregraph_worker nologin;",
    );
    await restoreTo(file("database"), secret, "docker", [
      "exec",
      "-i",
      cid,
      "pg_restore",
      ...pg,
      "--exit-on-error",
    ]);
    const counts = docker(
      "exec",
      cid,
      "psql",
      ...pg,
      "-Atc",
      "select (select count(*) from patient),(select count(*) from hospital),(select count(*) from audit),(select count(*) from migrations)",
    );
    assert.equal(counts, m.counts);
    console.log(
      "Restored isolated database and reconciled patient, hospital, audit and migration counts",
    );
  } finally {
    docker("stop", "-t", "5", cid);
  }
  console.log("Recovery set verified", id);
}
if (process.argv[2] === "--capture") await create();
else if (process.argv[2] === "--verify") await verify();
else
  throw Error(
    "Choose --capture (brief maintenance) or --verify (isolated restore)",
  );
