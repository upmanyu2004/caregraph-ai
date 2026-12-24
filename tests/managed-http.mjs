// Run in an isolated Node test process with no database or outbound access.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createServer } from "node:https";
import { setDefaultCACertificates, getCACertificates } from "node:tls";

test("managed API rejects local entry and the SMS gateway uses TLS, verified recipients and a stable delivery key", async () => {
  const root = mkdtempSync(join(tmpdir(), "caregraph-contract-"));
  const key = join(root, "server.key"),
    cert = join(root, "public.crt");
  const credential = join(root, "test"),
    registry = join(root, "addresses.json");
  const original = process.env,
    ca = getCACertificates("default");
  const bearer = randomBytes(24).toString("hex");
  const calls = [];
  let server, app, pool;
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
    assert.equal(gen.status, 0, "OpenSSL 3 required");
    writeFileSync(credential, bearer, { mode: 0o600 });
    writeFileSync(
      registry,
      JSON.stringify({ central: { test: { SMS: "+12025550109" } } }),
      { mode: 0o600 },
    );
    setDefaultCACertificates([readFileSync(cert, "utf8")]);
    server = createServer(
      { cert: readFileSync(cert), key: readFileSync(key) },
      async (req, res) => {
        let body = "";
        for await (const piece of req) body += piece;
        calls.push({
          method: req.method,
          path: req.url,
          authorized: req.headers.authorization === "Bearer " + bearer,
          key: req.headers["idempotency-key"],
          body: JSON.parse(body),
        });
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({ id: calls.length === 3 ? "bad id" : "receipt_01" }),
        );
      },
    );
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = "https://127.0.0.1:" + server.address().port;
    process.env = {
      NODE_ENV: "test",
      CG_PROFILE: "managed",
      DEMO_ACCESS: "false",
      DOTENV_CONFIG_PATH: join(root, "no-env"),
      DB_HOST: "127.0.0.1",
      DB_PORT: "1",
      APP_ORIGIN: url,
      CG_DB_CA_FILE: cert,
      APP_PASSWORD_FILE: credential,
      WORKER_PASSWORD_FILE: credential,
      CG_MODEL_NAME: "test",
      CG_MODEL_URL: url,
      CG_MODEL_TOKEN_FILE: credential,
      CG_PACS_URL: url,
      CG_PACS_BASIC_FILE: credential,
      CG_PAYER_URL: url,
      CG_PAYER_TOKEN_FILE: credential,
      CG_OIDC_ISSUER: url,
      CG_OIDC_CLIENT: "test",
      CG_OIDC_SECRET_FILE: credential,
      CG_METRICS_FILE: credential,
      TLS_CERT_FILE: cert,
      TLS_KEY_FILE: key,
      CG_TEXT: "true",
      CG_SMS_URL: url,
      CG_SMS_TOKEN_FILE: credential,
      SITES: "central",
      CG_FHIR_URL: url,
      CG_FHIR_TOKEN_FILE: credential,
      CG_RECIPIENTS_FILE: registry,
    };
    const { createApp } = await import("../apps/api/main.ts");
    ({ pool } = await import("../apps/api/core.ts"));
    app = await createApp();
    const config = await app.inject({ url: "/api/demo" });
    assert.deepEqual(config.json(), {
      demo: false,
      managed: true,
      sso: true,
      accounts: [],
    });
    for (const [path, expected] of [
      ["login", 403],
      ["enroll", 404],
      ["smart/authorize", 404],
    ]) {
      const r = await app.inject({
        url: "/api/" + path,
        method: "POST",
        headers: { origin: url, "x-caregraph": "1" },
        payload: { id: "doctor" },
      });
      assert.equal(r.statusCode, expected, path);
    }
    const { managed } = await import("../packages/config/managed.ts");
    managed("worker");
    const { send } = await import("../apps/worker/outbound.ts");
    const job = {
      channel: "SMS",
      site: "central",
      recipient: "test",
      id: 25,
      payload: { name: "PRIVATE" },
    };
    await assert.rejects(send({ ...job, site: "foreign" }));
    assert.equal(calls.length, 0);
    assert.equal(await send(job), "receipt_01");
    assert.equal(await send(job), "receipt_01");
    assert.deepEqual(calls[0], calls[1]);
    assert.deepEqual(calls[0], {
      method: "POST",
      path: "/messages",
      authorized: true,
      key: "caregraph-central-25",
      body: {
        to: "+12025550109",
        text: "A new notice is available. Sign in to your CareGraph portal to review it.",
      },
    });
    await assert.rejects(send(job));
    assert.equal(calls.length, 3);
  } finally {
    process.env = original;
    setDefaultCACertificates(ca);
    await app?.close();
    await pool?.end();
    server?.closeAllConnections();
    server?.close();
    for (const f of [key, cert, credential, registry])
      if (existsSync(f)) unlinkSync(f);
    rmdirSync(root);
  }
});
