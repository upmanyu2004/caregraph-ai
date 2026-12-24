import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  renameSync,
  chmodSync,
  createWriteStream,
} from "node:fs";
import { pipeline } from "node:stream/promises";
const destination = "/data/model.gguf";
const digest =
  "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db";
async function verified(file) {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest("hex") === digest;
}
if (!existsSync(destination) || !(await verified(destination))) {
  const tmp = destination + ".partial";
  await pipeline(
    createReadStream("/source/model.gguf"),
    createWriteStream(tmp, { mode: 0o600 }),
  );
  if (!(await verified(tmp))) throw Error("Unexpected weight digest");
  chmodSync(tmp, 0o444);
  renameSync(tmp, destination);
}
console.log("Pinned model verified on the private Docker volume");
