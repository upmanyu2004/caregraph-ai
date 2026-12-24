import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { graph, evaluate } from "../../packages/workflows/index.ts";
import { route, type Context, log } from "./core.ts";
import { allow, rows, exec } from "./enterprise.ts";
import { key, keyOf, blocked, prose } from "./continuity.ts";
async function run(c: Context, r: any, mode: string) {
  const inputs = await rows(c, "select * from workflow_inputs($1,$2)", [
    r.rule,
  ]);
  const results = evaluate(graph.parse(r.graph), inputs, Date.now());
  const run = await exec(
    c,
    "insert into rule_run(site,rule,version,actor,mode,results) values($1,$2,$3,principal(),$4,$5) returning id",
    [r.rule, r.version, mode, JSON.stringify(results)],
  );
  if (mode === "Execute")
    for (const x of results.filter((x) => x.action === "Review")) {
      const item = (
        await rows(
          c,
          "insert into review_item(site,run,reviewer,ref,explanation) values($1,$2,'director',$3,$4) on conflict do nothing returning id",
          [run.id, x.source, x.explanation],
        )
      )[0];
      if (item && r.graph.notify)
        await rows(c, "select task_notice($1,$2)", [item.id]);
    }
  return { id: run.id, results };
}
export async function onImport(c: Context) {
  for (const r of await rows(
    c,
    "select * from rule_version where site=$1 and state='Active' and rule='Imported observation'",
  ))
    await run(c, r, "Execute");
}
export function intelligence(app: FastifyInstance) {
  route(
    app,
    "GET",
    "rules",
    "rules",
    "Workflow review",
    async (c) => ({
      rules: await rows(
        c,
        "select * from rule_version where site=$1 order by created desc",
      ),
      runs: await rows(
        c,
        "select * from rule_run where site=$1 order by id desc limit 15",
      ),
      tasks: await rows(
        c,
        "select i.*,r.rule,r.version,r.executed from review_item i join rule_run r on r.site=i.site and r.id=i.run where i.site=$1 order by i.id desc limit 200",
      ),
    }),
    true,
  );
  route(
    app,
    "POST",
    "rules",
    "integration",
    "Workflow draft",
    async (c) => {
      const g = graph.parse(c.req.body);
      await c.db.query("select pg_advisory_xact_lock(hashtext($1))", [
        c.site + g.rule,
      ]);
      return exec(
        c,
        "insert into rule_version(site,rule,version,graph,author,state) select $1,$2,coalesce(max(version),0)+1,$3,principal(),'Draft' from rule_version where site=$1 and rule=$2 returning version",
        [g.rule, g],
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "rules/:id",
    "rules",
    "Workflow state",
    async (c) => {
      const { rule, op } = z
        .object({
          rule: z.string().max(60),
          op: z.enum(["Simulate", "Activate", "Execute"]),
        })
        .parse(c.req.body);
      await c.db.query("select pg_advisory_xact_lock(hashtext($1))", [
        c.site + rule,
      ]);
      const r = (
        await rows(
          c,
          "select * from rule_version where site=$1 and rule=$2 and version=$3 for update",
          [rule, keyOf(c)],
        )
      )[0];
      if (!r) blocked();
      await log(c.db, op + " " + rule, String(r.version));
      if (op === "Simulate" && r.state === "Draft") {
        const result = await run(c, r, "Simulate");
        await rows(
          c,
          "update rule_version set state='Simulated' where site=$1 and rule=$2 and version=$3",
          [rule, r.version],
        );
        return result;
      }
      if (
        op === "Activate" &&
        r.state === "Simulated" &&
        r.author !== c.user.id
      ) {
        allow(c, "director");
        await rows(
          c,
          "update rule_version set state='Retired' where site=$1 and rule=$2 and state='Active'",
          [rule],
        );
        await rows(
          c,
          "update rule_version set state='Active',reviewer=principal() where site=$1 and rule=$2 and version=$3",
          [rule, r.version],
        );
        return;
      }
      if (op === "Execute" && r.state === "Active") return run(c, r, "Execute");
      blocked(
        "Simulate a draft first, then have a different reviewer activate it.",
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "reviews/:id",
    "rules",
    "Workflow resolution",
    async (c) => {
      allow(c, "director");
      const { decision } = z.object({ decision: prose }).parse(c.req.body);
      await exec(
        c,
        "update review_item set decision=$3,at=now() where site=$1 and id=$2 and reviewer=principal() and decision is null returning id",
        [keyOf(c), decision],
      );
    },
    true,
  );
}
