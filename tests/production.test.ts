import { admin, ok, req, deny } from "./client.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seal, unseal } from "../infrastructure/archive.mjs";
import { LiveModel } from "../packages/ai/live.ts";
import { paidResponse } from "../apps/api/partners.ts";
import { endpoint } from "../packages/config/services.ts";
import { createServer } from "node:http";
import { once } from "node:events";
import { connect, transaction } from "../packages/config/db.ts";
import { digest, token } from "../packages/auth/index.ts";
test("Live selector sends only task and allowlisted categories, rejects invented groups", async () => {
  let bad = false,
    sent = "";
  const stub = createServer((req, r) => {
    req.setEncoding("utf8");
    req.on("data", (s) => (sent += s));
    req.on("end", () => {
      r.setHeader("content-type", "application/json");
      r.end(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  first: bad ? "Unknown" : "Weight",
                  second: "Weight",
                }),
              },
            },
          ],
        }),
      );
    });
  });
  stub.listen(0, "127.0.0.1");
  await once(stub, "listening");
  try {
    process.env.CG_MODEL_URL =
      "http://127.0.0.1:" + (stub.address() as any).port;
    process.env.CG_MODEL_NAME = "test-model";
    const model = new LiveModel(),
      input = {
        mode: "Summary" as const,
        question: "PRIVATE",
        evidence: [
          { ref: "PRIVATE", label: "Weight", value: "PRIVATE", at: "PRIVATE" },
          { ref: "PRIVATE", label: "PRIVATE", value: "PRIVATE", at: "PRIVATE" },
        ],
      };
    assert.deepEqual(await model.select(input), { indices: [0, 1] });
    assert.ok(!sent.includes("PRIVATE"));
    bad = true;
    await assert.rejects(model.select(input));
    process.env.CG_MODEL_URL = "http://untrusted.invalid";
    assert.throws(() => endpoint("CG_MODEL"));
  } finally {
    stub.close();
    delete process.env.CG_MODEL_URL;
    delete process.env.CG_MODEL_NAME;
  }
});
test("remittance requires exact patient, insurer, amount, currency and reference", () => {
  const good = {
    resourceType: "ClaimResponse",
    status: "active",
    id: "response-1",
    outcome: "complete",
    use: "claim",
    request: { reference: "Claim/claim-1" },
    patient: {
      identifier: { system: "urn:caregraph:mrn", value: "central-1" },
    },
    insurer: { display: "Insurer" },
    payment: {
      date: "2026-01-02",
      amount: { currency: "INR", value: 9.75 },
      identifier: { value: "payment-1" },
    },
  };
  const check = (x: any) =>
    paidResponse(x, "claim-1", 975, "central-1", "Insurer");
  assert.ok(check(good));
  for (const change of [
    { outcome: "partial" },
    { patient: {} },
    { insurer: {} },
    { request: {} },
    { error: [{}] },
    { payment: { ...good.payment, amount: { currency: "USD", value: 9.75 } } },
  ])
    assert.equal(check({ ...good, ...change }), null);
  assert.equal(
    paidResponse(good, "claim-1", 974, "central-1", "Insurer"),
    null,
  );
});
test("signed-in users cannot access scrape metrics, wrong keys fail closed", async () => {
  await deny("engineer", "metrics");
  const src = Buffer.from("backup fixture"),
    k = randomBytes(32),
    archive = seal(src, k);
  assert.deepEqual(unseal(archive, k), src);
  assert.throws(() => unseal(archive, randomBytes(32)));
});
test("federation binds issuer and subject, switches only between mapped organizations, and rotates sessions", async () => {
  const p = connect(),
    first = digest(token()),
    second = digest(token());
  try {
    await admin.query(
      "insert into organization values('tenant-c','Tenant C');insert into hospital values('ward-c','tenant-c','Demo','City','Demo','INR',50);insert into account select 'sso-other','Member','coordinator','tenant-c',pass,true from account where id='coordinator'; insert into membership(org,actor,site) values('tenant-c','sso-other','ward-c');insert into federation values('https://test.invalid','person','doctor'),('https://test.invalid','person','sso-other')",
    );
    await transaction(p, async (db) => {
      assert.equal(
        (
          await db.query(
            "select sso_login('https://wrong.invalid','person',$1) ok",
            [first],
          )
        ).rows[0].ok,
        false,
      );
      assert.equal(
        (
          await db.query(
            "select sso_login('https://test.invalid','person',$1) ok",
            [first],
          )
        ).rows[0].ok,
        true,
      );
      await db.query("select set_config('cg.key',$1,true)", [first]);
      assert.equal(
        (await db.query("select * from sso_organizations()")).rowCount,
        2,
      );
      assert.equal(
        (
          await db.query("select change_organization('platform',$1) ok", [
            second,
          ])
        ).rows[0].ok,
        false,
      );
      assert.equal(
        (
          await db.query("select change_organization('sso-other',$1) ok", [
            second,
          ])
        ).rows[0].ok,
        true,
      );
      assert.equal(
        (await db.query("select principal() who")).rows[0].who,
        null,
      );
      await db.query("select set_config('cg.key',$1,true)", [second]);
      assert.deepEqual(
        (await db.query("select active_sites() sites")).rows[0].sites,
        ["ward-c"],
      );
      assert.equal((await db.query("select * from patient")).rowCount, 0);
    });
  } finally {
    await p.end();
  }
});

