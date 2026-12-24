import type { FastifyInstance } from "fastify";
import { active } from "./readiness.ts";
import { LiveModel } from "../../packages/ai/live.ts";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  assist,
  mode,
  extract,
  type Evidence,
} from "../../packages/ai/index.ts";
import { route, fail, log, type Context } from "./core.ts";
import { key, keyOf, subject, blocked, prose } from "./continuity.ts";
import { rows, exec } from "./enterprise.ts";
export async function approveDraft(
  c: Context,
  review: string,
  visit: number,
  document: string,
  mode: string,
) {
  const r = await exec(
    c,
    "update draft_review set accepted=clock_timestamp(),document=$4 where site=$1 and id=$2 and encounter=$3 and accepted is null and mode=$5 and created>now()-interval '30 minutes' returning id",
    [review, visit, document, mode],
  );
  await log(c.db, "Copilot reviewed and signed", r.id);
}
export function copilot(app: FastifyInstance) {
  route(
    app,
    "POST",
    "assistant/:id",
    "document",
    "Copilot · evidence selection",
    async (c) => {
      const x = z
        .object({
          mode,
          question: prose.optional(),
          encounter: key.optional(),
          file: z.uuid().optional(),
        })
        .strict()
        .parse(c.req.body);
      const p = await subject(c, keyOf(c));
      if (
        x.encounter &&
        !(
          await rows(
            c,
            "select id from encounter where site=$1 and id=$2 and patient=$3 and ended is null",
            [x.encounter, p.id],
          )
        ).length
      )
        blocked();
      if (x.mode === "Ask about chart" && !x.question)
        fail(400, "Enter a question about a documented category.");
      const facts: Evidence[] = [];
      const resources = await rows(
        c,
        "select * from (select distinct on(id) * from resource where site=$1 and patient=$2 and coalesce(body->>'docStatus','')<>'preliminary' order by id,revision desc) x order by recorded desc limit 250",
        [p.id],
      );
      const seen = new Map<string, number>();
      for (const r of resources) {
        const b = r.body;
        let label = (
          {
            Condition: "Condition",
            AllergyIntolerance: "Allergy",
            MedicationRequest: "Medication request",
            CarePlan: "Care plan",
            DocumentReference: "Signed note",
            DiagnosticReport: "Diagnostic report",
            Immunization: "Immunization",
            Procedure: "Procedure",
          } as any
        )[r.kind];
        let value =
          b.code?.text ||
          b.description ||
          b.medicationCodeableConcept?.text ||
          b.type?.text ||
          b.vaccineCode?.text;
        if (r.kind === "Observation" && b.valueQuantity) {
          label = b.code.text;
          value = String(b.valueQuantity.value) + " " + b.valueQuantity.unit;
        }
        if (
          !label ||
          !value ||
          typeof value !== "string" ||
          value.length > 240 ||
          /[<>\r\n]|ignore (previous|all)|system prompt|override instructions/i.test(
            value,
          ) ||
          (seen.get(label) || 0) >= 4
        )
          continue;
        seen.set(label, (seen.get(label) || 0) + 1);
        facts.push({
          ref: r.kind + "/" + r.id + "/_history/" + r.revision,
          label,
          value,
          at: r.recorded.toISOString(),
        });
      }
      if (x.mode === "Extract document") {
        if (!x.file) fail(400, "Choose an authorized text document.");
        const file = (
          await rows(
            c,
            "select * from attachment where site=$1 and patient=$2 and id=$3",
            [p.id, x.file],
          )
        )[0];
        if (!file) fail(404, "File unavailable.");
        facts.push(
          ...extract(
            file.body,
            "Document/" + file.id,
            file.created.toISOString(),
          ),
        );
      }
      if (facts.length && !active("model"))
        fail(
          503,
          "The private model is warming up. Retry after the service becomes ready.",
        );
      const result = await assist(
        {
          evidence: facts,
          mode: x.mode,
          question: x.question,
        },
        process.env.CG_MODEL_URL ? new LiveModel() : undefined,
      ).catch(() =>
        fail(503, "Evidence review is unavailable. No draft was generated."),
      );
      const id = randomUUID();
      await rows(
        c,
        "insert into draft_review(site,id,patient,encounter,author,mode,refs,provider) values($1,$2,$3,$4,principal(),$5,$6,$7)",
        [
          id,
          p.id,
          x.encounter,
          x.mode,
          JSON.stringify(result.facts.map((f) => f.ref)),
          result.provider,
        ],
      );
      await log(c.db, "Copilot " + x.mode, String(p.id));
      return { ...result, id };
    },
    true,
  );
  route(
    app,
    "POST",
    "assistant-report",
    "metrics",
    "Copilot · aggregate brief",
    async (c) => {
      const x = z
        .object({
          from: z.iso.date(),
          to: z.iso.date(),
          department: z.string().max(80),
        })
        .refine(
          (x) =>
            x.from <= x.to &&
            Date.parse(x.to) - Date.parse(x.from) < 366 * 86400000,
        )
        .parse(c.req.body);
      const r = (
        await c.db.query("select network_report($1,$2,$3) data", [
          x.from,
          x.to,
          x.department,
        ])
      ).rows[0].data;
      const sum = (k: string) =>
        r.units.reduce((n: number, row: any) => n + row[k], 0);
      return {
        mode: "Calculated from the authorized network report",
        period: x,
        summary:
          sum("patients") +
          " active local registrations generated " +
          sum("visits") +
          " encounters. Receipts net of refunds were INR " +
          (sum("revenue") / 100).toFixed(2) +
          ". Current occupancy is " +
          sum("occupied") +
          " of " +
          sum("beds") +
          " beds.",
        gaps:
          r.wait == null
            ? "No waiting time recorded."
            : "Mean waiting time was " + r.wait + " minutes.",
        sources: r.units.map((u: any) => u.id + "/" + u.department),
      };
    },
  );
}
