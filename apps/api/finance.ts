import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { fail, route } from "./core.ts";
import { allow, rows } from "./enterprise.ts";
import { blocked, keyOf } from "./continuity.ts";
import { active } from "./readiness.ts";
import { remote } from "../../packages/config/services.ts";
import { requirePayment } from "./partners.ts";
const period = z.iso.date().refine((v) => v.endsWith("-01"));
export function finance(app: FastifyInstance) {
  route(
    app,
    "POST",
    "payroll",
    "",
    "Training payroll decision",
    async (c) => {
      const x = z
        .discriminatedUnion("op", [
          z
            .object({
              op: z.literal("Prepare"),
              period,
              rate: z.number().int().min(0).max(10000),
              confirmed: z.literal(true),
            })
            .strict(),
          z
            .object({
              op: z.literal("Approve"),
              period,
              confirmed: z.literal(true),
            })
            .strict(),
        ])
        .parse(c.req.body);
      if (process.env.CG_PROFILE === "managed")
        fail(403, "Training payroll only.");
      if (x.op === "Prepare") {
        allow(c, "hr");
        const staff = await rows(
          c,
          "select * from employee_panel($1) order by id",
        );
        const lines = staff
          .filter((s) => s.salary > 0)
          .map((s) => ({
            id: s.id,
            name: s.name,
            salary: s.salary,
            deduction: Math.round((s.salary * x.rate) / 10000),
          }));
        if (!lines.length) blocked("No paid contracts on file.");
        const gross = lines.reduce((v, s) => v + s.salary, 0),
          deduction = lines.reduce((v, s) => v + s.deduction, 0);
        if (!Number.isSafeInteger(gross)) blocked();
        await c.db.query(
          "insert into pay_run(site,period,rate,gross,deduction,lines,creator) values($1,$2,$3,$4,$5,$6,principal())",
          [c.site, x.period, x.rate, gross, deduction, JSON.stringify(lines)],
        );
        return { gross, deduction, net: gross - deduction };
      }
      allow(c, "hospital");
      if (
        !(
          await c.db.query(
            "update pay_run set approver=principal(),approved=now() where site=$1 and period=$2 and approver is null",
            [c.site, x.period],
          )
        ).rowCount
      )
        blocked();
      return { approved: true };
    },
    true,
  );
  route(
    app,
    "POST",
    "training-payer/:id",
    "claims",
    "Private payer exercise",
    async (c) => {
      if (
        process.env.CG_PROFILE !== "private" ||
        process.env.CG_PAYER_URL !== "http://fhir:8080/fhir" ||
        !active("exchange")
      )
        return fail(403, "Private FHIR training endpoint only.");
      z.object({ confirmed: z.literal(true) })
        .strict()
        .parse(c.req.body);
      const n = keyOf(c),
        id = "claim-" + c.site + "-" + n;
      await c.db.query("select pg_advisory_xact_lock(hashtext($1),$2)", [
        "claim:" + c.site,
        n,
      ]);
      const s = (
        await rows(
          c,
          "select s.amount,s.invoice,c.provider,c.patient,c.policy,c.expires, c.expires>=current_date as valid from submission s join coverage c on s.site=c.site and c.id=s.coverage join delivery_job j on j.site=s.site and j.channel='Claim' and j.status='Delivered' and j.source_id=s.id and j.receipt=$3 where s.site=$1 and s.id=$2 and s.state='Submitted'",
          [n, id],
        )
      )[0];
      if (
        !s ||
        !s.valid ||
        !(
          await rows(
            c,
            "select 1 from benefit_bills($1,$2) where id=$3 and due>=$4",
            [s.patient, s.invoice, s.amount],
          )
        ).length
      )
        return blocked(
          "Wait for delivery and check coverage and invoice balance.",
        );
      const resource = await remote("CG_PAYER", "/Claim/" + id).catch(() =>
        fail(503, "Claim cannot be verified."),
      );
      const mrn = c.site + "-" + s.patient,
        patient = resource.contained?.find((v: any) => v.id === "person"),
        cover = resource.contained?.find((v: any) => v.id === "coverage");
      if (
        resource.id !== id ||
        resource.resourceType !== "Claim" ||
        resource.status !== "active" ||
        resource.use !== "claim" ||
        resource.total?.currency !== "INR" ||
        resource.total?.value !== s.amount / 100 ||
        patient?.identifier?.[0]?.value !== mrn ||
        patient.identifier[0].system !== "urn:caregraph:mrn" ||
        cover?.status !== "active" ||
        cover.subscriberId !== s.policy ||
        cover.payor?.[0].display !== s.provider ||
        !cover.period?.end?.startsWith(s.expires)
      )
        return blocked("Submitted claim or coverage mismatch.");
      const key = "private-" + id,
        date = new Date().toISOString().slice(0, 10);
      const body = {
        resourceType: "ClaimResponse",
        id: key,
        status: "active",
        use: "claim",
        type: { text: "Institutional" },
        patient: { identifier: { system: "urn:caregraph:mrn", value: mrn } },
        insurer: { display: s.provider },
        created: date,
        outcome: "complete",
        disposition: "Synthetic exercise only. No funds transferred.",
        request: { reference: "Claim/" + id },
        payment: {
          date,
          type: { text: "Private training only" },
          identifier: { value: key },
          amount: { value: s.amount / 100, currency: "INR" },
        },
      };
      const exists = await remote(
        "CG_PAYER",
        "/ClaimResponse?request=Claim%2F" + id + "&_count=1",
        { headers: { "cache-control": "no-cache" } },
      ).catch(() => fail(503, "Exchange unavailable."));
      if (
        exists.resourceType !== "Bundle" ||
        exists.type !== "searchset" ||
        exists.entry?.length ||
        exists.total > 0
      )
        return blocked("Response already exists. Check payment.");
      await remote(
        "CG_PAYER",
        "/ClaimResponse/" + key,
        {
          method: "PUT",
          headers: {
            "content-type": "application/fhir+json",
            "if-none-match": "*",
          },
          body: JSON.stringify(body),
        },
        30000,
      ).catch(() =>
        fail(
          503,
          "Unable to create a training response. Check the exchange before repeating.",
        ),
      );
      return { response: key, synthetic: true };
    },
    true,
  );
  route(
    app,
    "POST",
    "reconcile/:id",
    "claims",
    "Reconciled payer response with ledger",
    async (c) => {
      z.object({ confirmed: z.literal(true) })
        .strict()
        .parse(c.req.body);
      if (!process.env.CG_PAYER_URL) return fail(403, "Payer unavailable.");
      const n = keyOf(c),
        paid = await requirePayment(c, n, false);
      if (
        !paid ||
        !(
          await rows(
            c,
            "select 1 from remittance where site=$1 and submission=$2 and response_id=$3 and receipt=$4 and match_ledger($1,$2)",
            [n, paid.response, paid.receipt],
          )
        ).length
      )
        return blocked("Ledger discrepancy. Review the posting and receipt.");
      return { matched: true, receipt: paid.receipt, date: paid.date };
    },
    true,
  );
}
