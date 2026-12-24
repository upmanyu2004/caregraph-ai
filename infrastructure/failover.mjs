// Fresh, temporary databases and an isolated bridge. Never connect to the running installation.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
if (process.env.DOCKER_HOST || process.argv[2] !== "--rehearse")
  throw Error("Use a local Docker context and --rehearse");
const key = () => randomBytes(24).toString("hex"),
  db = key(),
  env = {
    ...process.env,
    POSTGRES_PASSWORD: db,
    PGPASSWORD: db,
    DB_PASSWORD: db,
    WORKER_PASSWORD: key(),
    DEMO_PASSWORD: key(),
    APP_PASSWORD: key(),
  };
const name = "cg-standby-" + key().slice(0, 14),
  image = "postgres:17-alpine",
  app =
    "caregraph-local:" +
    JSON.parse(readFileSync("package.json", "utf8")).version;
function docker(...params) {
  const p = spawnSync("docker", params, {
    windowsHide: true,
    env,
    encoding: "utf8",
    timeout: 150000,
  });
  if (p.status !== 0) {
    let reason = p.stderr.slice(-350);
    for (const v of [
      db,
      env.WORKER_PASSWORD,
      env.DEMO_PASSWORD,
      env.APP_PASSWORD,
    ])
      reason = reason.replaceAll(v, "[redacted]");
    throw Error(params[0] + " " + reason);
  }
  return p.stdout.trim();
}
assert.match(
  docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}"),
  /^(npipe:\/\/|unix:\/\/)/,
);
const owned = new Set(),
  parent = name + "-p",
  child = name + "-s";
const net = docker("network", "create", "--internal", name);
assert.match(net, /^[a-f0-9]{64}$/);
const postgres = (host, args) => {
  const id = docker(
    "run",
    "--pull=never",
    "--rm",
    "-d",
    "--network",
    name,
    "--name",
    host,
    "--tmpfs",
    "/var/lib/postgresql/data:rw,size=380m,uid=70,gid=70,mode=0700",
    "-e",
    "PGPASSWORD",
    ...args,
  );
  assert.match(id, /^[a-f0-9]{64}$/);
  owned.add(id);
  return id;
};
const sql = (id, q) =>
  docker(
    "exec",
    id,
    "psql",
    "-U",
    "caregraph_owner",
    "-d",
    "caregraph",
    "-h",
    "127.0.0.1",
    "-At",
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    q,
  );
async function until(id, q, expected) {
  let last;
  for (let n = 0; n < 55; n++) {
    try {
      last = sql(id, q);
      if (last === expected) return;
    } catch {}
    await delay(650);
  }
  throw Error("Timed out checking replica. Last status " + last);
}
const application = (host, ...cmd) =>
  docker(
    "run",
    "--rm",
    "--pull=never",
    "--network",
    name,
    "-e",
    "DB_HOST=" + host,
    "-e",
    "DB_PORT=5432",
    "-e",
    "APP_PASSWORD",
    "-e",
    "DEMO_PASSWORD",
    "-e",
    "DEMO_ACCESS=true",
    "-e",
    "NODE_ENV=test",
    "-e",
    "APP_ORIGIN=http://127.0.0.1:4430",
    ...(!cmd.includes("-e")
      ? ["-e", "DB_PASSWORD", "-e", "WORKER_PASSWORD"]
      : []),
    app,
    "node",
    ...cmd,
  );
const probe = `import {createApp} from "./apps/api/main.ts";import {pool} from "./apps/api/core.ts";import assert from "node:assert/strict";
const api=await createApp()
try{
const session=await api.inject({method:"POST",url:"/api/login",headers:{origin:process.env.APP_ORIGIN,"x-caregraph":"1"},payload:{id:"doctor"}})
assert.equal(session.statusCode,200)
const request=site=>api.inject({method:"GET",url:"/api/chart/1",headers:{"x-hospital":site},cookies:{cg:session.cookies[0].value}})
const chart=await request("central")
assert.equal(chart.statusCode,200)
assert.equal(chart.json().patient.id,1)
assert.equal((await request("heart")).statusCode,403)
console.log("ok")
}finally{await api.close();await pool.end()}`;
try {
  const one = postgres(parent, [
    "-e",
    "POSTGRES_PASSWORD",
    "-e",
    "POSTGRES_USER=caregraph_owner",
    "-e",
    "POSTGRES_DB=caregraph",
    image,
  ]);
  await until(one, "select 1", "1");
  application(parent, "infrastructure/migrate.ts");
  application(parent, "infrastructure/seed.ts");
  const history = sql(one, "select count(*) from migrations");
  assert.equal(sql(one, "select count(*) from patient"), "1000");
  console.log("Fresh cluster populated. Preparing streaming replication.");
  docker(
    "exec",
    "-u",
    "postgres",
    one,
    "sh",
    "-ec",
    'echo "host replication caregraph_owner samenet scram-sha-256" >> "$PGDATA/pg_hba.conf"',
  );
  sql(one, "select pg_reload_conf()");
  const two = postgres(child, [
    "-e",
    "PRIMARY=" + parent,
    "--user",
    "postgres",
    "--entrypoint",
    "sh",
    image,
    "-ec",
    'pg_basebackup -U caregraph_owner -h "$PRIMARY" -D "$PGDATA" -R -X stream -c fast && exec postgres -D "$PGDATA"',
  ]);
  await until(two, "select pg_is_in_recovery()", "t");
  await until(
    one,
    "select count(*) from pg_stat_replication where state='streaming'",
    "1",
  );
  assert.equal(application(parent, "--input-type=module", "-e", probe), "ok");
  sql(
    one,
    "insert into audit(site,actor,action,decision) values('central','rehearsal','Replication checkpoint','Allowed')",
  );
  const check =
    "select count(*) from audit where action='Replication checkpoint'";
  await until(two, check, "1");
  const start = Date.now();
  docker("stop", "--time", "25", one);
  owned.delete(one);
  assert.equal(sql(two, "select pg_promote(true,30)"), "t");
  const promoted = Date.now();
  assert.equal(sql(two, check), "1");
  assert.equal(sql(two, "select count(*) from migrations"), history);
  assert.equal(sql(two, "select count(*) from patient"), "1000");
  assert.equal(application(child, "--input-type=module", "-e", probe), "ok");
  const report = [
    "# Local PostgreSQL promotion exercise",
    "",
    new Date().toISOString() +
      " · Two disposable PostgreSQL 17 instances on an internal Docker network. No published ports or live volumes.",
    "",
    "A fresh schema with " +
      history +
      " migrations and 1,000 synthetic patients streamed to a read-only standby. A clinician signed in and opened the assigned chart. Access to another hospital was denied. The standby replayed a subsequent audit marker before the primary was stopped.",
    "",
    "Stopping the test primary and promoting the replica took " +
      ((promoted - start) / 1000).toFixed(1) +
      " seconds. The marker, history count and patient count matched. A new application process signed in, read the assigned chart and rejected the same cross-site request within " +
      ((Date.now() - start) / 1000).toFixed(1) +
      " seconds of shutdown initiation.",
    "",
    "The exercise is a controlled switchover with confirmed replay. It excludes unplanned data loss, automatic routing, retained sessions, a second host, partner services and clinical traffic. The live installation remains single-host.",
    "",
  ].join("\n");
  writeFileSync("docs/failover.md", report);
  console.log(report);
} finally {
  for (const id of [...owned].reverse()) {
    try {
      docker("stop", "--time", "15", id);
    } catch {}
  }
  docker("network", "rm", net);
}
