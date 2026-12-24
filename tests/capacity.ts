import "dotenv/config";
import { benchmarkSession } from "./signin.ts";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const origin = process.env.APP_ORIGIN!;
assert.equal(origin, "http://127.0.0.1:4430");
const endpoints = ["me", "staff", "report", "beds"];
const sessions: string[] = [];
const latencies = Object.fromEntries(endpoints.map((k) => [k, [] as number[]]));
const date = new Date(Date.now() + 19800000);
const day = (back: number) =>
  new Date(date.getTime() - back * 86400000).toISOString().slice(0, 10);
const sites = ["", "central", "heart", "community"];
let failures = 0;
try {
  for (const _ of sites) sessions.push(await benchmarkSession(origin));
  const start = performance.now();
  await Promise.all(
    sites.map(async (site, index) => {
      for (let n = 0; n < 40; n++) {
        const name = endpoints[(n + index) % 4];
        const path =
          name === "report"
            ? "report?from=" + day(6 + n) + "&to=" + day(0)
            : name === "staff"
              ? "staff?page=" + ((n % 2) + 1)
              : name;
        const began = performance.now();
        try {
          const response = await fetch(origin + "/api/" + path, {
            headers: { cookie: sessions[index], "x-hospital": site },
            signal: AbortSignal.timeout(20000),
          });
          const data = await response.json();
          if (!response.ok) throw Error("Unexpected status");
          if (name === "report") {
            assert.ok(data.units.length);
            if (site) assert.ok(data.units.every((u: any) => u.id === site));
          }
          latencies[name].push(performance.now() - began);
        } catch {
          failures++;
        }
      }
    }),
  );
  const elapsed = (performance.now() - start) / 1000;
  const table = [
    "# Mixed read test",
    "",
    new Date().toISOString() +
      ". Four separate authenticated sessions for the synthetic organization administrator, one per hospital plus the network. Each client completed 40 sequential HTTP reads while the others ran. The report changes date ranges on every request. Its site scope was checked on every response. Includes transfer, JSON decoding and server audit writes.",
    "",
    "|Route|Completed|Median ms|p95 ms|Maximum ms|",
    "|---|---:|---:|---:|---:|",
  ];
  for (const name of endpoints) {
    const t = latencies[name].sort((a, b) => a - b);
    table.push(
      "|" +
        name +
        "|" +
        t.length +
        "|" +
        [0.5, 0.95, 1]
          .map((q) => t[Math.ceil(q * t.length) - 1]?.toFixed(1) ?? "n/a")
          .join("|") +
        "|",
    );
  }
  table.push(
    "",
    failures +
      " failed requests. The timed portion took " +
      elapsed.toFixed(2) +
      " seconds. No WAN traffic, concurrent clinical writes, sustained throughput or availability target is represented. A four-session exercise cannot establish hospital capacity.",
    "",
  );
  writeFileSync("docs/mixed-load.md", table.join("\n"));
  console.log(table.join("\n"));
  assert.equal(failures, 0);
} finally {
  for (const cookie of sessions)
    await fetch(origin + "/api/logout", {
      method: "POST",
      headers: {
        cookie,
        origin,
        "x-caregraph": "1",
        "content-type": "application/json",
      },
      body: "{}",
    });
}
