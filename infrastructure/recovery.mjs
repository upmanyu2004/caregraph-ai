import "dotenv/config";
import { readFileSync, mkdtempSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { capture, restoreTo, verifyFile } from "./archive.mjs";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { writeFileSync } from "node:fs";
import pg from "pg";

if (
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST) ||
  process.env.CAREGRAPH_TEST_DB
)
  throw Error("Run against the local demo only.");
const secret = () => randomBytes(24).toString("hex");
const name = "cg-drill-" + randomBytes(8).toString("hex");
const env = {
  ...process.env,
  POSTGRES_PASSWORD: secret(),
  APP_PASSWORD: secret(),
  DEMO_PASSWORD: secret(),
  WORKER_PASSWORD: secret(),
  DB_HOST: "127.0.0.1",
};
env.DB_PASSWORD = env.POSTGRES_PASSWORD;
const invoke = (bin, args, input) => {
  const r = spawnSync(bin, args, {
    env,
    input,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 180000,
  });
  if (r.error || r.status !== 0)
    throw Error(
      r.error?.message || r.stderr?.toString().slice(-500) || "Failed " + bin,
    );
  return r.stdout;
};
const docker = (args, input) => invoke("docker", args, input);
const owner = "caregraph_owner";
const db = (vars, database = "caregraph", user = owner) =>
  new pg.Client({
    user,
    database,
    host: vars.DB_HOST,
    port: Number(vars.DB_PORT),
    password: user === owner ? vars.DB_PASSWORD : vars.APP_PASSWORD,
    connectionTimeoutMillis: 10000,
  });
const migrations = "select file,checksum from migrations order by file";
const check = async (c) => {
  const counts = {};
  const { rows } = await c.query(
    "select tablename from pg_tables where schemaname='public' order by tablename",
  );
  for (const { tablename: n } of rows) {
    assert.match(n, /^[a-z_][a-z_0-9]*$/);
    counts[n] = (
      await c.query('select count(*)::int n from "' + n + '"')
    ).rows[0].n;
  }
  const amounts = (
    await c.query(
      "select site,sum(amount) amount from payment group by site order by site",
    )
  ).rows;
  return { counts, amounts, history: (await c.query(migrations)).rows };
};
const start = Date.now();
let id = "";
const work = mkdtempSync(resolve(tmpdir(), "cg-drill-files-"));
const freshFile = resolve(work, "fresh.cgd"),
  savedFile = resolve(work, "scheduled.cgd");
