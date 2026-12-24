import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connect } from "../packages/config/db.ts";
if (!/^cg_test_[a-f0-9]{16}$/.test(process.env.CAREGRAPH_TEST_DB || ""))
  throw Error("Use npm test with isolated fixtures");
process.env.NODE_ENV = "test";
const { createApp } = await import("../apps/api/main.ts");
const { pool } = await import("../apps/api/core.ts");
const server = await createApp(),
  admin = connect(true);
const sessions: Record<string, string> = {};
async function api(role: string, path: string, body?: object) {
  return server.inject({
    method: body ? "POST" : "GET",
    url: "/api/" + path,
    cookies: { cg: sessions[role] || "" },
    headers: {
      origin: process.env.APP_ORIGIN,
      "x-caregraph": "1",
      "x-hospital": "central",
    },
    payload: body,
  });
}
async function ok(role: string, path: string, body?: object) {
  const res = await api(role, path, body);
  assert.equal(res.statusCode, 200, path + " " + res.body.slice(0, 130));
  return res.json();
}
before(async () => {
  for (const id of [
    "doctor",
    "nurse",
    "reception",
    "laboratory",
    "pharmacy",
    "billing",
    "platform",
  ]) {
    const r = await api(id, "login", {
      id,
      password: process.env.DEMO_PASSWORD,
    });
    sessions[id] = r.cookies[0].value;
  }
});
after(async () => {
  await server.close();
  await pool.end();
  await admin.end();
});
const create = async () =>
  (
    await ok("reception", "patients", {
      name: "Demo " + randomUUID(),
      dob: "1994-10-15",
      gender: "unknown",
      phone: "0000000000",
      doctor: 1,
      emergency: "",
    })
  ).id;
test("concurrent allocation, assigned nursing, signed discharge and cleaning", async () => {
  const p = await create(),
    q = await create();
  const a = await ok("doctor", "admissions/" + p, { op: "request" });
  const b = await ok("doctor", "admissions/" + q, { op: "request" });
  const options = await ok("doctor", "allocation/" + p);
  const bed = options.beds[0].id,
    nurse = options.nurses[0].id;
  const race = await Promise.all(
    [a, b].map((x) =>
      api("doctor", "admissions/" + x.id, { op: "allocate", bed, nurse }),
    ),
  );
  assert.deepEqual(
    race.map((x) => x.statusCode).sort(),
    [200, 409],
    race.map((r) => r.body).join(),
  );
  const [admit, person, other] =
    race[0].statusCode === 200 ? [a.id, p, q] : [b.id, q, p];
  assert.equal((await api("nurse", "chart/" + other)).statusCode, 404);
  assert.ok((await ok("nurse", "chart/" + person)).admission);
  await ok("nurse", "nursing/" + admit, { value: 70 });
  await ok("doctor", "admissions/" + admit, {
    op: "discharge",
    reviewed: true,
    fields: {
      subjective: "Synthetic",
      objective: "Recorded",
      assessment: "Reviewed",
      plan: "Follow-up",
    },
  });
  assert.equal((await api("nurse", "chart/" + person)).statusCode, 404);
  assert.equal(
    (
      await admin.query(
        "select state from bed where site='central' and id=$1",
        [bed],
      )
    ).rows[0].state,
    "Cleaning",
  );
  const chart = await ok("doctor", "chart/" + person);
  assert.equal(chart.records[0].body.type.text, "Discharge summary");
  assert.equal(chart.records.length, 2);
});
test("consultation through lab review, dispensing, stock and sandbox reconciliation", async () => {
  const p = await create(),
    a = await ok("reception", "walkins", { patient: p });
  const visit = (await ok("doctor", "appointments/" + a.id, { op: "start" }))
    .id;
  const order = async (kind: string) =>
    (
      await ok("doctor", "orders/" + visit, {
        kind,
        instructions: "Synthetic training instruction",
        authorized: true,
      })
    ).id;
  const lab = await order("Laboratory");
  const step = (role: string, n: number, op: string, value?: number) =>
    ok(role, "orders/" + n + "/step", { op, value, confirmed: true });
  assert.equal(
    (
      await api("doctor", "orders/" + lab + "/step", {
        op: "publish",
        confirmed: true,
      })
    ).statusCode,
    409,
  );
  await step("laboratory", lab, "collect");
  await step("laboratory", lab, "process");
  await step("laboratory", lab, "result", 94);
  assert.equal(
    (
      await api("laboratory", "orders/" + lab + "/step", {
        op: "verify",
        confirmed: true,
      })
    ).statusCode,
    409,
  );
  await step("doctor", lab, "verify");
  await step("doctor", lab, "publish");
  assert.equal(
    (await ok("doctor", "fhir/DiagnosticReport?patient=" + p)).total,
    1,
  );
  const rx = await order("Prescription");
  await step("pharmacy", rx, "verify");
  const quantity = async () =>
    (
      await admin.query(
        "select sum(quantity) n from stock where site='central'",
      )
    ).rows[0].n;
  const before = await quantity();
  const race = await Promise.all(
    [1, 2].map(() =>
      api("pharmacy", "orders/" + rx + "/step", {
        op: "dispense",
        confirmed: true,
      }),
    ),
  );
  assert.deepEqual(race.map((x) => x.statusCode).sort(), [200, 409]);
  assert.equal(await quantity(), before - 1);
  assert.equal(
    (await ok("doctor", "fhir/MedicationDispense?patient=" + p)).total,
    1,
  );
  await ok("doctor", "visits/" + visit + "/notes", {
    op: "sign",
    reviewed: true,
    revision: 0,
    fields: {
      subjective: "Training",
      objective: "Checked",
      assessment: "Confirmed",
      plan: "Follow-up",
    },
  });
  assert.equal((await api("platform", "worklist")).statusCode, 403);
  const bills = (await ok("billing", "worklist?q=" + p)).rows.filter(
    (x: any) => x.patient === p,
  );
  assert.equal(bills.length, 3);
  const payment = "invoices/" + bills[0].id + "/payment";
  const value = { amount: "0.01", reference: randomUUID() };
  await ok("billing", payment, value);
  assert.equal((await api("billing", payment, value)).statusCode, 409);
  assert.equal(
    (
      await api("billing", payment, {
        amount: "999999.99",
        reference: randomUUID(),
      })
    ).statusCode,
    409,
  );
  const remainder = ((bills[0].amount - 1) / 100).toFixed(2);
  await ok("billing", payment, { amount: remainder, reference: randomUUID() });
  assert.equal(
    (
      await admin.query(
        "select sum(amount) n from payment where site='central' and invoice=$1",
        [bills[0].id],
      )
    ).rows[0].n,
    bills[0].amount,
  );
  await ok("doctor", "appointments", {
    patient: p,
    starts:
      new Date(Date.now() + 95 * 86400000).toISOString().slice(0, 10) +
      "T09:00:00+05:30",
  });
});
