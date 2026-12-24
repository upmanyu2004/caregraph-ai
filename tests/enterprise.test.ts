import { ok, admin, deny, req, person } from "./client.ts";
import test from "node:test";
import assert from "node:assert/strict";
test("E · approval, purchasing, receiving, issue, movement history and inter-site acceptance", async () => {
  const id = (
    await ok("inventory", "warehouse", {
      op: "Register",
      name: "Test gauze",
      lot: "G-101",
      threshold: 4,
      expires: "2037-01-01",
    })
  ).id;
  const order = (
    await ok("inventory", "supplies", { item: id, dept: 1, qty: 12 })
  ).id;
  const path = "supplies/" + order;
  await deny("inventory", path, { op: "Approve" });
  await deny("inventory", path, { op: "Issue" });
  await ok("hospital", path, { op: "Approve" });
  await ok("inventory", path, {
    op: "Purchase",
    supplier: "Synthetic supply",
    cost: "200.25",
  });
  const race = await Promise.all(
    [1, 2].map(() => req("inventory", path, { op: "Receive" })),
  );
  assert.deepEqual(race.map((x) => x.statusCode).sort(), [200, 409]);
  await ok("inventory", path, { op: "Issue" });
  const data = await ok("inventory", "supplies");
  assert.equal(data.lots.find((l: any) => l.id === id).quantity, 0);
  assert.deepEqual(
    data.moves.filter((m: any) => m.item === id).map((m: any) => m.delta),
    [-12, 12],
  );
  await ok("inventory", "warehouse", {
    op: "Adjust",
    item: id,
    qty: 3,
    reason: "Authorized demo",
  });
  const shipment = (
    await ok("inventory", "warehouse", {
      op: "Send",
      item: id,
      destination: "heart",
      qty: 2,
    })
  ).id;
  await deny("inventory", "warehouse", { op: "Accept", shipment });
  await ok("heartstore", "warehouse", { op: "Accept", shipment });
  await deny("heartstore", "warehouse", { op: "Accept", shipment });
  assert.equal(
    (await ok("heartstore", "lots")).find((l: any) => l.lot === "G-101")
      .quantity,
    2,
  );
});
test("coverage cannot cross patients, sandbox claim settlement enters ledger once", async () => {
  const c = (
    await ok("insurance", "insurance", {
      op: "Coverage",
      provider: "Demo Health",
      patient: 5,
      policy: "Test-5",
      expires: "2037-01-01",
    })
  ).id;
  const claim = {
    op: "Request",
    coverage: c,
    invoice: 22,
    amount: "52.03",
    support: "Demo documentation",
  };
  await deny("insurance", "insurance", { ...claim, invoice: 11 });
  const id = (await ok("insurance", "insurance", claim)).id,
    path = "insurance/" + id;
  await deny("insurance", path, { op: "Settle" });
  for (const op of ["Preauthorize", "Submit", "Approve", "Settle"])
    await ok("insurance", path, { op });
  await deny("insurance", path, { op: "Settle" });
  assert.equal(
    (await ok("insurance", path + "/fhir")).entry[0].resource.total.value,
    52.03,
  );
  assert.equal((await ok("billing", "ledger/22"))[0].amount, 5203);
});
test("onboarding, payroll, credential and conflicts on approved leave", async () => {
  const staff = (
    await ok("hr", "people", {
      kind: "Hire",
      name: "Training Person",
      job: "Nurse",
      dept: 2,
      shift: "Morning",
    })
  ).id;
  await ok("hr", "people", {
    kind: "Contract",
    staff,
    credential: "RN-TEST",
    salary: "50000",
    expires: "2035-01-01",
  });
  const request = {
    kind: "Leave",
    staff,
    starts: "2030-01-01",
    ends: "2030-01-04",
    detail: "Vacation",
  };
  const a = (await ok("hr", "people", request)).id,
    b = (
      await ok("hr", "people", { ...request, kind: "Shift", detail: "Evening" })
    ).id;
  await deny("hr", "people/" + a, { approve: true });
  await ok("hospital", "people/" + a, { approve: true });
  await deny("hospital", "people/" + b, { approve: true });
  assert.equal((await ok("hr", "people")).staff[0].salary, 5000000);
});
test("theatre conflict, rollback on failed reschedule, sign-off, radiology publication", async () => {
  const start = new Date(Date.now() + 864000000).toISOString().slice(0, 10);
  const x = {
    kind: "Surgery",
    service: "Demo procedure",
    indication: "Synthetic case",
    room: "Theatre 1",
    starts: start + "T08:00:00+05:30",
    minutes: 60,
    team: [21],
    encounter: 15,
  };
  const a = (await ok("surgeon", "procedures", x)).id;
  await deny("surgeon", "procedures", {
    ...x,
    starts: start + "T08:30:00+05:30",
    room: "Theatre 2",
  });
  const b = (
    await ok("surgeon", "procedures", {
      ...x,
      starts: start + "T09:00:00+05:30",
    })
  ).id;
  await deny("surgeon", "procedures/" + b, {
    ...x,
    op: "Schedule",
    confirmed: true,
  });
  assert.equal(
    (
      await admin.query(
        "select count(*) n from booking_lock where booking=$1",
        [b],
      )
    ).rows[0].n,
    16,
  );
  await ok("surgeon", "procedures/" + b, { op: "Cancel", confirmed: true });
  const recovery = (await ok("surgeon", "procedures")).beds[0].id;
  await ok("surgeon", "procedures/" + a, {
    op: "Prepare",
    confirmed: true,
    equipment: true,
    preop: true,
    recovery,
  });
  await deny("hospital", "beds/" + recovery, { state: "Available" });
  await ok("surgeon", "procedures/" + a, {
    op: "Document",
    confirmed: true,
    report: "Reviewed report",
    anesthesia: "Training record",
    postop: "Postop review",
  });
  await ok("surgeon", "procedures/" + a, { op: "Finalize", confirmed: true });
  assert.equal((await ok("surgeon", "fhir/Procedure?patient=3")).total, 1);
  const image = (
    await ok("doctor", "procedures", {
      kind: "Imaging",
      service: "CT",
      indication: "Synthetic study",
      encounter: 5,
    })
  ).id;
  await ok("radiology", "procedures/" + image, {
    op: "Schedule",
    confirmed: true,
    starts: x.starts,
    room: "CT",
    minutes: 30,
  });
  await ok("radiology", "procedures/" + image, {
    op: "Document",
    confirmed: true,
    uid: "urn:oid:1.2.3.4",
    report: "Synthetic radiologist report",
  });
  await ok("radiology", "procedures/" + image, {
    op: "Finalize",
    confirmed: true,
  });
  assert.equal(
    (await ok("doctor", "fhir/DiagnosticReport?patient=1")).entry[0].resource
      .conclusion,
    "Synthetic radiologist report",
  );
});
test("ED requires human triage, assigns one bed, orders a rapid test and admits", async () => {
  const p = await person("Emergency Sample"),
    x = {
      patient: p,
      arrival: "Ambulance",
      note: "Training case",
      triage: "Clinician category B",
    };
  await deny("emergency", "emergency", x);
  const id = (await ok("emergency", "emergency", { ...x, confirmed: true })).id;
  const bed = (await ok("emergency", "emergency")).beds.find(
    (x: any) => x.state === "Available",
  ).id;
  for (const op of ["Bed", "Rapid lab", "Admit"])
    await ok("emergency", "emergency/" + id, {
      op,
      bed,
      detail: "Staff verified",
      confirmed: true,
    });
  assert.equal((await ok("doctor", "chart/" + p)).admission.state, "Requested");
});
