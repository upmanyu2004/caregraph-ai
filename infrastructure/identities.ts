import { roles } from "../packages/auth/index.ts";
import { personas } from "../packages/contracts/personas.ts";
import { connect, transaction } from "../packages/config/db.ts";
import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
const root = process.env.CG_PRIVATE_DIR || ".runtime";
const ids = [...Object.keys(roles), ...Object.keys(personas)].filter(
  (id) => id !== "doctor",
);
const issuer = "http://127.0.0.1:5556/dex";
if (
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "") ||
  process.env.CG_PROFILE === "managed" ||
  process.env.CAREGRAPH_TEST_DB
)
  throw Error("Private fixtures only");
if (process.argv[2] === "--configure") {
  const path = join(root, "dex-private.yaml");
  if (!existsSync(path)) {
    const base = JSON.parse(readFileSync(join(root, "dex.yaml"), "utf8"));
    if (
      base.issuer !== issuer ||
      base.staticPasswords.length !== 1 ||
      base.staticPasswords[0].email !== "clinician@caregraph.invalid"
    )
      throw Error("Unexpected private issuer");
    const dir = join(root, "identities");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    for (const id of ids) {
      const file = join(dir, id);
      if (!existsSync(file))
        writeFileSync(file, randomBytes(24).toString("hex"), {
          flag: "wx",
          mode: 0o600,
        });
      const password = readFileSync(file, "utf8").trim();
      if (!/^[a-f0-9]{48}$/.test(password))
        throw Error("Invalid training credential");
      base.staticPasswords.push({
        email: id + "@caregraph.invalid",
        username: id,
        userID: randomUUID(),
        hash: bcrypt.hashSync(password, 12),
      });
    }
    writeFileSync(path, JSON.stringify(base), { flag: "wx", mode: 0o600 });
  }
  const accounts = JSON.parse(readFileSync(path, "utf8")).staticPasswords;
  if (
    accounts.length !== ids.length + 1 ||
    ids.some(
      (id) =>
        !accounts.some((x: any) => x.email === id + "@caregraph.invalid") ||
        !existsSync(join(root, "identities", id)),
    )
  )
    throw Error("Issuer configuration incomplete");
  console.log("Private identity files ready", accounts.length);
} else if (process.argv[2] === "--bind") {
  const pool = connect(true);
  try {
    await transaction(pool, async (db) => {
      for (const id of ids) {
        const role = personas[id]?.[0] ?? id;
        const site = (
          await db.query(
            "select m.site from membership m join account a on a.id=m.actor and a.org=m.org where a.id=$1 and a.role=$2 and a.org=(select org from hospital where id='central') order by m.site limit 1",
            [id, role],
          )
        ).rows[0]?.site;
        if (!site) throw Error("Fixture assignment requires review for " + id);
        if (
          (
            await db.query(
              "select 1 from audit where target=$1 and action='Private SSO mapped' and decision='Allowed' limit 1",
              [id],
            )
          ).rowCount
        )
          continue;
        const sub = "private-" + id;
        const added = await db.query(
          "insert into federation(issuer,subject,actor) values($1,$2,$3) on conflict(issuer,subject,actor) do nothing",
          [issuer, sub, id],
        );
        if (added.rowCount)
          await db.query(
            "insert into audit(site,actor,action,target,decision) values($1,current_user,'Private SSO mapped',$2,'Allowed')",
            [site, id],
          );
      }
    });
    console.log("Training issuer mappings reconciled");
  } finally {
    await pool.end();
  }
} else throw Error("Choose --configure or --bind");
