import test from "node:test";
import assert from "node:assert/strict";
import { ok, deny, person, begin, admin } from "./client.ts";
test("two-person duplicate review preserves source records and is reversible", async () => {
  const p = await person("Lina Record"),
    candidate = await person("Leena Record");
  const v = await begin(candidate);
  const payload = {
    op: "sign",
    revision: 0,
    fields: {
      subjective: "History",
      objective: "Exam",
      assessment: "Recorded",
      plan: "Review",
    },
    reviewed: true,
  };
  await ok("doctor", "visits/" + v + "/notes", payload);
  const { id } = await ok("reception", "matches", {
    patient: p,
    candidate,
    reason: "Checked synthetic demographics",
  });
  const decision = {
    state: "Merged",
    reviewed: true,
    decision: "Identity reviewed",
  };
  await deny("specialist", "matches/" + id, decision);
  await deny("reception", "matches/" + id, decision);
  await ok("doctor", "matches/" + id, decision);
  assert.equal(
    (await ok("doctor", "chart/" + p)).records[0].patient,
    candidate,
  );
  await deny("reception", "walkins", { patient: candidate });
  await ok("doctor", "matches/" + id, { ...decision, state: "Reversed" });
  assert.equal((await ok("doctor", "chart/" + p)).records.length, 0);
});
test("specialty templates, calendar, scoped files, caregiver grant and revocation", async () => {
  const prompts = {
    subjective: "Presentation",
    objective: "Exam",
    assessment: "Problems",
    plan: "Follow-up",
  };
  await ok("doctor", "templates", { specialty: "Endocrinology", prompts });
  assert.deepEqual((await ok("doctor", "templates"))[0].prompts, prompts);
  assert.equal((await ok("specialist", "templates")).length, 0);
  const day = (await admin.query("select anchor from seed_info")).rows[0]
    .anchor;
  assert.ok((await ok("doctor", "calendar?mode=week&start=" + day)).length);
  await ok("doctor", "documents/1", {
    title: "Consult letter",
    body: "Fictional case",
  });
  await deny("doctor", "documents/1", { title: "Binary", body: "a\u0000b" });
  await deny("specialist", "documents/1");
  await deny("family", "documents/1");
  assert.equal(
    (await ok("patient", "documents/1")).files[0].body,
    "Fictional case",
  );
  assert.equal((await ok("family", "shared")).length, 0);
  const grant = { purpose: "Caregiver", recipient: "family", granted: true };
  await ok("patient", "consent", grant);
  assert.ok((await ok("family", "shared"))[0].records.length);
  await ok("patient", "consent", { ...grant, granted: false });
  assert.equal((await ok("family", "shared")).length, 0);
});
test("portal preference and authorized acknowledgement", async () => {
  const future =
    new Date(Date.now() + 52 * 86400000).toISOString().slice(0, 10) +
    "T11:00:00+05:30";
  await ok("patient", "preferences", {
    channel: "Sandbox SMS",
    reminders: true,
  });
  await ok("patient", "portal/book", { starts: future });
  const id = (await ok("patient", "inbox")).items[0].id;
  await deny("family", "inbox/" + id, { state: "Done" });
  await ok("patient", "inbox/" + id, { state: "Acknowledged" });
  assert.equal((await ok("patient", "inbox")).items[0].state, "Acknowledged");
});