async function restore(file, key, target) {
  return await restoreTo(
    file,
    key,
    "docker",
    [
      "exec",
      "-i",
      id,
      "pg_restore",
      "-U",
      owner,
      "--exit-on-error",
      "-d",
      target,
    ],
    env,
  );
}
const connections = [];
const open = async (c) => {
  await c.connect();
  connections.push(c);
  return c;
};
try {
  id = docker([
    "run",
    "--rm",
    "-d",
    "--name",
    name,
    "-p",
    "127.0.0.1::5432",
    "-e",
    "POSTGRES_PASSWORD",
    "-e",
    "POSTGRES_USER=" + owner,
    "-e",
    "POSTGRES_DB=caregraph",
    "--tmpfs",
    "/var/lib/postgresql/data:rw,size=300m",
    "postgres:17-alpine",
  ])
    .toString()
    .trim();
  assert.match(id, /^[a-f0-9]{64}$/);
  env.DB_PORT = docker(["port", id, "5432/tcp"])
    .toString()
    .trim()
    .split(":")
    .at(-1);
  assert.match(env.DB_PORT, /^[0-9]{4,5}$/);
  for (let i = 0; i < 45; i++) {
    if (
      spawnSync("docker", [
        "exec",
        id,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        owner,
        "-d",
        "caregraph",
      ]).status === 0
    )
      break;
    await delay(1000);
  }
  // The initial installation must also work with credentials supplied only as files.
  const staging = mkdtempSync(resolve(tmpdir(), "cg-restore-"));
  const names = ["APP_PASSWORD", "WORKER_PASSWORD", "DB_PASSWORD"];
  try {
    for (const key of names) {
      env[key + "_FILE"] = resolve(staging, key);
      writeFileSync(env[key + "_FILE"], env[key], { mode: 0o600, flag: "wx" });
      delete env[key];
    }
    env.DOTENV_CONFIG_PATH = resolve(staging, "no-env");
    invoke(process.execPath, ["--import", "tsx", "infrastructure/migrate.ts"]);
  } finally {
    for (const key of names) {
      if (!env[key + "_FILE"]) continue;
      env[key] = readFileSync(env[key + "_FILE"], "utf8");
      unlinkSync(env[key + "_FILE"]);
      delete env[key + "_FILE"];
    }
    rmdirSync(staging);
    delete env.DOTENV_CONFIG_PATH;
  }
  for (const file of ["seed", "migrate", "seed"])
    invoke(process.execPath, [
      "--import",
      "tsx",
      "infrastructure/" + file + ".ts",
    ]);
  const clean = await open(db(env)),
    fresh = await check(clean);
  assert.equal(fresh.counts.hospital, 3);
  assert.ok(fresh.counts.patient >= 1000);
  console.log(
    "Clean install and repeat startup passed",
    fresh.history.length,
    "migrations",
  );
  await clean.query("create database cg_review");
  const source = await open(db(process.env));
  await source.query("begin isolation level repeatable read read only");
  const snapshot = (await source.query("select pg_export_snapshot() id"))
    .rows[0].id;
  const before = await check(source);
  assert.deepEqual(fresh.history, before.history);
  const archiveKey = randomBytes(32);
  const archive = await capture(
    freshFile,
    archiveKey,
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "db",
      "pg_dump",
      "-Fc",
      "-U",
      owner,
      "--snapshot=" + snapshot,
      "caregraph",
    ],
    env,
  );
  await source.query("commit");
  await assert.rejects(verifyFile(freshFile, randomBytes(32)));
  await restore(freshFile, archiveKey, "cg_review");
  const restored = await open(db(env, "cg_review"));
  assert.deepEqual(await check(restored), before);
  await restored.query("delete from login_session");
  const restricted = await open(db(env, "cg_review", "caregraph_app"));
  for (const table of [
    "hospital",
    "patient",
    "resource",
    "audit",
    "access_ticket",
  ])
    assert.equal(
      (await restricted.query("select 1 from " + table + " limit 1")).rowCount,
      0,
    );
  let persisted = "";
  if (process.argv.includes("--snapshot")) {
    const file = docker([
      "exec",
      "caregraph-snapshots-1",
      "cat",
      "/backups/last-success",
    ])
      .toString()
      .trim();
    assert.match(file, /^caregraph-[0-9TZ.\-]+\.cgd$/);
    docker(["cp", "caregraph-snapshots-1:/backups/" + file, savedFile]);
    const key = Buffer.from(
      readFileSync(
        resolve(process.env.CG_PRIVATE_DIR || ".runtime", "archive-key"),
        "utf8",
      ).trim(),
      "hex",
    );
    await clean.query("create database cg_scheduled");
    await restore(savedFile, key, "cg_scheduled");
    const copy = await open(db(env, "cg_scheduled"));
    const restoredSnapshot = await check(copy);
    assert.deepEqual(
      restoredSnapshot.history,
      fresh.history.slice(0, restoredSnapshot.history.length),
    );
    assert.ok(restoredSnapshot.counts.patient >= 1000);
    assert.equal(restoredSnapshot.counts.hospital, 3);
    await copy.query("delete from login_session");
    const limited = await open(db(env, "cg_scheduled", "caregraph_app"));
    assert.equal(
      (await limited.query("select 1 from patient limit 1")).rowCount,
      0,
    );
    persisted =
      "The scheduled service archive " +
      file +
      " was separately decrypted and restored. Its " +
      restoredSnapshot.history.length +
      " migration checksums matched the corresponding release history. Hospital and patient fixture checks and a restricted-role denial passed.";
    console.log(persisted);
  }
  const result = [
    "# Restore rehearsal",
    "",
    persisted,
    "",
    "Completed " +
      new Date().toISOString() +
      " on a disposable PostgreSQL 17 container in " +
      Math.round((Date.now() - start) / 1000) +
      " seconds, including clean installation.",
    "",
    "Two migration and seed passes succeeded on a new cluster. The first migration used credential files. The fresh network contained " +
      fresh.counts.patient +
      " synthetic patients and " +
      fresh.counts.hospital +
      " hospitals.",
    "A consistent snapshot was exported from the local demonstration database. A " +
      archive.bytes +
      " byte custom-format pg_dump archive passed an authenticated encryption round trip, rejected an unrelated key and was restored as a verified stream into a separate database in the temporary cluster. All " +
      Object.keys(before.counts).length +
      " public table counts, " +
      before.history.length +
      " migration checksums and per-site payment totals matched. The restored session table was cleared before checking unscoped access with the restricted application role. Hospital, patient, clinical resource, audit and emergency records returned zero rows.",
    "",
    "This rehearsal checks a local restore and access controls. It does not measure high availability, off-site retention, recovery of a running publisher or application-level reconciliation with other systems. Rerun with npm run recovery against a synthetic demo only.",
    "",
  ].join("\n");
  writeFileSync("docs/recovery.md", result);
  console.log(result);
} finally {
  for (const file of [freshFile, savedFile]) {
    try {
      unlinkSync(file);
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  rmdirSync(work);
  await Promise.allSettled(connections.map((c) => c.end()));
  if (/^[a-f0-9]{64}$/.test(id)) docker(["stop", "-t", "5", id]);
}
