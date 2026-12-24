import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
export const token = () => randomBytes(32).toString("hex");
export const digest = (key: string) =>
  createHash("sha256").update(key).digest("hex");
export const hash = (password: string, salt = token()) =>
  salt +
  ":" +
  scryptSync(password, salt, 64, { N: 32768, maxmem: 67108864 }).toString(
    "hex",
  );
export function verify(password: string, stored: string) {
  return timingSafeEqual(
    Buffer.from(hash(password, stored.split(":")[0])),
    Buffer.from(stored),
  );
}
export const roles = {
  platform: ["metrics", "directory", "audit"],
  organization: ["metrics", "directory", "audit", "access", "supplies"],
  hospital: [
    "metrics",
    "directory",
    "audit",
    "settlements",
    "supplies",
    "people",
  ],
  director: ["metrics", "directory", "rules"],
  doctor: ["patients", "chart", "schedule", "document", "procedures", "safety"],
  specialist: [
    "patients",
    "chart",
    "schedule",
    "document",
    "procedures",
    "safety",
  ],
  surgeon: [
    "patients",
    "chart",
    "schedule",
    "document",
    "procedures",
    "safety",
  ],
  nurse: ["patients", "chart", "nursing"],
  reception: ["patients", "register", "schedule"],
  laboratory: ["lab"],
  radiology: ["imaging", "procedures"],
  pharmacy: ["pharmacy"],
  billing: ["billing", "settlements"],
  insurance: ["claims"],
  inventory: ["stock", "supplies"],
  hr: ["directory", "people"],
  emergency: ["emergency"],
  coordinator: ["referral"],
  engineer: ["integration", "rules"],
  auditor: ["audit", "safety", "oversight"],
  patient: ["self"],
} as const;
export type Role = keyof typeof roles;
export function can(role: Role, permission: string) {
  return (roles[role] as readonly string[]).includes(permission);
}
