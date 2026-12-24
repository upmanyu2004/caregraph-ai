import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import https from "node:https";
import "dotenv/config";
test("TLS endpoint validates a trusted certificate and sets secure session policy", async () => {
  if (!/^cg_test_[0-9a-f]{16}$/.test(process.env.CAREGRAPH_TEST_DB || ""))
    throw Error("Run against isolated schema");
  const root = process.env.ARTIFACTS || "artifacts";
  mkdirSync(root, { recursive: true });
  const temp = mkdtempSync(join(root, "transport-"));
  const key = join(temp, "ephemeral.key"),
    cert = join(temp, "ephemeral.crt");
  process.env.NODE_ENV = "test";
  process.env.APP_ORIGIN = "https://127.0.0.1";
  const { createApp } = await import("../apps/api/main.ts");
  const { pool } = await import("../apps/api/core.ts");
  let app;
  try {
    const git = "C:/Program Files/Git/usr/bin/openssl.exe";
    const gen = spawnSync(existsSync(git) ? git : "openssl", [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-noenc",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-keyout",
      key,
      "-out",
      cert,
    ]);
    assert.equal(gen.status, 0, "Install OpenSSL 3 for TLS checks");
    process.env.TLS_CERT_FILE = cert;
    process.env.TLS_KEY_FILE = key;
    app = await createApp();
    const base = await app.listen({ port: 0, host: "127.0.0.1" });
    process.env.APP_ORIGIN = base;
    await new Promise<void>((resolve, reject) => {
      const r = https.request(
        base + "/api/login",
        {
          method: "POST",
          agent: false,
          ca: readFileSync(cert),
          headers: {
            origin: base,
            "x-caregraph": "1",
            "content-type": "application/json",
          },
        },
        (res) => {
          res.resume();
          try {
            assert.equal(res.statusCode, 200);
            assert.match(res.headers["set-cookie"]![0], /; Secure/);
            assert.ok(res.headers["strict-transport-security"]);
            resolve();
          } catch (e) {
            reject(e);
          }
        },
      );
      r.on("error", reject);
      r.end(
        JSON.stringify({ id: "director", password: process.env.DEMO_PASSWORD }),
      );
    });
  } finally {
    await app?.close();
    await pool.end();
    for (const p of [key, cert]) if (existsSync(p)) unlinkSync(p);
    rmdirSync(temp);
  }
});
