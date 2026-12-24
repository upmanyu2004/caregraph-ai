import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { route, fail, log } from "./core.ts";
import { key, keyOf, subject, prose, blocked, title } from "./continuity.ts";
export const cash = z
  .string()
  .regex(/^\d{1,7}(\.\d{1,2})?$/)
  .transform((x) => {
    const [i, d = ""] = x.split(".");
    return Number(i) * 100 + Number(d.padEnd(2, "0"));
  })
  .pipe(z.number().int().positive().max(2147483647));
export function inpatient(app: FastifyInstance) {
  route(
    app,
    "GET",
    "bedside/:id",
    "chart",
    "Inpatient history",
    async (c) => {
      const p = await subject(c, keyOf(c)),
        values = [c.site, p.id];
      return {
        events: (
          await c.db.query(
            "select b.* from bedside_event b join admission a on a.site=b.site and a.id=b.admission where a.site=$1 and a.patient=$2 order by at desc",
            values,
          )
        ).rows,
        admissions: (
          await c.db.query(
            "select * from admission where site=$1 and patient=$2 order by requested desc",
            values,
          )
        ).rows,
        medications: (
          await c.db.query("select * from patient_medications($1,$2)", values)
        ).rows,
        nurses: (
          await c.db.query(
            "select id,name,shift from staff where site=$1 and dept=$2 and job='Nurse' order by id",
            [c.site, p.dept],
          )
        ).rows,
      };
    },
    true,
  );
  route(
    app,
    "POST",
    "bedside/:id",
    "chart",
    "Inpatient care",
    async (c) => {
      const x = z
        .object({
          kind: z.enum([
            "Transfer",
            "Shift note",
            "Handover",
            "Administration",
            "Fluid balance",
            "Escalation",
            "Care activity",
            "Discharge plan",
            "Treatment note",
          ]),
          bed: key.optional(),
          nurse: key.optional(),
          order: key.optional(),
          lot: title.optional(),
          band: title.optional(),
          pack: title.optional(),
          verified: z.literal(true).optional(),
          intake: z.number().nonnegative().optional(),
          output: z.number().nonnegative().optional(),
          detail: prose,
        })
        .parse(c.req.body);
      if (
        (x.kind === "Transfer" && !x.bed) ||
        (x.kind === "Handover" && !x.nurse) ||
        (x.kind === "Administration" && (!x.verified || !x.order || !x.lot)) ||
        (x.kind === "Fluid balance" &&
          (x.intake === undefined || x.output === undefined))
      )
        fail(400, "Complete all required fields.");
      if (
        x.kind === "Administration" &&
        (process.env.CG_PRIVATE_SSO === "true" ||
          process.env.CG_PROFILE === "managed" ||
          x.band ||
          x.pack)
      ) {
        const a = (
          await c.db.query(
            "select patient from admission where site=$1 and id=$2 and state='Admitted'",
            [c.site, keyOf(c)],
          )
        ).rows[0];
        if (
          !a ||
          x.band !== "P-" + c.site + "-" + a.patient + "-" + keyOf(c) ||
          x.pack !== "RX-" + c.site + "-" + x.order
        )
          blocked("Wristband and pack must match this admission and order.");
      }
      if (
        !(
          await c.db.query("select bedside($1,$2,$3,$4) ok", [
            c.site,
            keyOf(c),
            x.kind,
            x,
          ])
        ).rows[0].ok
      )
        blocked();
      await log(c.db, x.kind, String(keyOf(c)));
    },
    true,
  );
  route(
    app,
    "POST",
    "beds/:id",
    "metrics",
    "Room turnover",
    async (c) => {
      if (c.user.role !== "hospital")
        fail(403, "Hospital administrator required.");
      const state = z
        .enum(["Available", "Reserved", "Maintenance", "Cleaning"])
        .parse((c.req.body as any).state);
      if (
        !(
          await c.db.query("select change_bed($1,$2,$3) ok", [
            c.site,
            keyOf(c),
            state,
          ])
        ).rows[0].ok
      )
        blocked();
      await log(c.db, "Bed " + state, String(keyOf(c)));
    },
    true,
  );
  route(
    app,
    "GET",
    "lots",
    "",
    "Inventory balances",
    async (c) => {
      if (
        !["inventory", "pharmacy", "hospital", "organization"].includes(
          c.user.role,
        )
      )
        fail(403, "Stock access required.");
      return (await c.db.query("select * from stock_lots($1)", [c.site])).rows;
    },
    true,
  );
  route(
    app,
    "POST",
    "returns/:id",
    "pharmacy",
    "Verified sealed medication return",
    async (c) => {
      const x = z
        .object({ reason: prose, confirmed: z.literal(true) })
        .parse(c.req.body);
      if (
        !(
          await c.db.query("select pack_return($1,$2,$3) ok", [
            c.site,
            keyOf(c),
            x.reason,
          ])
        ).rows[0].ok
      )
        blocked();
    },
    true,
  );
  route(
    app,
    "POST",
    "corrections/:id",
    "lab",
    "Lab amendment requested",
    async (c) => {
      const x = z
        .object({
          value: z.number().min(0),
          reason: prose,
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      if (
        !(
          await c.db.query("select corrected_result($1,$2,$3,$4) ok", [
            c.site,
            keyOf(c),
            x.value,
            x.reason,
          ])
        ).rows[0].ok
      )
        blocked();
    },
    true,
  );
  route(
    app,
    "GET",
    "corrections/:id",
    "",
    "Diagnostic history",
    async (c) =>
      (await c.db.query("select * from lab_history($1,$2)", [c.site, keyOf(c)]))
        .rows,
    true,
  );
  route(
    app,
    "GET",
    "settlements",
    "",
    "Finance review",
    async (c) => {
      if (!["hospital", "billing"].includes(c.user.role))
        fail(403, "Finance access required.");
      return {
        requests: (
          await c.db.query("select * from adjustment order by id desc")
        ).rows,
        rates: (await c.db.query("select * from price_list order by service"))
          .rows,
        base: (
          await c.db.query("select tariff from hospital where id=$1", [c.site])
        ).rows[0].tariff,
      };
    },
    true,
  );
  route(
    app,
    "GET",
    "ledger/:id",
    "",
    "Reconcile invoice",
    async (c) => {
      if (!["hospital", "billing"].includes(c.user.role))
        fail(403, "Finance access required.");
      return (
        await c.db.query("select * from invoice_ledger($1,$2)", [
          c.site,
          keyOf(c),
        ])
      ).rows;
    },
    true,
  );
  route(
    app,
    "POST",
    "adjustments/:id",
    "billing",
    "Adjustment requested",
    async (c) => {
      const x = z
        .object({
          kind: z.enum(["Refund", "Discount"]),
          amount: cash,
          reason: prose,
        })
        .parse(c.req.body);
      if (
        !(
          await c.db.query("select id from invoice_queue($1) where id=$2", [
            c.site,
            keyOf(c),
          ])
        ).rowCount
      )
        blocked();
      return (
        await c.db.query(
          "insert into adjustment(site,invoice,kind,amount,reason,actor) values($1,$2,$3,$4,$5,principal()) returning id",
          [c.site, keyOf(c), x.kind, x.amount, x.reason],
        )
      ).rows[0];
    },
    true,
  );
  route(
    app,
    "POST",
    "adjustments/:id/review",
    "metrics",
    "Adjustment decision",
    async (c) => {
      const approve = z.boolean().parse((c.req.body as any)?.approve);
      if (
        !(
          await c.db.query("select review_adjustment($1,$2,$3) ok", [
            c.site,
            keyOf(c),
            approve,
          ])
        ).rows[0].ok
      )
        blocked("Check authorization and remaining balance.");
      await log(
        c.db,
        approve ? "Adjustment approved" : "Adjustment rejected",
        String(keyOf(c)),
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "rates",
    "metrics",
    "Tariff updated",
    async (c) => {
      const x = z
        .object({
          service: z.enum([
            "Consultation",
            "Admission",
            "Blood glucose",
            "HbA1c",
            "Demo medication A",
            "Demo medication B",
            "Procedure",
            "Surgery",
            "Imaging",
          ]),
          amount: cash,
        })
        .parse(c.req.body);
      if (
        !(
          await c.db.query("select change_price($1,$2,$3) ok", [
            c.site,
            x.service,
            x.amount,
          ])
        ).rows[0].ok
      )
        blocked();
    },
    true,
  );
}
