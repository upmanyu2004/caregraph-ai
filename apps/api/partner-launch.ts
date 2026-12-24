import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { digest, token } from "../../packages/auth/index.ts";
import { SmartClient } from "../../packages/fhir/smart-client.ts";
import { route, fail, log } from "./core.ts";
import { subject, keyOf } from "./continuity.ts";
export function partner(app: FastifyInstance) {
  const issuer = process.env.CG_SMART_ISSUER;
  const client = issuer
    ? new SmartClient({
        issuer,
        client: z.string().min(1).parse(process.env.CG_SMART_CLIENT),
        authorizationOrigin: z.url().parse(process.env.CG_SMART_AUTH_ORIGIN),
        patientSystem: z.string().min(1).parse(process.env.CG_SMART_MRN_SYSTEM),
        redirect: process.env.APP_ORIGIN + "/partner.html",
      })
    : null;
  route(
    app,
    "POST",
    "partner/:id",
    "document",
    "Partner identity check",
    async (c) => {
      if (!client) return fail(503, "No partner configured.");
      const patient = keyOf(c);
      await subject(c, patient);
      const x = z
        .discriminatedUnion("op", [
          z.object({ op: z.literal("authorize"), confirmed: z.literal(true) }),
          z.object({
            op: z.literal("confirm"),
            state: z.string().length(64),
            code: z.string().min(1).max(2048),
          }),
        ])
        .parse(c.req.body);
      if (x.op === "authorize") {
        const state = token(),
          verifier = token();
        const location = await client
          .launch(state, verifier)
          .catch(() => fail(503, "SMART discovery unavailable."));
        await c.db.query(
          "insert into partner_launch(site,actor,patient,state,session_key,verifier) values($1,principal(),$2,$3,current_setting('cg.key'),$4)",
          [c.site, patient, digest(state), verifier],
        );
        return { location, state };
      }
      const flow = (
        await c.db.query(
          "delete from partner_launch where state=$1 and patient=$2 and site=$3 and created>now()-interval '5 minutes' returning verifier",
          [digest(x.state), patient, c.site],
        )
      ).rows[0];
      if (!flow) return fail(403, "Partner session unavailable.");
      let status = "Unavailable";
      try {
        status = (await client.confirm(
          x.code,
          flow.verifier,
          c.site + "-" + patient,
        ))
          ? "Matched"
          : "Mismatch";
      } catch {}
      await log(
        c.db,
        "Partner identity · " + status,
        String(patient),
        status === "Matched" ? "Allowed" : "Denied",
      );
      return { status };
    },
    true,
  );
}
