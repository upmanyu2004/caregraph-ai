import "dotenv/config";
import pg from "pg";
import { secret } from "./services.ts";
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
export function connect(owner = false) {
  const user = owner ? "caregraph_owner" : "caregraph_app";
  return new pg.Pool({
    user,
    password: owner
      ? secret("DB_PASSWORD") || process.env.DB_PASSWORD
      : secret("APP_PASSWORD") || process.env.APP_PASSWORD,
    ssl: process.env.CG_DB_CA_FILE
      ? { ca: secret("CG_DB_CA"), rejectUnauthorized: true }
      : undefined,
    database: process.env.CAREGRAPH_TEST_DB || "caregraph",
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 54176),
    max: 10,
    connectionTimeoutMillis: 5000,
    options: "-c timezone=Asia/Kolkata -c statement_timeout=20000",
  });
}
export type DB = pg.PoolClient;
export async function transaction<T>(
  pool: pg.Pool,
  work: (db: DB) => Promise<T>,
) {
  const db = await pool.connect();
  try {
    await db.query("begin");
    const value = await work(db);
    await db.query("commit");
    return value;
  } catch (e) {
    await db.query("rollback");
    throw e;
  } finally {
    db.release();
  }
}
