import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { connect, transaction } from "../packages/config/db.ts";
import { digest } from "../packages/auth/index.ts";
process.env.NODE_ENV = "test";
const { createApp } = await import("../apps/api/main.ts");
const { pool } = await import("../apps/api/core.ts");
const admin = connect(true);
const server = await createApp();
async function request(path: string, key = "", site = "", body?: object) {
  return server.inject({
    method: body ? "POST" : "GET",
    url: "/api/" + path,
    headers: {
      origin: process.env.APP_ORIGIN,
      "x-caregraph": "1",
      "x-hospital": site,
    },
    cookies: { cg: key },
    payload: body,
  });
}
async function login(id: string) {
  const res = await request("login", "", "", {
    id,
    password: process.env.DEMO_PASSWORD,
  });
  assert.equal(res.statusCode, 200, res.body);
  return res.cookies[0].value;
}
let org: string, local: string, platform: string;
before(async () => {
  org = await login("organization");
  local = await login("hospital");
  platform = await login("platform");
});
after(async () => {
  await admin.query("delete from login_session where key=any($1)", [
    [org, local, platform].filter(Boolean).map(digest),
  ]);
  await server.close();
  await admin.end();
  await pool.end();
});
test("relational fixture minima and matching memberships", async () => {
  for (const [t, n] of Object.entries({
    hospital: 3,
    department: 15,
    patient: 1000,
    staff: 150,
    encounter: 5000,
    appointment: 2000,
    resource: 10000,
    bed: 300,
    orders: 1000,
    claim: 200,
    stock: 300,
    referral: 100,
  })) {
    assert.ok(
      (await admin.query("select count(*) n from " + t)).rows[0].n >= n,
      t,
    );
  }
  for (const [t, f, n] of [
    ["orders", "kind='Prescription'", 500],
    ["orders", "kind='Laboratory'", 500],
    ["staff", "job='Doctor'", 50],
    ["staff", "job='Nurse'", 100],
  ] as const)
    assert.ok(
      (await admin.query("select count(*) n from " + t + " where " + f)).rows[0]
        .n >= n,
    );
});
test("authentication, CSRF, logout and expiry", async () => {
  assert.equal((await request("me")).statusCode, 401);
  assert.equal(
    (
      await server.inject({
        method: "POST",
        url: "/api/login",
        payload: { id: "doctor" },
      })
    ).statusCode,
    403,
  );
  assert.equal(
    (await request("login", "", "", { id: "doctor", password: "invalid" }))
      .statusCode,
    401,
  );
  const key = await login("doctor");
  assert.equal((await request("logout", key, "", {})).statusCode, 200);
  assert.equal((await request("me", key)).statusCode, 401);
  const expired = await login("doctor");
  await admin.query("update login_session set expires=now() where key=$1", [
    digest(expired),
  ]);
  assert.equal((await request("me", expired)).statusCode, 401);
  await admin.query("delete from login_session where key=$1", [
    digest(expired),
  ]);
});
test("non-owner cannot read outside grant or access charts as administrator", async () => {
  await transaction(pool, async (db) => {
    assert.equal((await db.query("select * from hospital")).rowCount, 0);
    await db.query("select set_config('cg.key',$1,true)", [digest(local)]);
    assert.equal((await db.query("select * from hospital")).rowCount, 1);
    assert.equal(
      (await db.query("select * from staff where site='heart'")).rowCount,
      0,
    );
    assert.equal((await db.query("select * from patient")).rowCount, 0);
    await db.query("select set_config('cg.key',$1,true)", [digest(platform)]);
    assert.equal((await db.query("select * from resource")).rowCount, 0);
  });
  await assert.rejects(
    transaction(admin, async (db) => {
      await db.query("insert into organization values('org2','Second')");
      await db.query(
        "insert into hospital values('other','org2','Other','City','Clinic','INR',100)",
      );
      await db.query(
        "insert into membership values('org2','organization','other')",
      );
    }),
    { code: "23503" },
  );
  assert.equal((await request("staff", local, "heart")).statusCode, 403);
  assert.equal((await request("staff", org, "other")).statusCode, 403);
  assert.equal((await request("access", platform)).statusCode, 403);
  assert.ok((await request("audit?q=Denied", org)).json().total > 0);
});
test("report reconciles encounters, cash, beds, filters, export and directory pages", async () => {
  const range = "?from=2026-01-01&to=2026-12-31";
  const date = (await admin.query("select anchor from seed_info")).rows[0]
    .anchor;
  const query =
    "?from=" +
    new Date(Date.parse(date) - 150 * 86400000).toISOString().slice(0, 10) +
    "&to=" +
    date;
  const res = await request("report" + query, org);
  assert.equal(res.statusCode, 200, res.body.slice(0, 100));
  const data = res.json();
  assert.equal(data.units.length, 15);
  const tally = (f: string) =>
    data.units.reduce((n: number, v: any) => n + v[f], 0);
  assert.equal(tally("beds"), 300);
  for (const [field, sql] of [
    ["visits", "count(*) from encounter where started"],
    ["revenue", "sum(amount) from payment where paid"],
  ]) {
    const expected = (
      await admin.query(
        "select " + sql + "::date between $1::date-150 and $1::date",
        [date],
      )
    ).rows[0];
    assert.equal(tally(field), Object.values(expected)[0]);
  }
  assert.equal(data.trend.length, 151);
  assert.equal(
    (
      await request("report" + range + "&department=Cardiology", org, "heart")
    ).json().units.length,
    1,
  );
  assert.equal(
    (await request("report.csv" + query, org)).body.split("\r\n").length,
    16,
  );
  const a = (await request("staff", local)).json(),
    b = (await request("staff?page=2", local)).json();
  assert.equal(a.rows.length, 12);
  assert.notEqual(a.rows[0].id, b.rows[0].id);
  assert.equal((await request("staff?q=zzzzz", org)).json().total, 0);
  assert.equal((await request("report?from=bad", org)).statusCode, 400);
});
test("organization session revocation is immediate", async () => {
  const key = await login("specialist");
  assert.equal(
    (await request("access/specialist", org, "", { op: "revoke" })).statusCode,
    200,
  );
  assert.equal((await request("me", key)).statusCode, 401);
  assert.equal(
    (await request("access/organization", org, "", { op: "disable" }))
      .statusCode,
    403,
  );
});
