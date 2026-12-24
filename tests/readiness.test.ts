import { test } from "node:test";
import assert from "node:assert/strict";
import { admin } from "./client.ts";
import { allowedChannels, Probes } from "../packages/config/probes.ts";
import { setTimeout as wait } from "node:timers/promises";
test("cold services preserve attempts while ready channels continue independently", async () => {
  const c = await admin.connect();
  try {
    await c.query("begin");
    const id = (
      await c.query(
        "insert into delivery_job(site,channel,source_id) values('central','Claim',-100) returning id",
      )
    ).rows[0].id;
    assert.deepEqual(allowedChannels(false, false), []);
    assert.deepEqual(allowedChannels(true, false), ["Claim"]);
    await c.query("select * from lease_delivery('central',$1::text[])", [
      allowedChannels(false, true),
    ]);
    const pending = (
      await c.query(
        "select status,attempts,lease from delivery_job where id=$1",
        [id],
      )
    ).rows[0];
    assert.deepEqual(pending, { status: "Queued", attempts: 0, lease: null });
    await c.query("select * from lease_delivery('central',$1::text[])", [
      allowedChannels(true, false),
    ]);
    assert.equal(
      (await c.query("select status from delivery_job where id=$1", [id]))
        .rows[0].status,
      "Cancelled",
    );
  } finally {
    await c.query("rollback");
    c.release();
  }
});
test("probe starts closed, detects loss, recovers and stops polling", async () => {
  const p = new Probes();
  let count = 0;
  try {
    p.add("test", async () => ++count !== 2, 30);
    assert.equal(p.state.test.ready, false);
    await wait(5);
    assert.equal(p.state.test.ready, true);
    const first = p.state.test.firstMs;
    await wait(50);
    assert.equal(p.state.test.ready, false);
    for (let i = 0; i < 60 && !p.state.test.ready; i++) await wait(60);
    assert.equal(p.state.test.ready, true);
    assert.equal(p.state.test.firstMs, first);
  } finally {
    p.stop();
  }
  const n = count;
  await wait(80);
  assert.equal(n, count);
});
