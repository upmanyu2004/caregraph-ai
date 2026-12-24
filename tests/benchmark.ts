import "dotenv/config";
import { writeFileSync } from "node:fs";
import { day } from "../apps/web/data.tsx";
const base = process.env.APP_ORIGIN + "/api/";
const origin = process.env.APP_ORIGIN!;
import { benchmarkSession } from "./signin.ts";
const cookie = await benchmarkSession(origin);
let md =
  "# Local read benchmark\n\nMeasured " +
  new Date().toISOString() +
  " with Node " +
  process.version +
  " against a loopback API, Docker PostgreSQL and synthetic fixtures. Two concurrent clients share a session. Five warmups then 40 full HTTP reads per route, including response transfer and audit insert. Percentiles use nearest rank. This small run excludes WAN, TLS, browser rendering, writes under contention and long-term saturation.\n\n|Endpoint|p50 ms|p95 ms|Maximum ms|p95 below 500 ms|\n|---|---:|---:|---:|---|\n";
for (const path of [
  "me",
  "staff?page=1",
  "report?from=" + day(-29) + "&to=" + day(),
  "beds",
]) {
  const call = async () => {
    const start = performance.now(),
      r = await fetch(base + path, { headers: { cookie } });
    await r.arrayBuffer();
    if (!r.ok) throw Error(path + " failed");
    return performance.now() - start;
  };
  for (let i = 0; i < 5; i++) await call();
  const samples: number[] = [];
  await Promise.all(
    [0, 1].map(async () => {
      for (let i = 0; i < 20; i++) samples.push(await call());
    }),
  );
  samples.sort((a, b) => a - b);
  md +=
    "|" +
    path +
    "|" +
    [19, 37, 39].map((i) => samples[i].toFixed(1)).join("|") +
    "|" +
    (samples[37] < 500 ? "Yes" : "No") +
    "|\n";
}
await fetch(base + "logout", {
  method: "POST",
  headers: {
    cookie,
    origin,
    "x-caregraph": "1",
    "content-type": "application/json",
  },
  body: "{}",
});
console.log(md);
writeFileSync("docs/benchmark.md", md);
