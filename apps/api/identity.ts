import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool, identify, log, route, fail } from "./core.ts";
import { transaction } from "../../packages/config/db.ts";
import {
  digest,
  token,
  verify,
  roles,
  hash,
  type Role,
} from "../../packages/auth/index.ts";
import { personas } from "../../packages/contracts/personas.ts";
import { ssoOnly } from "../../packages/config/managed.ts";
const dummy = hash(token());
export function identity(app: FastifyInstance) {
  const demo = !ssoOnly() && process.env.DEMO_ACCESS === "true";
  app.get("/api/demo", async () => ({
    demo,
    sso: !!process.env.CG_OIDC_ISSUER,
    managed: ssoOnly(),
    accounts: demo ? [...Object.keys(roles), ...Object.keys(personas)] : [],
  }));
  app.post(
    "/api/login",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req, reply) => {
      if (ssoOnly()) fail(403, "Federated login required.");
      const { id, password } = z
        .object({
          id: z.string().min(1).max(60),
          password: z.string().max(200).optional(),
        })
        .parse(req.body);
      const key = token();
      await transaction(pool, async (db) => {
        const stored = (await db.query("select credentials($1) pass", [id]))
          .rows[0].pass;
        const attempt =
          password ??
          (demo && (Object.hasOwn(roles, id) || Object.hasOwn(personas, id))
            ? process.env.DEMO_PASSWORD
            : "");
        if (!verify(attempt || "", stored ?? dummy) || !stored)
          fail(401, "Sign-in failed. Check your account or access status.");
        await db.query(
          "insert into login_session(key,actor,expires) values($1,$2,now()+interval '8 hours')",
          [digest(key), id],
        );
        await db.query("select set_config('cg.key',$1,true)", [digest(key)]);
        await log(db, "Sign in");
      });
      reply.setCookie("cg", key, {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.APP_ORIGIN?.startsWith("https://"),
        path: "/",
        maxAge: 28800,
      });
      return { ok: true };
    },
  );
  app.post("/api/logout", async (req, reply) => {
    await transaction(pool, async (db) => {
      await identify(db, req);
      await log(db, "Sign out");
      await db.query("select sign_out()");
    });
    reply.clearCookie("cg", { path: "/" });
    return { ok: true };
  });
  route(app, "GET", "me", "", "Workspace opened", async ({ db, user }) => ({
    ...user,
    managed: ssoOnly(),
    permissions: roles[user.role as Role],
    identities: (await db.query("select * from sso_organizations()")).rows,
    sites: (
      await db.query("select id,name,city,specialty from hospital order by id")
    ).rows,
    departments: (await db.query("select * from department order by name"))
      .rows,
  }));
  route(app, "GET", "access", "access", "Access review", async ({ db }) => ({
    accounts: (
      await db.query(
        "select a.*,r.reviewed,r.reviewer,r.expires,r.expires is null or r.expires<=now() as due from roster() a left join review_dates() r on r.target=a.id order by a.name",
      )
    ).rows,
    roles,
  }));
  route(
    app,
    "POST",
    "review-access/:id",
    "access",
    "Periodic access review",
    async ({ db, req }) => {
      const target = z
        .string()
        .min(1)
        .max(60)
        .parse((req.params as any).id);
      const x = z
        .object({
          role: z.string().min(1).max(50),
          sites: z.array(z.string().min(1).max(40)).min(1).max(200),
          confirmed: z.literal(true),
        })
        .strict()
        .parse(req.body);
      if (
        !(
          await db.query("select review_access($1,$2,$3::text[]) ok", [
            target,
            x.role,
            x.sites,
          ])
        ).rows[0].ok
      )
        fail(
          409,
          "This account is ineligible, already reviewed or its access has changed. Refresh the roster.",
        );
      return { ok: true };
    },
  );
  route(
    app,
    "POST",
    "access/:id",
    "access",
    "Access changed",
    async ({ db, req }) => {
      const id = z
        .string()
        .max(60)
        .parse((req.params as any).id);
      const { op } = z
        .object({ op: z.enum(["enable", "disable", "revoke"]) })
        .parse(req.body);
      if (
        !(await db.query("select access_change($1,$2) ok", [id, op])).rows[0].ok
      )
        fail(403, "This account cannot be managed here.");
      await log(db, "Account " + op, id);
    },
  );
}
