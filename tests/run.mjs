import "dotenv/config";
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
// Clone the schema only. Never run account revocations or stock races on the demo database.
const name = "cg_test_" + randomBytes(8).toString("hex");
const root = new pg.Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  database: "caregraph",
  user: "caregraph_owner",
  password: process.env.DB_PASSWORD,
});
const env = { ...process.env, CAREGRAPH_TEST_DB: name };
function run(bin, args, input, capture = false) {
  const r = spawnSync(bin, args, {
    env,
    input,
    stdio: capture ? "pipe" : [input ? "pipe" : "ignore", "inherit", "inherit"],
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.status !== 0) throw Error(bin + " failed with status " + r.status);
  return r.stdout;
}
await root.connect();
try {
  await root.query("create database " + name);
  const prefix = ["compose", "exec", "-T", "db"];
  const ddl = run(
    "docker",
    [
      ...prefix,
      "pg_dump",
      "--schema-only",
      "-U",
      "caregraph_owner",
      "caregraph",
    ],
    null,
    true,
  );
  run(
    "docker",
    [
      ...prefix,
      "psql",
      "-q",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "caregraph_owner",
      name,
    ],
    ddl,
  );
  run(process.execPath, ["--import", "tsx", "infrastructure/seed.ts"]);
  if (process.argv[2] === "--load")
    run(process.execPath, ["--import", "tsx", "tests/writes.ts"]);
  else if (process.env.PRIVATE_CHECK === "true") {
    const nets = [
      "default",
      "capture",
      "clinical",
      "inference",
      "archive",
    ].flatMap((n) => ["--network", "caregraph_" + n]);
    const variables = {
      NODE_ENV: "test",
      DB_HOST: "db",
      DB_PORT: "5432",
      CG_PROFILE: "private",
      CG_CAPTURE_URL: "http://mail:8025",
      CG_MAIL: "true",
      CG_SMTP_HOST: "mail",
      CG_FROM: "no-reply@caregraph.invalid",
      CG_PACS_URL: "http://pacs:8042",
      CG_PACS_BASIC_FILE: "/run/pacs-basic",
      CG_MODEL_URL: "http://model:8080/v1",
      CG_MODEL_NAME: "qwen2.5-0.5b",
      CG_PAYER_URL: "http://fhir:8080/fhir",
    };
    run("docker", [
      "run",
      "--rm",
      ...nets,
      ...Object.entries(variables).flatMap(([k, v]) => ["-e", k + "=" + v]),
      ...[
        "DB_PASSWORD",
        "APP_PASSWORD",
        "WORKER_PASSWORD",
        "DEMO_PASSWORD",
        "APP_ORIGIN",
        "CAREGRAPH_TEST_DB",
      ].flatMap((k) => ["-e", k]),
      ...["tests", "packages", "apps/api", "apps/worker"].flatMap((d) => [
        "--mount",
        "type=bind,src=" + resolve(d) + ",dst=/srv/" + d + ",readonly",
      ]),
      "--mount",
      "type=bind,src=" +
        resolve(process.env.CG_PRIVATE_DIR || ".runtime", "pacs-basic") +
        ",dst=/run/pacs-basic,readonly",
      "caregraph-local:0.10.0",
      "node",
      "--test",
      "tests/private-live.ts",
    ]);
  } else
    run(process.execPath, [
      "--import",
      "tsx",
      "--test",
      "--test-concurrency=1",
      ...readdirSync("tests")
        .filter(
          (f) =>
            f.endsWith(".test.ts") &&
            (!process.env.SUITE || f.includes(process.env.SUITE)),
        )
        .sort()
        .map((f) => "tests/" + f),
    ]);
} finally {
  if (/^cg_test_[a-f0-9]{16}$/.test(name))
    await root.query("drop database if exists " + name);
  await root.end();
}
