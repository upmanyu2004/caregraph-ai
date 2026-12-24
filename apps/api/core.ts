import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { connect, transaction, type DB } from "../../packages/config/db.ts";
import { track } from "./safety.ts";
import { digest, can, type Role } from "../../packages/auth/index.ts";
import { ssoOnly } from "../../packages/config/managed.ts";
export const pool = connect();
export const fail = (status: number, message: string): never => {
  throw Object.assign(Error(message), { status, public: true });
};
export type Context = {
  db: DB;
  user: {
    id: string;
    name: string;
    role: Role;
    org: string;
    organization: string;
  };
  site: string;
  sites: string[];
  req: FastifyRequest;
};
export async function log(
  db: DB,
  action: string,
  target: string | null = null,
  decision = "Allowed",
) {
  await db.query(
    "insert into audit(site,actor,action,target,decision) select unnest(active_sites()),principal(),$1,$2,$3",
    [action, target, decision],
  );
}
export async function identify(db: DB, req: FastifyRequest) {
  await db.query(
    "select set_config('cg.key',$1,true),set_config('cg.site','',true)",
    [digest(req.cookies.cg || "")],
  );
  const user = (await db.query("select *,active_sites() sites from me()"))
    .rows[0];
  if (!user || !user.sites.length) fail(401, "Please sign in again.");
  if (
    ssoOnly() &&
    !(await db.query("select 1 from sso_organizations() where id=principal()"))
      .rowCount
  )
    fail(401, "Federated session required.");
  return user;
}
export function route(
  app: FastifyInstance,
  method: "GET" | "POST",
  url: string,
  permission: string,
  action: string,
  handler: (ctx: Context) => Promise<any>,
  local = false,
) {
  app.route({
    method,
    url: "/api/" + url,
    handler: async (req, reply) => {
      const result = await transaction(pool, async (db) => {
        const user = await identify(db, req);
        const site = z
          .string()
          .regex(/^[a-z0-9-]{0,40}$/)
          .parse(req.headers["x-hospital"] ?? "");
        if ((site && !user.sites.includes(site)) || (!site && local)) {
          await log(db, action, null, "Denied");
          return { forbidden: true };
        }
        await db.query("select set_config('cg.site',$1,true)", [site]);
        track(req, user.org, site);
        if (permission && !can(user.role, permission)) {
          await log(db, action, null, "Denied");
          return { forbidden: true };
        }
        await db.query("savepoint operation");
        try {
          const data = await handler({
            db,
            user,
            site,
            sites: user.sites,
            req,
          });
          const target = (req.params as any)?.id;
          await log(
            db,
            action,
            typeof target === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(target)
              ? target
              : null,
          );
          return { data };
        } catch (error: any) {
          await db.query("rollback to operation");
          await log(db, action, null, "Denied");
          return { error };
        }
      });
      if (result.forbidden) fail(403, "Access denied for this workspace.");
      if (result.error) throw result.error;
      if (url.endsWith(".csv"))
        reply
          .header(
            "Content-Disposition",
            "attachment; filename=caregraph-report.csv",
          )
          .type("text/csv");
      return result.data ?? { ok: true };
    },
  });
}
export const list = z.object({
  q: z.string().trim().max(80).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  department: z.string().max(80).default(""),
});
export async function paged(
  db: DB,
  sql: string,
  values: unknown[],
  page: number,
  order: string,
) {
  const n = values.length;
  const { rows } = await db.query(
    "select *,count(*) over() total from (" +
      sql +
      ") x order by " +
      order +
      " limit 12 offset $" +
      (n + 1),
    [...values, (page - 1) * 12],
  );
  return { rows, total: rows[0]?.total ?? 0, page };
}
