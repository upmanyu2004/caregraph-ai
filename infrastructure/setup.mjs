import { randomBytes } from "node:crypto";
import {
  existsSync,
  writeFileSync,
  readFileSync,
  appendFileSync,
} from "node:fs";
const key = () => randomBytes(24).toString("hex");
if (!existsSync(".env"))
  writeFileSync(
    ".env",
    [
      "DB_PASSWORD=" + key(),
      "APP_PASSWORD=" + key(),
      "DEMO_PASSWORD=" + key(),
      "DEMO_ACCESS=true",
      "DB_HOST=127.0.0.1",
      "DB_PORT=54176",
      "PORT=4430",
      "APP_ORIGIN=http://127.0.0.1:4430",
      "",
    ].join("\n"),
    { flag: "wx", mode: 0o600 },
  );
if (!readFileSync(".env", "utf8").includes("WORKER_PASSWORD="))
  appendFileSync(".env", "\nWORKER_PASSWORD=" + key() + "\n");
console.log("Local settings ready. Keep .env private.");