test("Duplicate orders and exact allergy conflicts are blocked again at pharmacy review", async () => {
  const { person, begin } = await import("./client.ts");
  const patient = await person("Allergy review"),
    visit = await begin(patient);
  const order = {
    kind: "Prescription",
    item: "Demo medication B",
    instructions: "Training record",
    authorized: true,
  };
  const id = (await ok("doctor", "orders/" + visit, order)).id;
  await deny("doctor", "orders/" + visit, order);
  await ok("doctor", "visits/" + visit + "/history", {
    kind: "AllergyIntolerance",
    detail: order.item,
    onset: "2021-02-03",
  });
  await deny("pharmacy", "orders/" + id + "/step", {
    op: "verify",
    confirmed: true,
  });
  await ok("doctor", "visits/" + visit + "/history", {
    kind: "AllergyIntolerance",
    detail: "Demo medication A",
    onset: "2021-02-03",
  });
  await deny("doctor", "orders/" + visit, {
    ...order,
    item: "Demo medication A",
  });
});

test("SMART standalone uses pinned endpoints, S256 and an exact scoped patient identifier", async () => {
  const { SmartClient } = await import("../packages/fhir/smart-client.ts");
  const settings = {
    issuer: "https://ehr.invalid/r4",
    client: "caregraph",
    authorizationOrigin: "https://login.invalid",
    redirect: "https://local.invalid/partner.html",
    patientSystem: "urn:test",
  };
  let foreign = false;
  const partner = new SmartClient(settings, async (input, config) => {
    const url = String(input);
    assert.equal(config?.redirect, "error");
    if (url.includes(".well-known"))
      return Response.json({
        capabilities: ["launch-standalone", "client-public"],
        code_challenge_methods_supported: ["S256"],
        authorization_endpoint: foreign
          ? "https://other.invalid/login"
          : "https://login.invalid/auth",
        token_endpoint: "https://login.invalid/token",
      });
    if (url.endsWith("/token")) {
      assert.equal(
        (config?.body as URLSearchParams).get("code_verifier"),
        "a".repeat(64),
      );
      return Response.json({
        access_token: "test",
        scope: "patient/Patient.r",
        token_type: "Bearer",
        patient: "p1",
      });
    }
    assert.equal(url, "https://ehr.invalid/r4/Patient/p1");
    return Response.json({
      resourceType: "Patient",
      id: "p1",
      identifier: [{ system: "urn:test", value: "central-1" }],
    });
  });
  const verifier = "a".repeat(64),
    launch = new URL(await partner.launch("state", verifier));
  assert.equal(launch.searchParams.get("code_challenge_method"), "S256");
  assert.equal(await partner.confirm("code", verifier, "central-1"), true);
  assert.equal(await partner.confirm("code", verifier, "heart-1"), false);
  foreign = true;
  await assert.rejects(partner.launch("state", verifier));
});

test("managed services refuse incomplete production secrets and demo identity", async () => {
  const { managed } = await import("../packages/config/managed.ts");
  process.env.CG_PROFILE = "managed";
  try {
    assert.throws(() => managed("api"));
    assert.throws(() => managed("worker"));
  } finally {
    delete process.env.CG_PROFILE;
  }
});

test("managed startup checks credentials and rejects delivery on disabled channels", async () => {
  const { managed } = await import("../packages/config/managed.ts");
  const { send } = await import("../apps/worker/outbound.ts");
  const { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } =
    await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const initial = process.env;
  const folder = mkdtempSync(join(tmpdir(), "cg-test-managed-"));
  const key = join(folder, "placeholder");
  writeFileSync(key, randomBytes(24).toString("hex"), {
    flag: "wx",
    mode: 0o600,
  });
  try {
    process.env = {
      CG_PROFILE: "managed",
      DEMO_ACCESS: "false",
      DB_HOST: "db.invalid",
      CG_DB_CA_FILE: key,
      APP_PASSWORD_FILE: key,
      WORKER_PASSWORD_FILE: key,
      DB_PASSWORD_FILE: key,
      SITES: "central,heart",
      CG_OIDC_ISSUER: "https://issuer.invalid",
      CG_OIDC_CLIENT: "example",
      CG_OIDC_SECRET_FILE: key,
      CG_METRICS_FILE: key,
      CG_MODEL_URL: "https://model.invalid/v1",
      CG_MODEL_NAME: "example",
      CG_MODEL_TOKEN_FILE: key,
      CG_PACS_URL: "https://pacs.invalid",
      CG_PACS_BASIC_FILE: key,
      CG_FHIR_URL: "https://fhir.invalid",
      CG_FHIR_TOKEN_FILE: key,
      CG_PAYER_URL: "https://payer.invalid",
      CG_PAYER_TOKEN_FILE: key,
      APP_ORIGIN: "https://app.invalid",
      TLS_CERT_FILE: key,
      TLS_KEY_FILE: key,
    };
    for (const role of ["api", "worker", "provision", "migrate"] as const)
      managed(role);
    await assert.rejects(send({ channel: "SMS" }), /disabled/);
    await assert.rejects(send({ channel: "Email" }), /disabled/);
    process.env.CG_TEXT = "true";
    assert.throws(() => managed("worker"), /SMS/);
    process.env.CG_MAIL = "true";
    assert.throws(() => managed("worker"), /SMTP/);
    process.env.CG_MODEL_URL = "http://model.invalid/v1";
    assert.throws(() => managed("api"));
    delete process.env.WORKER_PASSWORD_FILE;
    assert.throws(() => managed("migrate"));
    process.env.DEMO_ACCESS = "true";
    assert.throws(() => managed("provision"));
  } finally {
    process.env = initial;
    unlinkSync(key);
    rmdirSync(folder);
  }
});
