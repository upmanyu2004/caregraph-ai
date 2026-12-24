import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  statSync,
} from "node:fs";

import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
export function seal(data, key) {
  if (key.length !== 32) throw Error("Backup key must be 32 bytes");
  const iv = randomBytes(12),
    format = Buffer.from("CGD1");
  const enc = createCipheriv("aes-256-gcm", key, iv);
  enc.setAAD(format);
  return Buffer.concat([
    format,
    iv,
    enc.update(data),
    enc.final(),
    enc.getAuthTag(),
  ]);
}
export function unseal(data, key) {
  if (
    key.length !== 32 ||
    data.length < 33 ||
    data.subarray(0, 4).toString() !== "CGD1"
  )
    throw Error("Invalid backup format");
  const dec = createDecipheriv("aes-256-gcm", key, data.subarray(4, 16));
  dec.setAAD(data.subarray(0, 4));
  dec.setAuthTag(data.subarray(-16));
  return Buffer.concat([dec.update(data.subarray(16, -16)), dec.final()]);
}
import {
  createReadStream,
  createWriteStream,
  readdirSync,
  openSync,
  closeSync,
  readSync,
  unlinkSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";

export async function* decryptFile(file, key) {
  const len = statSync(file).size;
  if (len < 33) throw Error("Invalid archive");
  const fd = openSync(file, "r"),
    prefix = Buffer.alloc(16),
    tag = Buffer.alloc(16);
  try {
    if (
      readSync(fd, prefix, 0, 16, 0) !== 16 ||
      readSync(fd, tag, 0, 16, len - 16) !== 16 ||
      prefix.subarray(0, 4).toString() !== "CGD1"
    )
      throw Error("Invalid header");
  } finally {
    closeSync(fd);
  }
  const decipher = createDecipheriv("aes-256-gcm", key, prefix.subarray(4));
  decipher.setAAD(prefix.subarray(0, 4));
  decipher.setAuthTag(tag);
  for await (const part of createReadStream(file, { start: 16, end: len - 17 }))
    yield decipher.update(part);
  yield decipher.final();
}
export async function verifyFile(file, key) {
  const digest = createHash("sha256");
  let bytes = 0;
  for await (const chunk of decryptFile(file, key)) {
    digest.update(chunk);
    bytes += chunk.length;
  }
  return { bytes, hash: digest.digest("hex") };
}
// A process must exit successfully as well as close stdout. This prevents
// committing a valid encrypted prefix of a failed dump.
export async function saveStream(file, key, input, validated = async () => {}) {
  const iv = randomBytes(12),
    magic = Buffer.from("CGD1"),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(magic);
  const digest = createHash("sha256");
  let bytes = 0;
  const tmp = file + "." + randomBytes(8).toString("hex") + ".tmp";
  async function* encrypted() {
    yield Buffer.concat([magic, iv]);
    for await (const part of input) {
      bytes += part.length;
      digest.update(part);
      yield cipher.update(part);
    }
    if (!bytes) throw Error("Empty input");
    await validated();
    yield Buffer.concat([cipher.final(), cipher.getAuthTag()]);
  }
  try {
    await pipeline(
      Readable.from(encrypted()),
      createWriteStream(tmp, { flags: "wx", mode: 0o600, flush: true }),
    );
    const checked = await verifyFile(tmp, key);
    if (checked.hash !== digest.digest("hex") || checked.bytes !== bytes)
      throw Error("Archive mismatch");
    renameSync(tmp, file);
    return checked;
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {}
    throw e;
  }
}
export async function capture(file, key, bin, args, env = process.env) {
  const child = spawn(bin, args, {
    env,
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 900000,
    windowsHide: true,
  });
  const completed = once(child, "close").then(
    ([code]) => code === 0,
    () => false,
  );
  try {
    return await saveStream(file, key, child.stdout, async () => {
      if (!(await completed)) throw Error("Source process failed");
    });
  } finally {
    if (child.exitCode === null) child.kill();
  }
}
export async function restoreTo(file, key, bin, args, env = process.env) {
  // Authenticate the whole archive before the destination accepts any input.
  await verifyFile(file, key);
  const child = spawn(bin, args, {
    env,
    stdio: ["pipe", "ignore", "ignore"],
    timeout: 900000,
    windowsHide: true,
  });
  const completed = once(child, "close").then(
    ([code]) => code === 0,
    () => false,
  );
  try {
    await pipeline(Readable.from(decryptFile(file, key)), child.stdin);
    if (!(await completed)) throw Error("Destination process failed");
  } finally {
    if (child.exitCode === null) child.kill();
  }
}
const pattern = /^caregraph-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.cgd$/;
export function prune(out, days = 14, now = Date.now()) {
  if (!Number.isInteger(days) || days < 7 || days > 3650)
    throw Error("Retention must be 7 to 3650 days");
  const items = readdirSync(out, { withFileTypes: true })
    .filter((x) => x.isFile() && pattern.test(x.name))
    .map((x) => x.name)
    .sort()
    .reverse();
  for (const file of items.slice(7)) {
    const path = join(out, file);
    if (now - statSync(path).mtimeMs > days * 86400000) unlinkSync(path);
  }
}
async function backup() {
  const key = Buffer.from(
    readFileSync("/run/archive-key", "utf8").trim(),
    "hex",
  );
  const password = readFileSync("/run/db-password", "utf8").trim();
  const out = "/backups";
  mkdirSync(out, { recursive: true, mode: 0o700 });
  const name =
    "caregraph-" + new Date().toISOString().replaceAll(":", "-") + ".cgd";
  const file = join(out, name);
  const result = await capture(
    file,
    key,
    "pg_dump",
    [
      "-h",
      "db",
      "-d",
      "caregraph",
      "-U",
      "caregraph_owner",
      "--no-password",
      "--format=custom",
    ],
    { ...process.env, PGPASSWORD: password },
  );
  const marker = join(out, "last-success");
  writeFileSync(marker + ".new", name, { mode: 0o600, flush: true });
  renameSync(marker + ".new", marker);
  console.log("Encrypted snapshot committed", result.bytes);
  prune(out, Number(process.env.CG_RETAIN_DAYS || 14));
}
// A Docker daemon restart does not wait for the database health check.
export function scheduleSnapshots(run, onFailure, timer = setTimeout, signal) {
  let pending;
  signal?.addEventListener("abort", () => clearTimeout(pending), {
    once: true,
  });
  let backoff = 60000;
  async function attempt() {
    if (signal?.aborted) return;
    let delay = 86400000;
    try {
      await run();
      backoff = 60000;
    } catch {
      delay = backoff;
      backoff = Math.min(backoff * 2, 900000);
      onFailure(delay);
    }
    if (!signal?.aborted) pending = timer(attempt, delay);
  }
  return attempt();
}
if (resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--health")) {
    const marker = readFileSync("/backups/last-success", "utf8");
    if (
      !/^caregraph-[0-9TZ.\-]+\.cgd$/.test(marker) ||
      Date.now() - statSync(join("/backups", marker)).mtimeMs > 26 * 3600000
    )
      process.exitCode = 1;
  } else {
    if (process.argv.includes("--once")) {
      try {
        await backup();
      } catch {
        console.error(
          "Snapshot failed. Check backup destination and database connectivity.",
        );
        process.exitCode = 1;
      }
    } else {
      const drain = new AbortController();
      for (const event of ["SIGTERM", "SIGINT"])
        process.once(event, () => drain.abort());
      scheduleSnapshots(
        backup,
        (delay) => {
          console.error(
            "Snapshot failed. Retrying in " +
              delay / 1000 +
              " seconds. Check backup destination and database connectivity.",
          );
        },
        setTimeout,
        drain.signal,
      );
    }
  }
}
