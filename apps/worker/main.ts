import "dotenv/config";
import pg from "pg";
import { createServer } from "node:http";
import nodemailer from "nodemailer";
import {
  Probes,
  allowedChannels,
  fhirReady,
} from "../../packages/config/probes.ts";
import { managed } from "../../packages/config/managed.ts";
managed("worker");
import { transaction } from "../../packages/config/db.ts";
import { transactionBundle } from "../../packages/fhir/index.ts";
const pool = new pg.Pool({
  user: "caregraph_worker",
  password: secret("WORKER_PASSWORD") || process.env.WORKER_PASSWORD,
  ssl: process.env.CG_DB_CA_FILE
    ? { ca: secret("CG_DB_CA"), rejectUnauthorized: true }
    : undefined,
  host: process.env.DB_HOST || "db",
  database: "caregraph",
  max: 1,
  connectionTimeoutMillis: 5000,
  port: 5432,
});
import { dispatch } from "./outbound.ts";
import { endpoint, secret } from "../../packages/config/services.ts";
const base = process.env.CG_FHIR_URL
  ? endpoint("CG_FHIR")
  : "http://fhir:8080/fhir";
function auth(): Record<string, string> {
  const key = secret("CG_FHIR_TOKEN");
  return key ? { authorization: "Bearer " + key } : {};
}
const sites = (process.env.SITES || "central,heart,community").split(",");
async function deliver(site: string) {
  return transaction(pool, async (db) => {
    const job = (await db.query("select * from publish_batch($1)", [site]))
      .rows[0];
    if (!job) return false;
    let ok = false;
    try {
      const body = transactionBundle(job.person, job.visit, job.payload);
      const response = await fetch(base, {
        method: "POST",
        headers: {
          "content-type": "application/fhir+json",
          ...auth(),
          accept: "application/fhir+json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
        redirect: "error",
      });
      const result = (await response.json()) as any;
      ok =
        response.ok &&
        result.type === "transaction-response" &&
        result.entry?.length === 3 &&
        result.entry.every((x: any) => /^2/.test(x.response.status));
      if (ok) {
        const read = await fetch(
          base + "/" + job.payload.resourceType + "/" + job.payload.id,
          {
            headers: { ...auth(), accept: "application/fhir+json" },
            signal: AbortSignal.timeout(30000),
            redirect: "error",
          },
        );
        const saved = (await read.json()) as any;
        ok =
          read.ok &&
          saved.id === job.payload.id &&
          saved.subject?.reference === job.payload.subject.reference;
      } else
        console.error(
          JSON.stringify({
            job: job.job,
            status: response.status,
            code: result.issue?.[0]?.code,
          }),
        );
    } catch (e: any) {
      ok = false;
      console.error(JSON.stringify({ job: job.job, error: e.name }));
    }
    await db.query("select publish_result($1,$2,$3)", [site, job.job, ok]);
    console.log(JSON.stringify({ site, job: job.job, ok }));
    return true;
  });
}
const local =
  process.env.CG_PROFILE === "private" && process.env.CG_PROBES === "true";
const probes = new Probes();
let heartbeat = 0;
let draining = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    draining = true;
    probes.stop();
  });
const monitor = createServer((req, res) => {
  const ready =
    !draining &&
    req.url === "/health" &&
    Date.now() - heartbeat < 125000 &&
    probes.state.mail?.ready === true &&
    probes.state.fhir?.ready === true;
  res.writeHead(ready ? 200 : 503, { "content-type": "application/json" });
  res.end(JSON.stringify({ ready }));
});
if (local) {
  probes.add("fhir", fhirReady, 10000);
  probes.add(
    "mail",
    async () =>
      nodemailer
        .createTransport({
          host: "mail",
          port: 1025,
          ignoreTLS: true,
          connectionTimeout: 3000,
          greetingTimeout: 3000,
          socketTimeout: 4000,
        })
        .verify(),
    20000,
  );
  monitor.listen(8081, "0.0.0.0");
}
do {
  let busy = false;
  try {
    const exchange = !local || probes.state.fhir.ready;
    const channels = local
      ? allowedChannels(exchange, probes.state.mail.ready)
      : undefined;
    for (const s of sites) {
      if (draining) break;
      if (await dispatch(pool, s, channels)) busy = true;
      if (!draining && exchange && (await deliver(s))) busy = true;
    }
    if (local && !exchange && !channels?.length) await pool.query("select 1");
    heartbeat = Date.now();
  } catch {
    console.error("Delivery unavailable");
  }
  if (!draining && !busy)
    await new Promise((r) => setTimeout(r, local ? 2000 : 5000));
} while (!draining && !process.env.ONCE);
probes.stop();
if (local) monitor.close();
await pool.end();
