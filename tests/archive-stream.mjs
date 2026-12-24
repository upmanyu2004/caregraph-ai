import { test } from "node:test";
import assert from "node:assert/strict";
import {
  saveStream,
  verifyFile,
  prune,
  capture,
  restoreTo,
  seal,
  unseal,
} from "../infrastructure/archive.mjs";
import {
  mkdtempSync,
  rmdirSync,
  unlinkSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  utimesSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
const key = randomBytes(32);
test("streaming archive exceeds 64 MiB, authenticates before restore and discards failed dumps", async () => {
  const dir = mkdtempSync(join(tmpdir(), "cg-archive-")),
    file = join(dir, "large.cgd");
  try {
    async function* chunks() {
      for (let i = 0; i < 67; i++) yield Buffer.alloc(1048576, i);
    }
    const result = await saveStream(file, key, chunks());
    assert.equal(result.bytes, 67 * 1048576);
    await restoreTo(file, key, process.execPath, [
      "-e",
      "let n=0;process.stdin.on('data',c=>n+=c.length).on('end',()=>process.exit(n===67*1048576?0:1))",
    ]);
    await assert.rejects(verifyFile(file, randomBytes(32)));
    const small = join(dir, "small.cgd");
    const data = Buffer.from("fixture");
    await saveStream(small, key, [data]);
    assert.deepEqual(unseal(readFileSync(small), key), data);
    writeFileSync(small, seal(data, key));
    assert.equal((await verifyFile(small, key)).bytes, data.length);
    const buf = readFileSync(small);
    buf[16] ^= 1;
    writeFileSync(small, buf);
    const marker = join(dir, "unexpected");
    await assert.rejects(
      restoreTo(small, key, process.execPath, [
        "-e",
        "require('fs').writeFileSync(process.argv[1],'bad')",
        marker,
      ]),
    );
    assert.ok(!existsSync(marker));
    const failed = join(dir, "failed.cgd");
    await assert.rejects(
      capture(failed, key, process.execPath, [
        "-e",
        "process.stdout.write('partial');process.exitCode=1",
      ]),
    );
    assert.ok(!existsSync(failed));
    assert.equal(readdirSync(dir).length, 2);
  } finally {
    for (const f of readdirSync(dir)) unlinkSync(join(dir, f));
    rmdirSync(dir);
  }
});
test("retention protects the seven newest, young and unrelated files", () => {
  const dir = mkdtempSync(join(tmpdir(), "cg-retain-"));
  try {
    for (let i = 1; i <= 10; i++) {
      const p = join(
        dir,
        "caregraph-2020-01-" +
          String(i).padStart(2, "0") +
          "T14-11-53.000Z.cgd",
      );
      writeFileSync(p, "fixture");
      if (i !== 2) utimesSync(p, 1, 1);
    }
    writeFileSync(join(dir, "notes.txt"), "fixture");
    assert.throws(() => prune(dir, 1));
    prune(dir);
    assert.equal(readdirSync(dir).length, 9);
    assert.ok(existsSync(join(dir, "notes.txt")));
  } finally {
    for (const f of readdirSync(dir)) unlinkSync(join(dir, f));
    rmdirSync(dir);
  }
});
