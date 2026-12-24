import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { route, list, paged, type Context } from "./core.ts";
import { csv, type Report } from "../../packages/contracts/index.ts";
const range = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    department: z.string().max(80).default(""),
  })
  .refine(
    (x) =>
      x.to >= x.from && Date.parse(x.to) - Date.parse(x.from) < 366 * 86400000,
  );
// Only network aggregates are kept here. Every read checks the database grant,
// the exact selected sites and the current revision, even on a repeated request.
const summaries = new Map<
  string,
  { until: number; revision: string; value: Report }
>();
async function report({ db, req, user, site }: Context): Promise<Report> {
  const { from, to, department } = range.parse(req.query);
  const key = JSON.stringify([
    user.org,
    user.id,
    user.role,
    site,
    from,
    to,
    department,
  ]);
  const now = performance.now();
  for (const [k, v] of summaries) if (v.until <= now) summaries.delete(k);
  const prior = summaries.get(key);
  const { payload, events, revision } = (
    await db.query("select * from read_network_report($1,$2,$3,$4)", [
      from,
      to,
      department,
      prior?.revision ?? null,
    ])
  ).rows[0];
  if (payload) {
    if (!prior && summaries.size >= 64)
      summaries.delete(summaries.keys().next().value!);
    summaries.set(key, {
      value: payload,
      revision,
      until: performance.now() + 15000,
    });
    return payload;
  }
  if (!prior || prior.revision !== revision)
    throw Error("Unknown report revision");
  return { ...prior.value, audit: Number(events) };
}
export function reporting(app: FastifyInstance) {
  route(app, "GET", "report", "metrics", "Network analytics", report);
  route(app, "GET", "report.csv", "metrics", "Report exported", async (c) => {
    const { units } = await report(c);
    const { from, to } = range.parse(c.req.query);
    return csv([
      [
        "From",
        "To",
        "Hospital",
        "Department",
        "Active patients",
        "Encounters",
        "Staff",
        "Beds now",
        "Occupied now",
        "Collections INR",
      ],
      ...units.map((x) => [
        from,
        to,
        x.name,
        x.department,
        x.patients,
        x.visits,
        x.staff,
        x.beds,
        x.occupied,
        (x.revenue / 100).toFixed(2),
      ]),
    ]);
  });
  route(
    app,
    "GET",
    "staff",
    "directory",
    "Workforce directory",
    async ({ req, db }) => {
      const { page, q, department } = list.parse(req.query);
      return paged(
        db,
        "select s.site,s.id,s.name,s.job,s.shift,d.name department from staff s join department d on d.site=s.site and d.id=s.dept where ($2='' or d.name=$2) and strpos(lower(s.name||' '||s.job||' '||d.name),lower($1))>0",
        [q, department],
        page,
        "name,site,id",
      );
    },
  );
  route(app, "GET", "beds", "metrics", "Bed capacity", async ({ db, req }) => {
    const { department } = list.parse(req.query);
    return (
      await db.query(
        "select b.id,b.site,b.state,b.room,w.name ward,d.name department from bed b join room r on r.site=b.site and r.id=b.room join ward w on w.site=b.site and w.id=r.ward join department d on d.id=w.dept and d.site=w.site where $1='' or d.name=$1 order by b.site,w.id,b.room,b.id",
        [department],
      )
    ).rows;
  });
  route(
    app,
    "GET",
    "audit",
    "audit",
    "Audit trail opened",
    async ({ req, db }) => {
      const { q, page } = list.parse(req.query);
      return paged(
        db,
        "select * from audit where strpos(lower(actor||' '||action||' '||decision),lower($1))>0",
        [q],
        page,
        "id desc",
      );
    },
  );
}
