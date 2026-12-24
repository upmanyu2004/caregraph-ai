import test from "node:test";
import assert from "node:assert/strict";
import { ok, deny, person, admin } from "./client.ts";
import { randomUUID } from "node:crypto";
test("transfer, cleaning release, fluid balance, closed-loop MAR, handover, return", async () => {
  const p = await person("Ward Test");
  const a = (await ok("doctor", "admissions/" + p, { op: "request" })).id;
  const { beds } = await ok("doctor", "allocation/" + p);
  const bed = beds[0].id;
  const visit = (
    await ok("doctor", "admissions/" + a, { op: "allocate", nurse: 21, bed })
  ).id;
  const url = "bedside/" + a;
  await deny("hospital", "beds/" + bed, { state: "Available" });
  await ok("doctor", url, {
    kind: "Transfer",
    bed: beds[1].id,
    detail: "Transfer confirmed",
  });
  await ok("hospital", "beds/" + bed, { state: "Available" });
  await ok("nurse", url, {
    kind: "Fluid balance",
    detail: "Observation",
    intake: 120,
    output: 90,
  });
  await ok("nurse", url, {
    kind: "Escalation",
    detail: "Human review requested",
  });
  assert.ok(
    (await ok("doctor", "inbox")).items.find(
      (x: any) => x.category === "Review",
    ),
  );
  async function issue() {
    const rx = (
      await ok("doctor", "orders/" + visit, {
        kind: "Prescription",
        item: "Demo medication B",
        instructions: "Training instructions",
        authorized: true,
      })
    ).id;
    const step = "orders/" + rx + "/step";
    await ok("pharmacy", step, { op: "verify", confirmed: true });
    const { lot } = await ok("pharmacy", step, {
      op: "dispense",
      confirmed: true,
    });
    return { rx, lot };
  }
  const { rx, lot } = await issue();
  const event = {
    kind: "Administration",
    verified: true,
    lot,
    order: rx,
    detail: "Checked at bedside",
  };
  await deny("nurse", url, { ...event, lot: "wrong" });
  const checks = {
    ...event,
    band: "P-central-" + p + "-" + a,
    pack: "RX-central-" + rx,
  };
  await deny("nurse", url, { ...checks, band: "P-central-0-1" });
  await deny("nurse", url, { ...checks, pack: "RX-central-0" });
  await ok("nurse", url, checks);
  await deny("nurse", url, event);
  await deny("pharmacy", "returns/" + rx, {
    confirmed: true,
    reason: "Sealed pack",
  });
  const b = await issue();
  await ok("pharmacy", "returns/" + b.rx, {
    confirmed: true,
    reason: "Unused sealed pack",
  });
  await deny("nurse", url, { ...event, order: b.rx });
  await ok("nurse", url, {
    kind: "Handover",
    nurse: 26,
    detail: "Review intake",
  });
  await deny("nurse", "bedside/" + p);
  assert.ok((await ok("relief", "bedside/" + p)).events.length >= 5);
  assert.equal(
    (await ok("doctor", "fhir/MedicationAdministration?patient=" + p)).total,
    1,
  );
  await ok("relief", "nursing/" + a, { value: 71 });
  const summary = await ok("doctor", "assistant/" + p, {
    mode: "Discharge draft",
    encounter: visit,
  });
  assert.ok(summary.draft.objective.includes("71"));
  const discharge = {
    op: "discharge",
    fields: {
      subjective: "Training",
      objective: summary.draft.objective,
      assessment: "Complete",
      plan: "Follow up",
    },
    review: summary.id,
    reviewed: true,
  };
  await deny("doctor", "admissions/" + a, {
    ...discharge,
    review: randomUUID(),
  });
  await ok("doctor", "admissions/" + a, discharge);
  await deny("relief", url, { kind: "Shift note", detail: "After discharge" });
});
test("HbA1c correction requires repeat review, preserves original and does not bill twice", async () => {
  const e = (
    await admin.query(
      "select id from encounter where patient=1 and site='central' and kind='IPD' and ended is null",
    )
  ).rows[0].id;
  const n = (
    await ok("doctor", "orders/" + e, {
      kind: "Laboratory",
      item: "HbA1c",
      instructions: "Training",
      authorized: true,
    })
  ).id;
  const step = (actor: string, op: string, value?: number) =>
    ok(actor, "orders/" + n + "/step", { op, value, confirmed: true });
  for (const op of ["collect", "process", "result"])
    await step("laboratory", op, 5);
  await step("doctor", "verify");
  await step("doctor", "publish");
  await ok("laboratory", "corrections/" + n, {
    reason: "Transcription update",
    value: 6,
    confirmed: true,
  });
  await deny("doctor", "orders/" + n + "/step", {
    op: "publish",
    confirmed: true,
  });
  await step("doctor", "verify");
  await step("doctor", "publish");
  const lab = (await ok("doctor", "chart/1")).records.filter(
    (r: any) => r.id === "a1c-central-" + n,
  );
  assert.deepEqual(
    lab.map((x: any) => x.body.valueQuantity.value),
    [6, 5],
  );
  assert.equal(lab[0].body.valueQuantity.code, "%");
  assert.equal((await ok("doctor", "corrections/" + n)).length, 2);
  assert.equal(
    (
      await admin.query(
        "select * from invoice where site='central' and encounter=$1 and description='HbA1c'",
        [e],
      )
    ).rowCount,
    1,
  );
});
test("refund and discount require separate authorization with immutable entries", async () => {
  await ok("hospital", "rates", { service: "Consultation", amount: "970.20" });
  assert.equal((await ok("billing", "settlements")).base, 97020);
  const id = 11;
  await ok("billing", "invoices/" + id + "/payment", {
    amount: "10.00",
    reference: randomUUID(),
  });
  for (const kind of ["Discount", "Refund"]) {
    const a = (
      await ok("billing", "adjustments/" + id, {
        kind,
        amount: "1.25",
        reason: "Review case",
      })
    ).id;
    await deny("billing", "adjustments/" + a + "/review", { approve: true });
    await ok("hospital", "adjustments/" + a + "/review", { approve: true });
    await deny("hospital", "adjustments/" + a + "/review", { approve: true });
  }
  const ledger = await ok("billing", "ledger/" + id);
  assert.deepEqual(
    ledger.map((x: any) => x.amount),
    [-125, 125, 1000],
  );
});
