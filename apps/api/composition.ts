import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { route, fail } from "./core.ts";
import { key, keyOf, subject } from "./continuity.ts";
import { trainingTemplate } from "../../packages/fhir/composition.ts";
export function compositions(app: FastifyInstance) {
  route(
    app,
    "POST",
    "composition/:id",
    "document",
    "Local composition mapping",
    async (c) => {
      if (process.env.CG_PROFILE === "managed")
        return fail(403, "Training template only.");
      const p = await subject(c, keyOf(c));
      const x = z
        .object({
          resource: z.string().regex(/^[a-zA-Z0-9.-]{1,64}$/),
          revision: key,
          confirmed: z.literal(true),
        })
        .strict()
        .parse(c.req.body);
      const values = [c.site, x.resource, x.revision];
      const row = (
        await c.db.query(
          "select * from resource where site=$1 and id=$2 and revision=$3 and patient=$4 and kind='Observation'",
          [...values, p.id],
        )
      ).rows[0];
      if (
        !row ||
        row.body.subject?.reference !== "Patient/" + c.site + "-" + p.id ||
        row.body.encounter?.reference !==
          "Encounter/" + c.site + "-" + row.encounter
      )
        return fail(404, "Scoped measurement unavailable.");
      const result = await trainingTemplate.toComposition(row.body);
      await c.db.query(
        "insert into mapped_composition(site,resource,revision,author,body) values($1,$2,$3,principal(),$4) on conflict do nothing",
        [...values, result],
      );
      return (
        (
          await c.db.query(
            "select resource,revision,author,created,body from mapped_composition where site=$1 and resource=$2 and revision=$3",
            values,
          )
        ).rows[0] ?? fail(403, "Mapped record unavailable.")
      );
    },
    true,
  );
}
