import type { FastifyInstance, FastifyRequest } from "fastify";
import { probes } from "./readiness.ts";
import { secret } from "../../packages/config/services.ts";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { route, fail, log, pool } from "./core.ts";
import { exec } from "./enterprise.ts";
import { key, keyOf } from "./continuity.ts";

// Bounded labels come from registered routes and resolved memberships only.
type Counters = {
  requests: number;
  errors: number;
  denied: number;
  slow: number;
  ms: number;
};
const context = new WeakMap<FastifyRequest, { org: string; site: string }>();
export function track(req: FastifyRequest, org: string, site: string) {
  context.set(req, { org, site });
}
export function safety(app: FastifyInstance) {
  const stats = new Map<string, Map<string, Counters>>();
  const started = new Date();
  app.get("/api/metrics", async (req, reply) => {
    const raw = secret("CG_METRICS");
    const expected = Buffer.from("Bearer " + raw),
      actual = Buffer.from(req.headers.authorization || "");
    if (
      !raw ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      fail(403, "Monitoring credential required.");
    const counts = { requests: 0, errors: 0, denied: 0, slow: 0, ms: 0 };
    for (const scope of stats.values())
      for (const x of scope.values())
        for (const k of Object.keys(counts) as (keyof Counters)[])
          counts[k] += x[k];
    const out = Object.entries(counts).map(
      ([k, v]) => "caregraph_http_" + k + "_total " + v,
    );
    for (const [name, s] of Object.entries(probes.state)) {
      out.push(
        'caregraph_service_ready{service="' + name + '"} ' + Number(s.ready),
        'caregraph_service_first_ready_seconds{service="' +
          name +
          '"} ' +
          (s.firstMs ?? -1000) / 1000,
      );
    }
    out.push(
      "caregraph_db_waiters " + pool.waitingCount,
      "caregraph_process_uptime_seconds " + Math.floor(process.uptime()),
    );
    return reply.type("text/plain; version=0.0.4").send(out.join("\n") + "\n");
  });
  app.addHook("onResponse", async (req, res) => {
    const ctx = context.get(req);
    if (!ctx) return;
    const k = JSON.stringify([ctx.org, ctx.site]);
    const metrics = stats.get(k) || new Map<string, Counters>();
    const label = req.method + " " + req.routeOptions.url;
    const x = metrics.get(label) || {
      requests: 0,
      errors: 0,
      denied: 0,
      slow: 0,
      ms: 0,
    };
    x.requests++;
    x.ms += res.elapsedTime;
    if (res.elapsedTime >= 500) x.slow++;
    if (res.statusCode === 403) x.denied++;
    if (res.statusCode >= 500) x.errors++;
    metrics.set(label, x);
    stats.set(k, metrics);
  });
  route(
    app,
    "GET",
    "monitor",
    "integration",
    "Service metrics",
    async ({ user, site, sites, db }) => {
      const data = [];
      for (const h of site ? [site] : sites) {
        for (const [name, x] of stats.get(JSON.stringify([user.org, h])) || [])
          data.push({
            site: h,
            name,
            ...x,
            average: Math.round(x.ms / x.requests),
          });
      }
      return {
        started,
        services: probes.state,
        deliveries: (
          await db.query(
            "select site,id,channel,created,attempts,status from delivery_job order by created desc limit 300",
          )
        ).rows,
        data,
        pool: {
          size: pool.totalCount,
          idle: pool.idleCount,
          waiting: pool.waitingCount,
        },
      };
    },
  );
  route(app, "GET", "safety", "safety", "Emergency access log", async (c) => ({
    tickets: (
      await c.db.query(
        "select site,id,patient,actor,opened,expires,reason,resolution,detail,reviewer,reviewed,expires>now() and reviewer is null as active from access_ticket order by opened desc limit 500",
      )
    ).rows,
  }));
  route(
    app,
    "POST",
    "safety",
    "document",
    "Emergency access request",
    async (c) => {
      const x = z
        .object({
          patient: key,
          reason: z.string().trim().min(16).max(300),
          confirmed: z.literal(true),
        })
        .strict()
        .parse(c.req.body);
      const { id } = await exec(c, "select emergency_open($1,$2,$3) id", [
        x.patient,
        x.reason,
      ]);
      await log(c.db, "Emergency window opened", String(id));
      return { id };
    },
    true,
  );
  route(
    app,
    "GET",
    "safety/:id",
    "document",
    "Emergency summary read",
    async (c) => {
      const { summary } = await exec(
        c,
        "select emergency_summary($1,$2) summary",
        [keyOf(c)],
      );
      if (summary.remaining <= 0) fail(403, "This window has ended.");
      return summary;
    },
    true,
  );
  route(
    app,
    "POST",
    "safety/:id",
    "oversight",
    "Emergency review closed",
    async (c) => {
      const x = z
        .object({
          resolution: z.enum(["Reviewed", "Escalated"]),
          detail: z.string().trim().min(8).max(300),
          confirmed: z.literal(true),
        })
        .strict()
        .parse(c.req.body);
      return exec(
        c,
        "update access_ticket set reviewer=principal(),resolution=$3,detail=$4,reviewed=now() where site=$1 and id=$2 and reviewer is null returning id",
        [keyOf(c), x.resolution, x.detail],
      );
    },
    true,
  );
}
