import { readFileSync, readdirSync } from "node:fs";
import { connect, transaction } from "../packages/config/db.ts";
import { digest } from "../packages/auth/index.ts";
import { managed } from "../packages/config/managed.ts";
import { secret as fileSecret } from "../packages/config/services.ts";
managed("migrate");
const pool = connect(true);
try {
  await transaction(pool, async (db) => {
    await db.query("select pg_advisory_xact_lock(442010)");
    const secret = fileSecret("APP_PASSWORD") || process.env.APP_PASSWORD;
    if (!secret || !/^[0-9a-f]{48}$/.test(secret))
      throw Error("Generate .env with npm run setup");
    if (
      !(await db.query("select 1 from pg_roles where rolname='caregraph_app'"))
        .rowCount
    )
      await db.query(
        "create role caregraph_app login password '" + secret + "'",
      );
    await db.query(
      "create table if not exists migrations(file text primary key,checksum text not null,applied timestamptz default now())",
    );
    for (const file of readdirSync("infrastructure/sql")
      .sort()
      .filter((x) => x.endsWith(".sql"))) {
      const sql = readFileSync("infrastructure/sql/" + file, "utf8").replaceAll(
        "\r\n",
        "\n",
      );
      const prev = (
        await db.query("select checksum from migrations where file=$1", [file])
      ).rows[0];
      if (prev) {
        if (prev.checksum !== digest(sql))
          throw Error("Migration changed: " + file);
        continue;
      }
      await db.query(sql);
      await db.query("insert into migrations(file,checksum) values($1,$2)", [
        file,
        digest(sql),
      ]);
      console.log("Applied", file);
    }
    const worker = fileSecret("WORKER_PASSWORD") || process.env.WORKER_PASSWORD;
    if (worker && /^[0-9a-f]{48}$/.test(worker))
      await db.query(
        "alter role caregraph_worker login password '" + worker + "'",
      );
  });
} finally {
  await pool.end();
}
