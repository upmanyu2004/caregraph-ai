import "dotenv/config";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
assert.equal(process.env.DB_HOST, "127.0.0.1");
assert.match(process.env.CAREGRAPH_TEST_DB ?? "", /^cg_test_[0-9a-f]{16}$/);
process.env.NODE_ENV = "test";
const { createApp } = await import("../apps/api/main.ts");
const { pool } = await import("../apps/api/core.ts");
const app = await createApp();
const origin = await app.listen({ port: 0, host: "127.0.0.1" });
process.env.APP_ORIGIN = origin;
const date = (offset: number) =>
  new Date(Date.now() + 19800000 - offset * 86400000)
    .toISOString()
    .slice(0, 10);
const metrics: Record<string, number[]> = {
  me: [],
  staff: [],
  report: [],
  beds: [],
  observation: [],
};
async function session(id: string, site = "central") {
  const headers = {
    "x-hospital": site,
    "x-caregraph": "1",
    "content-type": "application/json",
    origin,
  };
  const r = await fetch(origin + "/api/login", {
    method: "POST",
    headers,
    body: JSON.stringify({ id }),
  });
  assert.equal(r.status, 200);
  const cookie = r.headers.get("set-cookie")!.split(";")[0];
  await r.text();
  return async (path: string, body?: object, metric?: string) => {
    const start = performance.now();
    const result = await fetch(origin + "/api/" + path, {
      headers: { ...headers, cookie },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    const data = await result.json();
    assert.equal(result.status, 200, path + " " + result.status);
    if (metric) metrics[metric].push(performance.now() - start);
    return data;
  };
}
try {
  const front = await session("reception"),
    doctor = await session("doctor");
  const p = await front("patients", {
    name: "Load Exercise",
    gender: "female",
    doctor: 1,
    phone: "0000000001",
    dob: "1989-01-10",
    emergency: "",
  });
  const visit = await doctor(
    "appointments/" + (await front("walkins", { patient: p.id })).id,
    { op: "start" },
  );
  const sites = ["", "central", "community", "heart"],
    calls = await Promise.all(sites.map((s) => session("organization", s)));
  const start = performance.now(),
    ids = new Set<string>();
  async function timed(i: number, fn: (n: number) => Promise<void>) {
    for (let n = 0; n < 60; n++) {
      const delay = start + 1000 * n + i * 11 - performance.now();
      if (delay > 0) await pause(delay);
      await fn(n);
    }
  }
  await Promise.all([
    ...calls.map((call, i) =>
      timed(i, async (n) => {
        const k = ["me", "staff", "report", "beds"][(n + i) % 4];
        const r = await call(
          k === "report" ? "report?from=" + date(5 + n) + "&to=" + date(0) : k,
          undefined,
          k,
        );
        if (k === "report")
          assert.ok(
            sites[i]
              ? r.units.length > 0 &&
                  r.units.every((u: any) => u.id === sites[i])
              : [...new Set(r.units.map((u: any) => u.id))].sort().join(",") ===
                  "central,community,heart",
          );
      }),
    ),
    timed(4, async (n) => {
      const o = await doctor(
        "visits/" + visit.id + "/observations",
        { metric: "Heart rate", value: 70 + (n % 4) },
        "observation",
      );
      assert.equal(o.subject.reference, "Patient/central-" + p.id);
      ids.add(o.id);
    }),
  ]);
  const elapsed = (performance.now() - start) / 1000;
  const stored = (await doctor("chart/" + p.id)).records.filter((r: any) =>
    ids.has(r.id),
  );
  assert.equal(ids.size, 60);
  assert.equal(stored.length, 60);
  const output = [
    "# Concurrent reads and chart writes",
    "",
    new Date().toISOString() +
      " · Fresh synthetic database on Docker PostgreSQL, local API running in Node on the host. Five authenticated sessions, four reading and one writing, each scheduled once per second for 60 rounds. Timed duration " +
      elapsed.toFixed(2) +
      " seconds. Includes HTTP transfer, JSON decoding and database audit writes.",
    "",
    "|Route|Count|Median ms|p95 ms|Maximum ms|",
    "|---|---:|---:|---:|---:|",
  ];
  for (const [k, values] of Object.entries(metrics)) {
    values.sort((a, b) => a - b);
    assert.equal(values.length, 60);
    output.push(
      "|" +
        k +
        "|60|" +
        [29, 56, 59].map((i) => values[i].toFixed(1)).join("|") +
        "|",
    );
  }
  output.push(
    "",
    "All 300 timed operations completed. The hospital filter was checked on each report. All 60 distinct measurements were read back from the assigned chart. The disposable database is removed on exit. This run excludes a wide-area network, federation time, exchange and model load. It is a one-minute functional exercise at a modest request rate. It does not establish clinical capacity.",
    "",
  );
  writeFileSync("docs/writes.md", output.join("\n"));
  console.log(output.join("\n"));
} finally {
  await app.close();
  await pool.end();
}
