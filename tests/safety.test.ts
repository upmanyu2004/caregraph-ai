import test from "node:test";
import assert from "node:assert/strict";
import { admin, ok, deny, req } from "./client.ts";
const emergency = {
  patient: 2,
  reason: "Emergency simulation exercise",
  confirmed: true,
};
test("emergency window stays read-only and same-session, ends on audit decision or timeout", async () => {
  await deny("doctor", "chart/2");
  await deny("doctor", "safety", { ...emergency, patient: 1 });
  await deny("doctor", "safety", { ...emergency, reason: "short" });
  await deny("doctor", "safety", emergency, "heart");
  await deny("nurse", "safety", emergency);
  const { id } = await ok("doctor", "safety", emergency);
  const path = "safety/" + id;
  await deny("doctor", "safety", emergency);
  await deny("surgeon", path);
  await deny("auditor", path);
  await deny("primary", path);
  const result = await ok("doctor", path);
  assert.equal(result.patient, 2);
  assert.ok(result.remaining <= 600);
  assert.equal(result.phone, undefined);
  await deny("doctor", "chart/2");
  await deny("doctor", "assistant/2", { mode: "Summary" });
  assert.ok(
    (await ok("auditor", "safety")).tickets.some((x: any) => x.id === id),
  );
  const review = {
    resolution: "Reviewed",
    detail: "Confirmed emergency training",
    confirmed: true,
  };
  await deny("doctor", path, review);
  await ok("auditor", path, review);
  await deny("auditor", path, review);
  await deny("doctor", path);
  const next = (await ok("doctor", "safety", emergency)).id;
  await admin.query(
    "update access_ticket set expires=now() where site='central' and id=$1",
    [next],
  );
  await deny("doctor", "safety/" + next);
  assert.equal(
    (
      await admin.query(
        "select count(*) from audit where action='Emergency summary read' and decision='Allowed' and target=$1",
        [String(id)],
      )
    ).rows[0].count,
    1,
  );
});
test("origin, body size, security headers and scoped request counters", async () => {
  const res = await req("doctor", "safety", emergency, "central", {
    origin: "https://example.invalid",
  });
  assert.equal(res.statusCode, 403);
  assert.equal(
    (await req("doctor", "safety", { reason: "Z".repeat(135000) })).statusCode,
    413,
  );
  const r = await req("doctor", "chart/1");
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers["cache-control"], "no-store");
  assert.match(
    String(r.headers["content-security-policy"]),
    /frame-ancestors 'none'/,
  );
  await deny("hospital", "monitor");
  const metrics = await ok("engineer", "monitor");
  assert.ok(
    metrics.data.some(
      (x: any) => x.name === "GET /api/chart/:id" && x.requests > 0,
    ),
  );
  assert.ok(!JSON.stringify(metrics).includes(emergency.reason));
  assert.ok(
    !(await ok("engineer", "monitor", undefined, "heart")).data.some(
      (x: any) => x.site !== "heart",
    ),
  );
});
