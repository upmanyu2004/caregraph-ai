import { connect, transaction } from "../packages/config/db.ts";
import { hash, token } from "../packages/auth/index.ts";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { managed } from "../packages/config/managed.ts";
managed("provision");
const privateSetup = process.argv[2] === "--private";
const id = z.string().regex(/^[a-z0-9-]{1,48}$/);
const record = z
  .object({
    issuer: z.url(),
    subject: z.string().min(1).max(255),
    actor: id,
    site: id,
    staff: z.number().int().positive(),
    role: z.enum(["doctor", "surgeon", "specialist", "nurse"]),
    revoke: z.boolean().default(false),
  })
  .strict();
const input = privateSetup
  ? {
      issuer: "http://127.0.0.1:5556/dex",
      subject: "private-clinician",
      actor: "doctor",
      site: "central",
      staff: 1,
      role: "doctor",
    }
  : JSON.parse(readFileSync(process.argv[2], "utf8"));
const x = record.parse(input);
if (privateSetup && process.env.DEMO_ACCESS !== "true")
  throw Error("Private demonstration only");
if (
  !privateSetup &&
  (!x.issuer.startsWith("https://") || !x.actor.startsWith("sso-"))
)
  throw Error("Use managed issuer and a dedicated sso- login");
const pool = connect(true);
try {
  await transaction(pool, async (db) => {
    const staff = (
      await db.query(
        "select s.name,s.job,h.org from staff s join hospital h on h.id=s.site where s.site=$1 and s.id=$2 for share",
        [x.site, x.staff],
      )
    ).rows[0];
    if (!staff || staff.job !== (x.role === "nurse" ? "Nurse" : "Doctor"))
      throw Error("Staff assignment mismatch");
    const current = (
      await db.query("select * from account where id=$1 for update", [x.actor])
    ).rows[0];
    if (current && (current.org !== staff.org || current.role !== x.role))
      throw Error("Account conflict");
    if (x.revoke) {
      const r = await db.query(
        "delete from federation where actor=$1 and issuer=$2 and subject=$3",
        [x.actor, x.issuer, x.subject],
      );
      if (!r.rowCount) throw Error("Mapping not found");
      await db.query("delete from login_session where actor=$1", [x.actor]);
      await db.query("update account set enabled=false where id=$1", [x.actor]);
    } else {
      if (!current) {
        await db.query(
          "insert into account(id,name,role,org,pass) values($1,$2,$3,$4,$5)",
          [x.actor, staff.name, x.role, staff.org, hash(token())],
        );
        await db.query(
          "insert into membership(org,actor,site,staff_id) values($1,$2,$3,$4)",
          [staff.org, x.actor, x.site, x.staff],
        );
      }
      if (
        !(
          await db.query(
            "select 1 from membership where actor=$1 and site=$2 and staff_id=$3",
            [x.actor, x.site, x.staff],
          )
        ).rowCount
      )
        throw Error("Membership mismatch");
      const linked = await db.query(
        "insert into federation(issuer,subject,actor) values($1,$2,$3) on conflict(issuer,subject,actor) do nothing",
        [x.issuer, x.subject, x.actor],
      );
      if (!linked.rowCount) return;
    }
    await db.query(
      "insert into audit(site,actor,action,target,decision) values($1,current_user,$2,$3,'Allowed')",
      [x.site, x.revoke ? "Federation revoked" : "Federation linked", x.actor],
    );
  });
  console.log("Federation mapping verified");
} finally {
  await pool.end();
}
