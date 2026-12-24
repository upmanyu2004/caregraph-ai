import { connect, transaction } from "../packages/config/db.ts";
import { hash, roles } from "../packages/auth/index.ts";
import { readFileSync } from "node:fs";
import { provision } from "./personas.ts";
if (process.env.CG_PROFILE === "managed")
  throw Error("Synthetic seeding disabled in managed environments");
const pool = connect(true);
try {
  await transaction(pool, async (db) => {
    await db.query("select pg_advisory_xact_lock(442010)");
    if ((await db.query("select 1 from seed_info")).rowCount) {
      await provision(db);
      console.log("Existing dataset preserved");
      return;
    }
    const day = process.env.SEED_DATE || null;
    await db.query(
      "insert into seed_info values(coalesce($1::date,current_date))",
      [day],
    );
    await db.query(readFileSync("infrastructure/seed.sql", "utf8"));
    const secret = process.env.DEMO_PASSWORD;
    if (!secret) throw Error("DEMO_PASSWORD required");
    const names = [
      "Arjun Desai",
      "Ananya Rao",
      "Dev Malhotra",
      "Dr. Neha Joshi",
      "Dr. Aditi Rao",
      "Dr. Rohan Mehta",
      "Dr. Kavya Bose",
      "Mira Sen",
      "Tara Shah",
      "Vihaan Gupta",
      "Dr. Arya Patel",
      "Jai Kumar",
      "Nia Roy",
      "Maya Singh",
      "Riya Joshi",
      "Neil Menon",
      "Diya Sinha",
      "Aarav Bose",
      "Aisha Khan",
      "Kabir Shah",
      "Anika Nair",
    ];
    for (const [i, role] of Object.keys(roles).entries()) {
      const staff =
        (
          { doctor: 1, specialist: 2, surgeon: 3, nurse: 21 } as Record<
            string,
            number
          >
        )[role] ?? null;
      await db.query(
        "insert into account(id,name,role,org,pass) values($1,$2,$1,'caregraph',$3)",
        [role, names[i], hash(secret)],
      );
      await db.query(
        "insert into membership select org,$1,id,$2,$3 from hospital where $4 or id='central'",
        [
          role,
          staff,
          role === "patient" ? 1 : null,
          ["organization", "platform", "auditor", "engineer"].includes(role),
        ],
      );
    }
    await provision(db);
    // Report queries must have current statistics immediately after the bulk import.
    await db.query(
      "analyze hospital,department,staff,account,membership,patient,encounter,invoice,payment,bed,room,ward,orders,stock,claim,audit,resource",
    );
    console.log(
      "Seeded 21 roles and all clinical fixtures",
      (await db.query("select * from seed_info")).rows,
    );
  });
} finally {
  await pool.end();
}
