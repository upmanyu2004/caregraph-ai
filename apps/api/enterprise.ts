import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { route, log, fail, type Context } from "./core.ts";
import { blocked, key, keyOf, title, prose } from "./continuity.ts";
import { cash } from "./inpatient.ts";
import { requirePayment } from "./partners.ts";
const utcDate = z.iso.date();
export const allow = (c: Context, ...roles: string[]) => {
  if (!roles.includes(c.user.role))
    fail(403, "Role not authorized for this action.");
};
export async function exec(c: Context, sql: string, values: any[] = []) {
  const r = (await c.db.query(sql, [c.site, ...values])).rows[0];
  if (!r || !Object.values(r)[0]) blocked();
  return r;
}
export async function rows(c: Context, sql: string, params: any[] = []) {
  return (await c.db.query(sql, [c.site, ...params])).rows;
}
const qty = z.coerce.number().int().min(1).max(100000);
export function enterprise(app: FastifyInstance) {
  route(app, "GET", "supplies", "", "Procurement review", async (c) => {
    allow(c, "inventory", "hospital", "organization");
    const lots = [];
    for (const site of c.site ? [c.site] : c.sites) {
      if (!c.site)
        await c.db.query("select set_config('cg.site',$1,true)", [site]);
      for (const x of (await c.db.query("select * from stock_lots($1)", [site]))
        .rows)
        lots.push({ ...x, site });
    }
    if (!c.site) await c.db.query("select set_config('cg.site','',true)");
    return {
      lots,
      orders: (await c.db.query("select * from procurement order by id desc"))
        .rows,
      moves: (
        await c.db.query("select * from movement order by id desc limit 500")
      ).rows,
      maintenance: (
        await c.db.query("select * from equipment_log order by due")
      ).rows,
      sent: (await c.db.query("select * from shipment order by id desc")).rows,
      incoming: c.site ? await rows(c, "select * from incoming($1)") : [],
    };
  });
  route(
    app,
    "POST",
    "supplies",
    "stock",
    "Supply request",
    async (c) => {
      const x = z.object({ item: key, dept: key, qty }).parse(c.req.body);
      return exec(
        c,
        "insert into procurement(site,item,dept,qty,state,requester) values($1,$2,$3,$4,'Requested',principal()) returning id",
        [x.item, x.dept, x.qty],
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "supplies/:id",
    "",
    "Procurement decision",
    async (c) => {
      const x = z
        .object({
          op: z.enum(["Approve", "Reject", "Purchase", "Receive", "Issue"]),
          supplier: title.optional(),
          cost: cash.optional(),
        })
        .parse(c.req.body);
      if (x.op === "Purchase" && (!x.supplier || !x.cost)) blocked();
      await exec(c, "select supply_step($1,$2,$3,$4,$5) ok", [
        keyOf(c),
        x.op,
        x.supplier,
        x.cost,
      ]);
      await log(c.db, "Procurement " + x.op, String(keyOf(c)));
    },
    true,
  );
  route(
    app,
    "POST",
    "warehouse",
    "stock",
    "Warehouse movement",
    async (c) => {
      const x = z
        .discriminatedUnion("op", [
          z.object({
            op: z.literal("Register"),
            name: title,
            lot: title,
            threshold: qty,
            expires: utcDate,
          }),
          z.object({
            op: z.literal("Adjust"),
            item: key,
            qty: z.number().int().min(-100000).max(100000),
            reason: prose,
          }),
          z.object({
            op: z.literal("Send"),
            item: key,
            qty,
            destination: title,
          }),
          z.object({ op: z.literal("Accept"), shipment: key }),
          z.object({
            op: z.literal("Maintenance"),
            item: key,
            service: prose,
            due: utcDate,
          }),
        ])
        .parse(c.req.body);
      if (x.op === "Maintenance")
        return exec(
          c,
          "insert into equipment_log(site,item,service,due,actor) values($1,$2,$3,$4,principal()) returning id",
          [x.item, x.service, x.due],
        );
      const result = await exec(c, "select warehouse($1,$2) id", [x]);
      await log(c.db, "Stock " + x.op, String(result.id));
      return result;
    },
    true,
  );
  route(
    app,
    "GET",
    "people",
    "",
    "HR roster",
    async (c) => {
      allow(c, "hr", "hospital");
      return {
        payroll:
          process.env.CG_PROFILE === "managed"
            ? null
            : await rows(
                c,
                "select * from pay_run where site=$1 order by period desc",
              ),
        staff: await rows(c, "select * from employee_panel($1)"),
        requests: await rows(
          c,
          "select * from hr_change where site=$1 order by id desc",
        ),
      };
    },
    true,
  );
  route(
    app,
    "POST",
    "people",
    "",
    "HR action",
    async (c) => {
      allow(c, "hr");
      const x = z
        .discriminatedUnion("kind", [
          z.object({
            kind: z.literal("Hire"),
            name: title,
            dept: key,
            job: z.enum(["Doctor", "Nurse", "Technician", "Administrator"]),
            shift: title,
          }),
          z.object({
            kind: z.literal("Contract"),
            staff: key,
            credential: title,
            expires: utcDate,
            salary: cash,
          }),
          z.object({
            kind: z.enum(["Leave", "Attendance", "Shift"]),
            staff: key,
            starts: utcDate,
            ends: utcDate,
            detail: title,
          }),
        ])
        .parse(c.req.body);
      if (x.kind === "Hire")
        return exec(c, "select staff_add($1,$2,$3,$4,$5) id", [
          x.dept,
          x.name,
          x.job,
          x.shift,
        ]);
      if (x.kind === "Contract")
        return exec(
          c,
          "insert into contract values($1,$2,$3,$4,$5) on conflict(site,staff) do update set salary=excluded.salary,credential=excluded.credential,expires=excluded.expires returning staff",
          [x.staff, x.credential, x.expires, x.salary],
        );
      if (x.starts > x.ends) blocked("End precedes start.");
      return exec(
        c,
        "insert into hr_change(site,staff,kind,starts,ends,detail,state,requester) values($1,$2,$3,$4,$5,$6,$7,principal()) returning id",
        [
          x.staff,
          x.kind,
          x.starts,
          x.ends,
          x.detail,
          x.kind === "Attendance" ? "Recorded" : "Pending",
        ],
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "people/:id",
    "metrics",
    "Staff decision",
    async (c) => {
      await exec(c, "select staff_decide($1,$2,$3) ok", [
        keyOf(c),
        z.boolean().parse((c.req.body as any).approve),
      ]);
    },
    true,
  );
  route(
    app,
    "GET",
    "insurance",
    "claims",
    "Coverage review",
    async (c) => {
      const coverage = await rows(
        c,
        "select *,expires>=current_date as current from coverage where site=$1 order by id desc",
      );
      const claims = await rows(
        c,
        "select s.*,j.status delivery from submission s left join delivery_job j on j.site=s.site and j.channel='Claim' and j.source_id=s.id where s.site=$1 order by s.id desc",
      );
      const bills = await rows(
        c,
        "select c.id coverage,c.patient,b.* from coverage c cross join lateral benefit_bills($1,c.patient) b where c.site=$1 and b.due>0",
      );
      return {
        coverage,
        claims,
        bills,
        exchange: !!process.env.CG_PAYER_URL,
        private: process.env.CG_PROFILE === "private",
      };
    },
    true,
  );
  route(
    app,
    "POST",
    "insurance",
    "claims",
    "Insurance request",
    async (c) => {
      const x = z
        .discriminatedUnion("op", [
          z.object({
            op: z.literal("Coverage"),
            patient: key,
            provider: title,
            policy: title,
            expires: utcDate,
          }),
          z.object({
            op: z.literal("Request"),
            coverage: key,
            invoice: key,
            amount: cash,
            support: prose,
          }),
        ])
        .parse(c.req.body);
      if (x.op === "Coverage")
        return exec(
          c,
          "insert into coverage(site,patient,provider,policy,expires) values($1,$2,$3,$4,$5) returning id",
          [x.patient, x.provider, x.policy, x.expires],
        );
      await exec(c, "select claim_valid($1,$2,$3,$4) ok", [
        x.coverage,
        x.invoice,
        x.amount,
      ]);
      return exec(
        c,
        "insert into submission(site,coverage,invoice,amount,support,state) values($1,$2,$3,$4,$5,'Requested') returning id",
        [x.coverage, x.invoice, x.amount, x.support],
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "insurance/:id",
    "claims",
    "Claim state changed",
    async (c) => {
      const x = z
        .object({
          op: z.enum(["Preauthorize", "Submit", "Approve", "Reject", "Settle"]),
          reason: prose.optional(),
        })
        .parse(c.req.body);
      if (process.env.CG_PAYER_URL && ["Approve", "Settle"].includes(x.op))
        await requirePayment(c, keyOf(c), x.op === "Settle");
      await exec(c, "select claim_action($1,$2,$3,$4) ok", [
        keyOf(c),
        x.op,
        x.reason,
      ]);
      if (process.env.CG_PAYER_URL && x.op === "Submit")
        await exec(c, "select queue_claim($1,$2) ok", [keyOf(c)]);
      await log(
        c.db,
        (process.env.CG_PAYER_URL ? "Payer " : "Sandbox ") + x.op,
        String(keyOf(c)),
      );
    },
    true,
  );
}
