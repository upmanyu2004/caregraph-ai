import { admin } from "./client.ts";
import test from "node:test";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";

test("department rollups match the original report for every field across 16 access and filter cases", async () => {
  const c = await admin.connect();
  try {
    await c.query("begin");
    for (const [file, alias] of [
      ["002-reporting", "baseline"],
      ["029-report-aggregates", "candidate"],
    ]) {
      const src = readFileSync("infrastructure/sql/" + file + ".sql", "utf8")
        .split("grant execute")[0]
        .replace("function network_report(", "function pg_temp." + alias + "(");
      await c.query(src);
    }
    const unit = (
      await c.query(
        "select name from department where site='central' order by id limit 1",
      )
    ).rows[0].name;
    for (const [actor, site] of [
      ["organization", ""],
      ["organization", "heart"],
      ["hospital", "central"],
      ["doctor", "central"],
    ]) {
      const k = randomBytes(32).toString("hex");
      await c.query(
        "insert into login_session(key,actor,expires) values ($1,$2,now()+interval '1 minute')",
        [k, actor],
      );
      await c.query(
        "select set_config('cg.key',$1,true), set_config('cg.site',$2,true)",
        [k, site],
      );
      for (const [days, filter] of [
        [0, ""],
        [29, ""],
        [89, unit],
        [365, "No such department"],
      ]) {
        const result = (
          await c.query(
            "select pg_temp.baseline(current_date-$1::int,current_date,$2) old,pg_temp.candidate(current_date-$1::int,current_date,$2) fresh,network_report(current_date-$1::int,current_date,$2) installed",
            [days, filter],
          )
        ).rows[0];
        assert.deepEqual(result.fresh, result.old);
        assert.deepEqual(result.installed, result.old);
        if (filter === "" && actor !== "doctor")
          assert.ok(result.fresh.units.length > 0);
        if (actor === "doctor" || filter === "No such department")
          assert.equal(result.fresh.units.length, 0);
        if (site)
          assert.ok(result.fresh.units.every((u: any) => u.id === site));
      }
    }
  } finally {
    await c.query("rollback");
    c.release();
  }
});

test("report refresh rechecks authorization, live audit events and concurrent commits", async () => {
  const reader = await admin.connect(),
    first = await admin.connect(),
    second = await admin.connect();
  const k = randomBytes(32).toString("hex");
  const view = async (prior?: string) =>
    (
      await reader.query(
        "select * from read_network_report(current_date-6,current_date,'',$1)",
        [prior || null],
      )
    ).rows[0];
  try {
    await reader.query("begin");
    await reader.query(
      "insert into login_session(key,actor,expires) values ($1,'organization',now()+interval '1 minute')",
      [k],
    );
    await reader.query(
      "select set_config('cg.key',$1,true),set_config('cg.site','',true)",
      [k],
    );
    const a = await view();
    assert.ok(a.payload.units.length);
    await reader.query(
      "insert into audit(site,actor,action,decision) values('central','organization','Report test','Allowed')",
    );
    const b = await view(a.revision);
    assert.equal(b.payload, null);
    assert.equal(b.events, a.events + 1);
    await first.query("begin");
    await second.query("begin");
    await first.query(
      "update staff set shift=shift where site='central' and id=1",
    );
    await second.query(
      "update staff set shift=shift where site='heart' and id=1",
    );
    await second.query("commit");
    const changed = await view(a.revision);
    assert.ok(changed.payload);
    await first.query("commit");
    const late = await view(changed.revision);
    assert.ok(late.payload);
    await reader.query("select set_config('cg.site','heart',true)");
    const scoped = await view(late.revision);
    assert.ok(scoped.payload.units.every((x: any) => x.id === "heart"));
    await reader.query(
      "update account set enabled=false where id='organization'",
    );
    await assert.rejects(view(scoped.revision), { code: "42501" });
  } finally {
    for (const c of [reader, first, second]) {
      await c.query("rollback");
      c.release();
    }
  }
});
