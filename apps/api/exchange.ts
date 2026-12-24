import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { createHash } from "node:crypto";
import { digest, token } from "../../packages/auth/index.ts";
import {
  source,
  parseFeed,
  transform,
} from "../../packages/fhir/connectors.ts";
import { patientR4, vitals } from "../../packages/fhir/index.ts";
import { route, log, fail, type Context } from "./core.ts";
import { rows, allow, exec } from "./enterprise.ts";
import { key, keyOf, blocked, title, prose, subject } from "./continuity.ts";
import { onImport } from "./intelligence.ts";
async function processMessage(c: Context, n: number) {
  const m = (
    await rows(
      c,
      "select * from feed_message where site=$1 and id=$2 for update",
      [n],
    )
  )[0];
  if (!m || !["Queued", "Retry", "Matched"].includes(m.status)) blocked();
  const mappings = await rows(c, "select * from code_map where site=$1");
  const aliases = Object.fromEntries(mappings.map((x) => [x.alias, x.metric]));
  if (
    (
      await rows(
        c,
        "select 1 from connector where site=$1 and source=$2 and not enabled",
        [m.source],
      )
    ).length
  )
    blocked("Connector disabled.");
  await c.db.query("savepoint record_set");
  let status = "Imported",
    error = null,
    hint = null,
    p = m.patient;
  const ids: string[] = [];
  try {
    const parsed = parseFeed(m.source, m.raw, c.site);
    p = p || parsed[0].mrn;
    if (!p) {
      status = "Review";
      hint = { name: parsed[0].name, dob: parsed[0].dob };
    } else {
      const identity = (
        await rows(c, "select * from import_targets($1,$2)", [p])
      )[0];
      if (!identity) {
        p = null;
        throw Error("Identity");
      }
      const resources = parsed.map((x) =>
        transform(x, c.site, p, identity.encounter, aliases, m.source),
      );
      await rows(
        c,
        "update feed_message set status='Queued',patient=$3 where site=$1 and id=$2",
        [n, p],
      );
      for (const r of resources) {
        await exec(c, "select import_resource($1,$2,$3) ok", [n, r]);
        ids.push(r.id);
      }
    }
  } catch (e: any) {
    await c.db.query("rollback to record_set");
    ids.length = 0;
    status = m.attempts >= 2 ? "Dead letter" : "Retry";
    error =
      e.code === "23505"
        ? "Duplicate resource"
        : (
            {
              Mapping: "Unmapped terminology",
              Unit: "Unit mismatch",
              Identity: "Unknown site MRN or encounter",
              CSV: "CSV header or row invalid",
              HL7: "Unsupported ORU message",
            } as any
          )[e.message] || "Validation failed for supported profile";
  }
  await rows(
    c,
    "update feed_message set status=$3,error=$4,identity_hint=$5,patient=$6,resource_ids=$7,attempts=attempts+1,updated=now() where site=$1 and id=$2",
    [n, status, error, hint, p || null, ids],
  );
  if (status === "Imported") await onImport(c);
  await log(c.db, m.source + " " + status, String(n));
  return { id: n, status, error, ids };
}
export function exchange(app: FastifyInstance) {
  route(
    app,
    "GET",
    "coordination",
    "referral",
    "Transfer tracking",
    async (c) => rows(c, "select * from coordination_feed($1)"),
    true,
  );
  route(
    app,
    "POST",
    "coordination/:id",
    "referral",
    "Referral reminder",
    async (c) => {
      z.object({ confirmed: z.literal(true) }).parse(c.req.body);
      return exec(c, "select coordinate_referral($1,$2) id", [keyOf(c)]);
    },
    true,
  );
  route(
    app,
    "GET",
    "referrals",
    "",
    "Authorized referral journey",
    async (c) => {
      allow(c, "doctor", "specialist", "surgeon", "patient");
      return (await rows(c, "select referral_feed($1) r")).map((x) => x.r);
    },
    true,
  );
  route(
    app,
    "POST",
    "referrals",
    "document",
    "Referral offer",
    async (c) => {
      const x = z
        .object({
          patient: key,
          destination: title,
          reason: prose,
          summary: prose,
          selected: z.array(title).max(15),
          files: z.array(z.uuid()).max(2).default([]),
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      const r = (
        await rows(c, "select refer($1,$2,$3,$4,$5,$6,$7) id", [
          x.patient,
          x.destination,
          x.reason,
          x.summary,
          x.selected,
          x.files,
        ])
      )[0];
      if (!r.id)
        fail(
          403,
          "Verify patient consent, destination and selected record ownership.",
        );
      await log(c.db, "Shared selected records", String(r.id));
      return r;
    },
    true,
  );
  route(
    app,
    "POST",
    "referrals/:id",
    "document",
    "Referral transition",
    async (c) => {
      const x = z
        .object({
          op: z.enum(["Accept", "Reject", "Schedule", "Complete"]),
          starts: z.iso.datetime({ offset: true }).optional(),
          feedback: prose.optional(),
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      await exec(c, "select referral_step($1,$2,$3,$4,$5) ok", [
        keyOf(c),
        x.op,
        x.starts,
        x.feedback,
      ]);
    },
    true,
  );
  route(
    app,
    "GET",
    "imports",
    "integration",
    "Connector monitoring",
    async (c) => ({
      messages: await rows(
        c,
        "select * from feed_message where site=$1 order by id desc limit 100",
      ),
      mappings: await rows(c, "select * from code_map where site=$1"),
      connectors: await rows(c, "select * from connector where site=$1"),
    }),
    true,
  );
  route(
    app,
    "POST",
    "imports",
    "integration",
    "Inbound validation",
    async (c) => {
      const x = z
        .object({
          source,
          envelope: title,
          raw: z.string().trim().min(2).max(64000),
        })
        .parse(c.req.body);
      const hash = digest(x.raw);
      const created = await rows(
        c,
        "insert into feed_message(site,source,envelope,fingerprint,raw) values($1,$2,$3,$4,$5) on conflict do nothing returning id",
        [x.source, x.envelope, hash, x.raw],
      );
      if (!created.length) {
        const m = (
          await rows(
            c,
            "select * from feed_message where site=$1 and source=$2 and envelope=$3",
            [x.source, x.envelope],
          )
        )[0];
        if (m.fingerprint !== hash)
          blocked("Message ID reused with different contents.");
        return {
          id: m.id,
          status: m.status,
          ids: m.resource_ids,
          replay: true,
        };
      }
      return processMessage(c, created[0].id);
    },
    true,
  );
  route(
    app,
    "POST",
    "imports/:id",
    "integration",
    "Inbound retry",
    async (c) => processMessage(c, keyOf(c)),
    true,
  );
  route(
    app,
    "POST",
    "connectors",
    "integration",
    "Connector configuration",
    async (c) => {
      const x = z
        .union([
          z.object({ source, enabled: z.boolean() }),
          z.object({
            alias: title,
            metric: z.enum(Object.keys(vitals) as [string, ...string[]]),
          }),
        ])
        .parse(c.req.body);
      if ("source" in x)
        await rows(
          c,
          "insert into connector values($1,$2,$3) on conflict(site,source) do update set enabled=excluded.enabled",
          [x.source, x.enabled],
        );
      else {
        if (Object.values(vitals).some((v) => v[0] === x.alias))
          blocked("Standard LOINC codes are immutable.");
        await rows(
          c,
          "insert into code_map values($1,$2,$3,principal()) on conflict(site,alias) do update set metric=excluded.metric,actor=excluded.actor",
          [x.alias, x.metric],
        );
      }
    },
    true,
  );
  route(
    app,
    "GET",
    "matching",
    "register",
    "External identity queue",
    async (c) => rows(c, "select * from pending_identity($1)"),
    true,
  );
  route(
    app,
    "POST",
    "matching/:id",
    "register",
    "External identity decision",
    async (c) => {
      const x = z
        .object({
          decision: z.enum(["Match", "Reject"]),
          patient: key.optional(),
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      await exec(c, "select match_message($1,$2,$3,$4) ok", [
        keyOf(c),
        x.patient,
        x.decision,
      ]);
    },
    true,
  );
  route(
    app,
    "POST",
    "smart/authorize",
    "chart",
    "SMART sandbox launch",
    async (c) => {
      const x = z
        .object({
          patient: key,
          challenge: z.string().regex(/^[\w-]{43}$/),
          scope: z.literal("patient/Patient.r"),
          client: z.literal("caregraph-sandbox"),
        })
        .parse(c.req.body);
      await subject(c, x.patient);
      const code = token();
      await rows(
        c,
        "insert into smart_session values($1,$2,principal(),$3,$4,null,now()+interval '2 minutes')",
        [digest(code), x.patient, x.challenge],
      );
      return { code };
    },
    true,
  );
  route(
    app,
    "POST",
    "smart/token",
    "chart",
    "SMART sandbox token",
    async (c) => {
      const { code, verifier } = z
        .object({ code: title, verifier: z.string().min(43).max(128) })
        .parse(c.req.body);
      const access = token(),
        challenge = createHash("sha256").update(verifier).digest("base64url");
      const r = await exec(
        c,
        "update smart_session set exchange=$4,expires=now()+interval '5 minutes' where site=$1 and code=$2 and challenge=$3 and expires>now() and exchange is null returning patient",
        [digest(code), challenge, digest(access)],
      );
      return {
        access_token: access,
        expires_in: 300,
        patient: r.patient,
        scope: "patient/Patient.r",
        token_type: "Bearer",
      };
    },
    true,
  );
  route(
    app,
    "GET",
    "smart/Patient/:id",
    "chart",
    "SMART bound patient",
    async (c) => {
      if (
        !(
          await rows(
            c,
            "select 1 from smart_session where site=$1 and exchange=$2 and patient=$3 and expires>now()",
            [
              digest(
                c.req.headers.authorization?.replace(/^Bearer /, "") || "",
              ),
              keyOf(c),
            ],
          )
        ).length
      )
        fail(403, "Invalid launch context.");
      return patientR4(await subject(c, keyOf(c)));
    },
    true,
  );
  route(
    app,
    "GET",
    "cds-services",
    "chart",
    "CDS discovery",
    async () => ({
      services: [
        {
          hook: "patient-view",
          id: "documentation-review",
          title: "Documentation review",
          description: "Check for unfinished consultations.",
        },
      ],
    }),
    true,
  );
  route(
    app,
    "POST",
    "cds-services/documentation-review",
    "chart",
    "Patient view hook",
    async (c) => {
      const x = z
        .object({
          hook: z.literal("patient-view"),
          context: z.object({ patientId: key }),
        })
        .parse(c.req.body);
      await subject(c, x.context.patientId);
      const found = await rows(
        c,
        "select id from encounter where site=$1 and patient=$2 and kind='OPD' and ended is null",
        [x.context.patientId],
      );
      return {
        cards: found.map((e) => ({
          summary: "Consultation remains open",
          detail:
            "Encounter/" + e.id + " has no end time. Review documentation.",
          indicator: "info",
          source: { label: "CareGraph documentation v1" },
        })),
      };
    },
    true,
  );
}
