import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { pool, log, route, fail } from "./core.ts";
import { token, digest, hash } from "../../packages/auth/index.ts";
const role = z.enum(["coordinator", "inventory", "insurance", "billing", "hr"]);
const login = z.string().regex(/^local-[a-z0-9-]{3,30}$/);
export function invitations(app: FastifyInstance) {
  route(
    app,
    "GET",
    "invitations",
    "access",
    "Delegated users",
    async ({ db }) => ({
      grants: role.options,
      items: (
        await db.query(
          "select id,site,login,display_name,capability,expires,used_at from invitation where cancelled_at is null and (used_at is not null or expires>now()) order by expires desc",
        )
      ).rows,
    }),
  );
  route(
    app,
    "POST",
    "invitations",
    "access",
    "Invitation issued",
    async (c) => {
      const x = z
        .object({
          login,
          name: z.string().trim().min(2).max(90),
          role,
          confirmed: z.literal(true),
        })
        .strict()
        .parse(c.req.body);
      const secret = token();
      const id = (
        await c.db.query("select issue_invitation($1,$2,$3,$4,$5) id", [
          c.site,
          x.login,
          x.name,
          x.role,
          digest(secret),
        ])
      ).rows[0].id;
      if (!id) fail(409, "Account name unavailable.");
      await log(c.db, "Invitation for " + x.role, id);
      return { code: secret, id, login: x.login };
    },
    true,
  );
  route(
    app,
    "POST",
    "invitations/:id",
    "access",
    "Delegation changed",
    async (c) => {
      const { action } = z
        .object({
          action: z.union([role, z.literal("Cancel")]),
          confirmed: z.literal(true),
        })
        .strict()
        .parse(c.req.body);
      const id = z.uuid().parse((c.req.params as any).id);
      if (
        !(
          await c.db.query("select change_invitation($1,$2,$3) ok", [
            c.site,
            id,
            action,
          ])
        ).rows[0].ok
      )
        fail(409, "This invitation or grant is unavailable.");
      await log(c.db, "Delegation · " + action, id);
    },
    true,
  );
  app.post(
    "/api/enroll",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req) => {
      const x = z
        .object({
          login,
          code: z.string().regex(/^[a-f0-9]{64}$/),
          password: z.string().min(15).max(150),
        })
        .strict()
        .parse(req.body);
      if (
        !(
          await pool.query("select redeem_invitation($1,$2,$3) ok", [
            digest(x.code),
            x.login,
            hash(x.password),
          ])
        ).rows[0].ok
      )
        fail(400, "Invalid or expired invitation.");
      return { ok: true };
    },
  );
}
