import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { ok, deny, admin, req } from "./client.ts";
import { remote } from "../packages/config/services.ts";
import { dispatch } from "../apps/worker/outbound.ts";
if (
  process.env.CG_PROFILE !== "private" ||
  process.env.CG_PAYER_URL !== "http://fhir:8080/fhir" ||
  process.env.CG_PACS_URL !== "http://pacs:8042"
)
  throw Error("Use private verification container");
const worker = new pg.Pool({
  host: "db",
  user: "caregraph_worker",
  password: process.env.WORKER_PASSWORD,
  database: process.env.CAREGRAPH_TEST_DB,
});
after(async () => {
  await worker.end();
});
test("Qwen inference through the clinician API", async () => {
  const r = await ok("doctor", "assistant/1", { mode: "Summary" });
  assert.match(r.provider, /Live model/);
  assert.ok(r.facts.length > 0);
  assert.equal(r.reviewRequired, true);
  const chart = await ok("doctor", "chart/1");
  for (const fact of r.facts)
    assert.ok(
      chart.records.some(
        (x: any) =>
          fact.ref === x.kind + "/" + x.id + "/_history/" + x.revision,
      ),
    );
  await deny("specialist", "assistant/1", { mode: "Summary" });
});
test("Opt-in notification reaches private SMTP catcher and opt-out cancels", async () => {
  const n = randomInt(900000, 1900000000);
  await admin.query("select setval('delivery_job_id_seq',$1,false)", [n]);
  await ok("patient", "preferences", { channel: "Email", reminders: true });
  await ok("patient", "portal/book", {
    starts:
      new Date(Date.now() + 121 * 86400000).toISOString().slice(0, 10) +
      "T11:00:00+05:30",
  });
  assert.equal(await dispatch(worker, "central"), true);
  const job = (await ok("patient", "inbox")).deliveries[0];
  assert.equal(job.status, "Delivered");
  const mail = await remote("CG_CAPTURE", "/api/v1/messages");
  const m = mail.messages.find((x: any) =>
    x.MessageID.includes("caregraph-central-" + n + "@"),
  );
  assert.ok(m);
  assert.equal(m.To[0].Address, "portal-central-patient@caregraph.invalid");
  await ok("patient", "portal/book", {
    starts:
      new Date(Date.now() + 122 * 86400000).toISOString().slice(0, 10) +
      "T11:00:00+05:30",
  });
  await ok("patient", "preferences", { channel: "In app", reminders: false });
  await dispatch(worker, "central");
  assert.equal(
    (await ok("patient", "inbox")).deliveries[0].status,
    "Cancelled",
  );
});
test("Archive ingestion, study check, rejection and report sign-off", async () => {
  const r = await remote(
    "CG_PACS",
    "/instances",
    {
      method: "POST",
      headers: { "content-type": "application/dicom" },
      body: readFileSync("tests/fixtures/blank-ct.dcm"),
    },
    45000,
  );
  assert.ok(["Success", "AlreadyStored"].includes(r.Status));
  const { id } = await ok("doctor", "procedures", {
    kind: "Imaging",
    encounter: 5,
    service: "CT",
    indication: "Synthetic archive test",
  });
  assert.equal(id, 1);
  const path = "procedures/" + id;
  await ok("radiology", path, {
    op: "Schedule",
    confirmed: true,
    room: "CT",
    minutes: 30,
    starts: new Date(
      Math.ceil((Date.now() + 86400000) / 900000) * 900000,
    ).toISOString(),
  });
  const file = readFileSync("tests/fixtures/blank-ct.dcm").toString("base64");
  await deny("doctor", "dicom/" + id, { file, confirmed: true });
  await deny("radiology", "dicom/" + id, { file: "YWJj", confirmed: true });
  const upload = await ok("radiology", "dicom/" + id, {
    file,
    confirmed: true,
  });
  const preview = await ok("radiology", "preview/" + id, { uid: upload.uid });
  assert.equal(
    Buffer.from(preview.pixels, "base64").subarray(0, 8).toString("hex"),
    "89504e470d0a1a0a",
  );
  await deny("radiology", "preview/" + id, {
    uid: upload.uid,
    index: preview.total,
  });
  await deny("doctor", "preview/" + id, { uid: upload.uid });
  const doc = {
    op: "Document",
    confirmed: true,
    report: "Placeholder, no clinical interpretation.",
    uid: "urn:oid:2.25.43543598739798789619663112",
  };
  await deny("radiology", path, { ...doc, uid: "urn:oid:2.25.9999" });
  await ok("radiology", path, doc);
  assert.equal(
    (await ok("radiology", "procedures")).cases[0].docs.archive.accession,
    "CG1",
  );
  await ok("radiology", path, { op: "Finalize", confirmed: true });
});
test("Claim, FHIR read-back, held settlement, paid response and duplicate protection", async () => {
  const n = randomInt(1000000, 1900000000);
  await admin.query("select setval('claim_seq',$1,false)", [n]);
  const { id: coverage } = await ok("insurance", "insurance", {
    op: "Coverage",
    patient: 5,
    provider: "Test issuer",
    policy: "Test-5",
    expires: "2037-01-01",
  });
  const { id } = await ok("insurance", "insurance", {
    op: "Request",
    coverage,
    invoice: 22,
    amount: "52.03",
    support: "Synthetic evidence",
  });
  const path = "insurance/" + id;
  for (const op of ["Preauthorize", "Submit"])
    await ok("insurance", path, { op });
  await deny("insurance", path, { op: "Approve" });
  await dispatch(worker, "central");
  assert.equal(
    (await ok("insurance", "insurance")).claims[0].delivery,
    "Delivered",
  );
  const pending = await req("insurance", path, { op: "Approve" });
  assert.ok([409, 503].includes(pending.statusCode));
  const res = "private-claim-central-" + id,
    day = new Date().toISOString().slice(0, 10);
  const body = {
    resourceType: "ClaimResponse",
    id: res,
    status: "active",
    use: "claim",
    type: { text: "Institutional" },
    patient: {
      identifier: { system: "urn:caregraph:mrn", value: "central-5" },
    },
    insurer: { display: "Test issuer" },
    created: day,
    outcome: "complete",
    request: { reference: "Claim/claim-central-" + id },
    payment: {
      date: day,
      type: { text: "Complete" },
      identifier: { value: res },
      amount: { value: 52.03, currency: "INR" },
    },
  };
  await deny("billing", "training-payer/" + id, { confirmed: true });
  const paid = await ok("insurance", "training-payer/" + id, {
    confirmed: true,
  });
  assert.equal(paid.response, res);
  const stored = await remote("CG_PAYER", "/ClaimResponse/" + res);
  assert.deepEqual(stored.payment.amount, body.payment.amount);
  assert.equal(stored.request.reference, body.request.reference);
  // Allow the R4 search index to catch up with the new response. The ledger stays unchanged until a matching read.
  let approved = false;
  for (let i = 0; i < 12 && !approved; i++) {
    const r = await req("insurance", path, { op: "Approve" });
    if (r.statusCode === 200) approved = true;
    else {
      assert.equal(r.statusCode, 409, r.body);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }
  assert.ok(approved);
  await ok("insurance", path, { op: "Settle" });
  await deny("insurance", path, { op: "Settle" });
  assert.equal(
    (await ok("insurance", "reconcile/" + id, { confirmed: true })).matched,
    true,
  );
  await admin.query(
    "update remittance set receipt='mismatch' where submission=$1",
    [id],
  );
  await deny("insurance", "reconcile/" + id, { confirmed: true });
  assert.equal(
    (
      await admin.query(
        "select count(*) n from remittance where submission=$1",
        [id],
      )
    ).rows[0].n,
    1,
  );
});
