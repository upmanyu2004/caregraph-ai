import "dotenv/config";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  createReadStream,
  mkdirSync,
  createWriteStream,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import bcrypt from "bcryptjs";
const root = process.env.CG_PRIVATE_DIR || ".runtime";
mkdirSync(root, { recursive: true, mode: 0o700 });
function keep(name, generate) {
  const path = join(root, name);
  if (!existsSync(path))
    writeFileSync(path, generate(), { flag: "wx", mode: 0o600 });
  return readFileSync(path, "utf8").trim();
}
const key = () => randomBytes(32).toString("hex");
const token = keep("oidc-secret", key),
  pw = keep("dex-password", key);
keep("metrics-token", key);
keep("archive-key", key);
if (!process.env.DB_PASSWORD) throw Error("Run setup first");
for (const [name, k] of [
  ["db-password", "DB_PASSWORD"],
  ["api-database", "APP_PASSWORD"],
  ["worker-database", "WORKER_PASSWORD"],
]) {
  if (!process.env[k] || keep(name, () => process.env[k]) !== process.env[k])
    throw Error("Private database credential mismatch");
}
const pacs = keep("pacs-basic", () => "caregraph:" + key());
keep("orthanc.json", () =>
  JSON.stringify({
    Name: "CareGraph",
    StorageDirectory: "/var/lib/orthanc/db",
    IndexDirectory: "/var/lib/orthanc/db",
    RemoteAccessAllowed: true,
    AuthenticationEnabled: true,
    RegisteredUsers: { caregraph: pacs.split(":")[1] },
    DicomServerEnabled: false,
    OverwriteInstances: false,
    DicomWeb: { Enable: true },
  }),
);
keep("dex.yaml", () =>
  JSON.stringify({
    issuer: "http://127.0.0.1:5556/dex",
    storage: { type: "memory" },
    web: { http: "0.0.0.0:5556" },
    oauth2: { skipApprovalScreen: false, responseTypes: ["code"] },
    staticClients: [
      {
        id: "caregraph",
        redirectURIs: ["http://127.0.0.1:4430/api/sso/callback"],
        name: "CareGraph",
        secret: token,
      },
    ],
    enablePasswordDB: true,
    staticPasswords: [
      {
        email: "clinician@caregraph.invalid",
        hash: bcrypt.hashSync(pw, 12),
        username: "Local clinician",
        userID: "9b6aa5d8-6a47-4cf7-bee3-2f8354035fde",
      },
    ],
  }),
);
const path = join(root, "model.gguf");
if (!existsSync(path)) {
  const url =
    "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf";
  const r = await fetch(url);
  if (!r.ok) throw Error("Model download failed");
  await pipeline(r.body, createWriteStream(path + ".partial"));
}
const sha = createHash("sha256");
for await (const buf of createReadStream(
  existsSync(path) ? path : path + ".partial",
))
  sha.update(buf);
if (
  sha.digest("hex") !==
  "74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db"
)
  throw Error("Model integrity failed");
if (!existsSync(path)) renameSync(path + ".partial", path);
console.log("Service configuration ready and model verified");
