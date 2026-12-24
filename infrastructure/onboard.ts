import { connect, transaction } from "../packages/config/db.ts";
import { provision } from "./site.ts";
import { readFileSync } from "node:fs";
const [file, mode] = process.argv.slice(2);
if (
  !file ||
  !["--check", "--apply"].includes(mode) ||
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.CG_PROFILE === "managed" ||
  process.env.CAREGRAPH_TEST_DB
)
  throw Error(
    "Local synthetic configuration only. Use a JSON file and --check or --apply.",
  );
const p = JSON.parse(readFileSync(file, "utf8"));
const pool = connect(true);
try {
  const r = await transaction(pool, async (db) => {
    await db.query("savepoint prepare");
    const result = await provision(db, p);
    if (mode === "--check") await db.query("rollback to prepare");
    return result;
  });
  console.log(mode === "--check" ? "Validated and rolled back" : "Applied", r);
} finally {
  await pool.end();
}
