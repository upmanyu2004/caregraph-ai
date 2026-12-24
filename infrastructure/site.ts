import { z } from "zod";
import type { DB } from "../packages/config/db.ts";
const id = z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  label = z.string().trim().min(2).max(90);
const site = z
  .object({
    organization: id,
    newOrganization: label.optional(),
    site: id,
    hospital: label,
    city: label,
    specialty: label,
    tariffPaise: z.number().int().nonnegative().max(10000000),
    departments: z.array(label).min(1).max(80),
    administrator: id.optional(),
  })
  .strict();
export async function provision(db: DB, raw: unknown) {
  const p = site.parse(raw);
  if (
    new Set(p.departments.map((x) => x.toLowerCase())).size !==
    p.departments.length
  )
    throw Error("Duplicate department");
  if (p.newOrganization)
    await db.query("insert into organization(id,name) values($1,$2)", [
      p.organization,
      p.newOrganization,
    ]);
  if (!p.administrator && !p.newOrganization)
    throw Error("Select an existing organization administrator");
  if (
    p.administrator &&
    !(
      await db.query(
        "select 1 from account where id=$1 and role='organization' and org=$2 and enabled for update",
        [p.administrator, p.organization],
      )
    ).rowCount
  )
    throw Error("Administrator assignment does not match");
  await db.query("insert into hospital values($1,$2,$3,$4,$5,$6,$7)", [
    p.site,
    p.organization,
    p.hospital,
    p.city,
    p.specialty,
    "INR",
    p.tariffPaise,
  ]);
  for (const [i, name] of p.departments.entries())
    await db.query("insert into department values($1,$2,$3)", [
      p.site,
      i + 1,
      name,
    ]);
  if (p.administrator)
    await db.query("insert into membership(org,actor,site) values($1,$2,$3)", [
      p.organization,
      p.administrator,
      p.site,
    ]);
  await db.query(
    "insert into audit(site,actor,action,target,decision) values($1,current_user,'Provisioned hospital',$2,'Allowed')",
    [p.site, p.administrator ?? p.organization],
  );
  return {
    site: p.site,
    departments: p.departments.length,
    administrator: p.administrator ?? null,
  };
}
