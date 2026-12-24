import { personas } from "../packages/contracts/personas.ts";
import { hash } from "../packages/auth/index.ts";
import type { DB } from "../packages/config/db.ts";
export async function provision(db: DB) {
  const secret = process.env.DEMO_PASSWORD;
  if (!secret) throw Error("Missing DEMO_PASSWORD");
  for (const [id, [role, site, label, staff, p]] of Object.entries(personas)) {
    if ((await db.query("select 1 from account where id=$1", [id])).rowCount)
      continue;
    await db.query(
      "insert into account(id,name,role,org,pass) select $1,coalesce((select name from staff where site=h.id and id=$6),(select name from patient where site=h.id and id=$7),$2),$3,h.org,$4 from hospital h where h.id=$5",
      [id, label, role, hash(secret), site, staff, p],
    );
    await db.query(
      "insert into membership select org,$1,id,$3,$4 from hospital where id=$2",
      [id, site, staff, p],
    );
  }
}
