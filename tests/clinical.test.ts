import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connect, transaction } from "../packages/config/db.ts";
import { digest } from "../packages/auth/index.ts";
import { observation, transactionBundle } from "../packages/fhir/index.ts";
process.env.NODE_ENV = "test";
const { createApp } = await import("../apps/api/main.ts");
const { pool } = await import("../apps/api/core.ts");
const admin = connect(true);
const server = await createApp();
const keys: Record<string, string> = {};
async function api(
  role: string,
  path: string,
  body?: object,
  site = "central",
) {
  return server.inject({
    method: body ? "POST" : "GET",
    url: "/api/" + path,
    headers: {
      origin: process.env.APP_ORIGIN,
      "x-caregraph": "1",
      "x-hospital": site,
    },
    cookies: { cg: keys[role] || "" },
    payload: body,
  });
}
let patient = 0;
const name = "Fixture " + randomUUID();
before(async () => {
  for (const role of [
    "reception",
    "doctor",
    "specialist",
    "platform",
    "patient",
  ]) {
    const r = await api(role, "login", {
      id: role,
      password: process.env.DEMO_PASSWORD,
    });
    assert.equal(r.statusCode, 200, r.body);
    keys[role] = r.cookies[0].value;
  }
});
after(async () => {
  await transaction(admin, async (db) => {
    const params = [patient, name];
    await db.query("delete from login_session where key=any($1)", [
      Object.values(keys).map(digest),
    ]);
    if (
      patient &&
      (
        await db.query(
          "select 1 from patient where site='central' and id=$1 and name=$2",
          params,
        )
      ).rowCount
    ) {
      await db.query(
        "delete from invoice where site='central' and encounter in(select id from encounter where site='central' and patient=$1)",
        [patient],
      );
      for (const t of ["publication", "resource", "encounter", "appointment"])
        await db.query(
          "delete from " + t + " where site='central' and patient=$1",
          [patient],
        );
      await db.query(
        "delete from patient where site='central' and id=$1 and name=$2",
        params,
      );
    }
  });
  await server.close();
  await pool.end();
  await admin.end();
});
test("FHIR boundary verifies relationship, hospital and units", async () => {
  const path = "fhir/Observation?patient=1";
  for (const role of ["reception", "platform", "patient"])
    assert.equal((await api(role, path)).statusCode, 403);
  assert.equal((await api("doctor", path, undefined, "heart")).statusCode, 403);
  assert.equal((await api("specialist", path)).statusCode, 404);
  const bundle = (await api("doctor", path)).json();
  assert.ok(bundle.total >= 10);
  const obs = bundle.entry[0].resource;
  assert.ok(observation.safeParse(obs).success);
  assert.ok(
    !observation.safeParse({
      ...obs,
      valueQuantity: { ...obs.valueQuantity, code: "invalid" },
    }).success,
  );
  assert.throws(() =>
    transactionBundle(
      { site: "other", id: 1 },
      { site: "central", patient: 1 },
      obs,
    ),
  );
});
test("portal binds patient to session, no arbitrary booking or availability access", async () => {
  const portal = await api("patient", "portal?patient=2");
  assert.equal(portal.statusCode, 200, portal.body.slice(0, 100));
  assert.equal(portal.json().person.id, 1);
  assert.equal(
    (
      await api("patient", "portal/book", {
        patient: 2,
        starts: "2027-10-01T10:00:00+05:30",
      })
    ).statusCode,
    400,
  );
  assert.equal(
    (await api("patient", "availability?patient=2&date=2027-10-01")).statusCode,
    404,
  );
  assert.equal(
    (await api("patient", "availability?patient=1&date=2027-10-01")).statusCode,
    200,
  );
  assert.equal((await api("doctor", "portal")).statusCode, 403);
});
test("registration, duplicate hold, concurrent booking, consultation, versioning and invoice", async () => {
  const data = {
    name,
    gender: "unknown",
    dob: "1990-04-12",
    doctor: 1,
    phone: "0000000000",
    emergency: "",
  };
  const created = await api("reception", "patients", data);
  assert.equal(created.statusCode, 200, created.body);
  patient = created.json().id;
  assert.equal((await api("reception", "patients", data)).statusCode, 409);
  const starts =
    new Date(Date.now() + 70 * 86400000).toISOString().slice(0, 10) +
    "T15:30:00+05:30";
  const race = await Promise.all(
    [1, 2].map(() => api("reception", "appointments", { patient, starts })),
  );
  assert.deepEqual(race.map((x) => x.statusCode).sort(), [200, 409]);
  const booked = race.find((x) => x.statusCode === 200)!.json();
  assert.equal(
    (await api("reception", "appointments/" + booked.id, { op: "cancel" }))
      .statusCode,
    200,
  );
  const walk = await api("reception", "walkins", { patient });
  assert.equal(walk.statusCode, 200, walk.body);
  const a = "appointments/" + walk.json().id;
  assert.equal((await api("reception", a, { op: "start" })).statusCode, 403);
  const result = await api("doctor", a, { op: "start" });
  assert.equal(result.statusCode, 200, result.body);
  const visit = result.json().id,
    url = "visits/" + visit;
  const obs = await api("doctor", url + "/observations", {
    metric: "Heart rate",
    value: 75,
  });
  assert.equal(obs.statusCode, 200, obs.body);
  const item = await api("doctor", url + "/history", {
    kind: "CarePlan",
    detail: "Synthetic case review",
    onset: "2025-01-01",
  });
  assert.equal(item.statusCode, 200, item.body);
  const draft = {
    op: "draft",
    revision: 0,
    reviewed: false,
    fields: {
      subjective: "Synthetic history",
      objective: "Visit documented",
      assessment: "Reviewed",
      plan: "Return visit",
    },
  };
  const notes = url + "/notes";
  const written = await api("doctor", notes, draft);
  assert.equal(written.statusCode, 200, written.body);
  assert.equal((await api("doctor", notes, draft)).statusCode, 409);
  const search = "fhir/DocumentReference?patient=" + patient;
  assert.equal((await api("doctor", search)).json().total, 0);
  assert.equal(
    (await api("doctor", notes, { ...draft, op: "sign", revision: 1 }))
      .statusCode,
    400,
  );
  const signed = await api("doctor", notes, {
    ...draft,
    op: "sign",
    revision: 1,
    reviewed: true,
  });
  assert.equal(signed.statusCode, 200, signed.body);
  assert.equal(
    (
      await api("doctor", notes, {
        ...draft,
        op: "amend",
        revision: 2,
        reviewed: true,
      })
    ).statusCode,
    200,
  );
  assert.equal(
    (await api("doctor", search)).json().entry[0].resource.docStatus,
    "amended",
  );
  assert.equal((await api("specialist", "chart/" + patient)).statusCode, 404);
  const chart = (await api("doctor", "chart/" + patient)).json();
  assert.equal(chart.records.length, 5);
  assert.equal(chart.encounters[0].id, visit);
  assert.ok(chart.encounters[0].ended);
  assert.equal(
    (
      await admin.query(
        "select * from invoice where site='central' and encounter=$1",
        [visit],
      )
    ).rowCount,
    1,
  );
  assert.equal(
    (
      await admin.query(
        "select * from publication where site='central' and patient=$1",
        [patient],
      )
    ).rowCount,
    3,
  );
});
