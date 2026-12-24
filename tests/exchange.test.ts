import { req, ok, deny, admin } from "./client.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
test("C · consent, selected disclosure, acceptance, specialist booking and feedback", async () => {
  const grant = { purpose: "Referral", recipient: "heart", granted: true };
  const x = {
    patient: 701,
    destination: "heart",
    reason: "Review by specialist",
    summary: "Synthetic clinical context",
    selected: ["obs-3501-1"],
    confirmed: true,
  };
  await deny("primary", "referrals", x);
  await ok("outreach", "consent", grant);
  await deny("primary", "referrals", { ...x, selected: ["obs-1-1"] });
  const first = await ok("primary", "referrals", x);
  await ok("outreach", "consent", { ...grant, granted: false });
  assert.equal((await ok("heart", "referrals")).length, 0);
  await deny("navigator", "coordination/" + first.id, { confirmed: true });
  await deny("heart", "referrals/" + first.id, {
    op: "Accept",
    confirmed: true,
  });
  await ok("outreach", "consent", grant);
  const id = (await ok("primary", "referrals", x)).id,
    path = "referrals/" + id;
  const tracking = await ok("navigator", "coordination");
  assert.equal(tracking.length, 1);
  assert.equal(tracking[0].summary, undefined);
  await deny("coordinator", "coordination/" + id, { confirmed: true });
  await ok("navigator", "coordination/" + id, { confirmed: true });
  await deny("navigator", "coordination/" + id, { confirmed: true });
  const received = await ok("heart", "referrals");
  assert.equal(received.length, 1);
  assert.equal(received[0].shared.length, 1);
  await deny("doctor", "chart/701");
  await ok("heart", path, { op: "Accept", confirmed: true });
  const starts =
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10) +
    "T14:30:00+05:30";
  await ok("heart", path, { op: "Schedule", starts, confirmed: true });
  const referral = (await ok("heart", "referrals"))[0];
  await deny("heart", path, {
    op: "Complete",
    feedback: "Too early",
    confirmed: true,
  });
  // Move the synthetic appointment into today's queue without changing the host clock.
  await admin.query(
    "update appointment set starts=current_date+time '16:30' where site='heart' and id=$1",
    [referral.appointment],
  );
  const a = "appointments/" + referral.appointment;
  await ok("heartdesk", a, { op: "checkin" });
  const e = await ok("heart", a, { op: "start" });
  await ok("heart", "visits/" + e.id + "/notes", {
    revision: 0,
    reviewed: true,
    op: "sign",
    fields: {
      subjective: "History",
      objective: "Exam",
      assessment: "Review",
      plan: "Follow up",
    },
  });
  await ok("heart", path, {
    op: "Complete",
    feedback: "Specialist completed review",
    confirmed: true,
  });
  assert.equal(
    (await ok("primary", "referrals"))[0].feedback,
    "Specialist completed review",
  );
  assert.ok((await ok("primary", "inbox")).items.length > 0);
  assert.ok(
    (
      await admin.query(
        "select id from audit where site='community' and actor='heart' and action='Cross-site referral read'",
      )
    ).rowCount,
  );
});
test("D · live validation, replay, dead-letter queue, identity review, provenance and rules", async () => {
  const rule = "Imported observation";
  const v = (
      await ok("engineer", "rules", {
        rule,
        hours: 0,
        missing: "Review",
        notify: true,
      })
    ).version,
    path = "rules/" + v;
  await deny("director", path, { rule, op: "Activate" });
  await ok("engineer", path, { rule, op: "Simulate" });
  await deny("engineer", path, { rule, op: "Activate" });
  await ok("director", path, { rule, op: "Activate" });
  const raw = "mrn,code,value,unit,at\n1,PULSE,72,/min,2026-03-04T10:00:00Z";
  const job = { source: "CSV", envelope: "feed-1", raw };
  const result = await ok("engineer", "imports", job);
  assert.equal(result.status, "Retry");
  await ok("engineer", "connectors", { alias: "PULSE", metric: "Heart rate" });
  assert.equal(
    (await ok("engineer", "imports/" + result.id, {})).status,
    "Imported",
  );
  assert.ok((await ok("engineer", "imports", job)).replay);
  await deny("engineer", "imports", { ...job, raw: raw + "!" });
  assert.ok((await ok("doctor", "fhir/Provenance?patient=1")).total);
  assert.ok(
    (await ok("doctor", "chart/1")).records.some(
      (x: any) => x.source === "CSV",
    ),
  );
  const run = await ok("director", "rules");
  assert.equal(run.tasks[0].rule, rule);
  await ok("director", "reviews/" + run.tasks[0].id, {
    decision: "Reviewed source",
  });
  const data = {
    name: "Anika Nair",
    dob: (await ok("doctor", "chart/1")).patient.dob,
    code: "8867-4",
    unit: "/min",
    value: 65,
    at: "2026-02-01T00:00:00Z",
  };
  const review = await ok("engineer", "imports", {
    source: "JSON",
    envelope: "M1",
    raw: JSON.stringify(data),
  });
  assert.equal(review.status, "Review");
  await deny("reception", "matching/" + review.id, {
    decision: "Match",
    patient: 2,
    confirmed: true,
  });
  await ok("reception", "matching/" + review.id, {
    decision: "Match",
    patient: 1,
    confirmed: true,
  });
  assert.equal(
    (await ok("engineer", "imports/" + review.id, {})).status,
    "Imported",
  );
  const hl7 =
    "MSH|^~\\&|L|CG|H|CG|20260401153000+0530||ORU^R01|R1|P|2.5\rPID|||1\rOBX|1|NM|8867-4^Pulse||78|/min|||||F";
  assert.equal(
    (
      await ok("engineer", "imports", {
        source: "HL7",
        envelope: "OB1",
        raw: hl7,
      })
    ).status,
    "Imported",
  );
  const obs = (await ok("doctor", "fhir/Observation?patient=1")).entry[0]
    .resource;
  const bundle = {
    resourceType: "Bundle",
    type: "collection",
    entry: [{ resource: obs }],
  };
  assert.equal(
    (
      await ok("engineer", "imports", {
        source: "FHIR",
        envelope: "F1",
        raw: JSON.stringify(bundle),
      })
    ).status,
    "Imported",
  );
  obs.subject.reference = "Patient/heart-1";
  const invalid = await ok("engineer", "imports", {
    source: "FHIR",
    envelope: "F2",
    raw: JSON.stringify(bundle),
  });
  await ok("engineer", "imports/" + invalid.id, {});
  assert.equal(
    (await ok("engineer", "imports/" + invalid.id, {})).status,
    "Dead letter",
  );
  await deny("engineer", "imports/" + invalid.id, {});
  await deny("doctor", "imports");
});
test("local SMART single-use launch and CDS hooks enforce the patient relationship", async () => {
  const verifier = "example-".repeat(8),
    challenge = createHash("sha256").update(verifier).digest("base64url");
  const x = {
    challenge,
    patient: 1,
    scope: "patient/Patient.r",
    client: "caregraph-sandbox",
  };
  await deny("specialist", "smart/authorize", x);
  const { code } = await ok("doctor", "smart/authorize", x);
  const token = await ok("doctor", "smart/token", { code, verifier });
  await deny("doctor", "smart/token", { code, verifier });
  const headers = { authorization: "Bearer " + token.access_token };
  assert.equal(
    (await req("doctor", "smart/Patient/1", undefined, "central", headers))
      .statusCode,
    200,
  );
  assert.equal(
    (await req("doctor", "smart/Patient/21", undefined, "central", headers))
      .statusCode,
    403,
  );
  const hook = { hook: "patient-view", context: { patientId: 1 } };
  await ok("doctor", "cds-services/documentation-review", hook);
  await deny("specialist", "cds-services/documentation-review", hook);
});
