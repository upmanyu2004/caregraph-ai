import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { modes } from "../packages/ai/index.ts";
import { rules } from "../packages/workflows/index.ts";
import { vitals } from "../packages/fhir/index.ts";

const slot = {
  "room?": "Theatre 1|Theatre 2|CT|MRI|X-ray|Ultrasound",
  "starts?": "date-time",
  "minutes?": "id",
  "team?": "id[]",
};
const fields = {
  "composition/{id}": { resource: "string", revision: "id", confirmed: "true" },
  payroll: {
    op: "Prepare|Approve",
    period: "date",
    "rate?": "integer",
    confirmed: "true",
  },
  "training-payer/{id}": { confirmed: "true" },
  "reconcile/{id}": { confirmed: "true" },
  "dicom/{id}": { file: "string", confirmed: "true" },
  "preview/{id}": { uid: "string", "index?": "integer" },
  "images/{id}": {
    title: "string",
    image: { width: "id", height: "id", pixels: "string" },
    confirmed: "true",
  },
  "review-access/{id}": {
    role: "string",
    sites: "string[]",
    confirmed: "true",
  },
  "partner/{id}": [
    { op: "=authorize", confirmed: "true" },
    { op: "=confirm", state: "string", code: "string" },
  ],
  invitations: {
    login: "string",
    name: "string",
    role: "inventory|insurance|coordinator|hr|billing",
    confirmed: "true",
  },
  "invitations/{id}": {
    action: "inventory|insurance|coordinator|hr|billing|Cancel",
    confirmed: "true",
  },
  matches: { patient: "id", candidate: "id", reason: "string" },
  "matches/{id}": {
    state: "Merged|Rejected|Reversed",
    decision: "string",
    reviewed: "true",
  },
  templates: { specialty: "string", prompts: "soap" },
  "documents/{id}": { title: "string", body: "string" },
  consent: {
    purpose: "Referral|Caregiver|Messaging",
    recipient: "string",
    granted: "boolean",
  },
  "inbox/{id}": { state: "Acknowledged|Done" },
  preferences: {
    reminders: "boolean",
    channel: "In app|Email|SMS|Sandbox SMS|Sandbox email",
  },
  "assistant/{id}": {
    mode: modes.join("|"),
    "question?": "string",
    "file?": "uuid",
    "encounter?": "id",
  },
  "assistant-report": { from: "date", to: "date", department: "string" },
  supplies: { item: "id", dept: "id", qty: "id" },
  "supplies/{id}": {
    op: "Approve|Reject|Purchase|Receive|Issue",
    "supplier?": "string",
    "cost?": "cash",
  },
  warehouse: [
    {
      op: "=Register",
      name: "string",
      lot: "string",
      threshold: "id",
      expires: "date",
    },
    { op: "=Adjust", item: "id", qty: "integer", reason: "string" },
    { op: "=Send", item: "id", qty: "id", destination: "string" },
    { op: "=Accept", shipment: "id" },
    { op: "=Maintenance", item: "id", service: "string", due: "date" },
  ],
  people: [
    {
      kind: "=Hire",
      name: "string",
      dept: "id",
      job: "Doctor|Nurse|Technician|Administrator",
      shift: "string",
    },
    {
      kind: "=Contract",
      staff: "id",
      credential: "string",
      expires: "date",
      salary: "cash",
    },
    {
      kind: "Leave|Attendance|Shift",
      staff: "id",
      starts: "date",
      ends: "date",
      detail: "string",
    },
  ],
  "people/{id}": { approve: "boolean" },
  insurance: [
    {
      op: "=Coverage",
      patient: "id",
      provider: "string",
      policy: "string",
      expires: "date",
    },
    {
      op: "=Request",
      coverage: "id",
      invoice: "id",
      amount: "cash",
      support: "string",
    },
  ],
  "insurance/{id}": {
    op: "Preauthorize|Submit|Approve|Reject|Settle",
    "reason?": "string",
  },
  referrals: {
    patient: "id",
    destination: "string",
    reason: "string",
    summary: "string",
    selected: "string[]",
    "files?": "uuid[]",
    confirmed: "true",
  },
  "referrals/{id}": {
    op: "Accept|Reject|Schedule|Complete",
    "starts?": "date-time",
    "feedback?": "string",
    confirmed: "true",
  },
  "coordination/{id}": { confirmed: "true" },
  imports: {
    source: "FHIR|HL7|CSV|JSON|External",
    envelope: "string",
    raw: "string",
  },
  "imports/{id}": {},
  connectors: [
    { source: "FHIR|HL7|CSV|JSON|External", enabled: "boolean" },
    { alias: "string", metric: Object.keys(vitals).join("|") },
  ],
  "matching/{id}": {
    decision: "Match|Reject",
    "patient?": "id",
    confirmed: "true",
  },
  "smart/authorize": {
    patient: "id",
    challenge: "string",
    scope: "=patient/Patient.r",
    client: "=caregraph-sandbox",
  },
  "smart/token": { code: "string", verifier: "string" },
  "cds-services/documentation-review": {
    hook: "=patient-view",
    context: { patientId: "id" },
  },
  "instrument/{id}": { reading: "string", confirmed: "true" },
  "bedside/{id}": {
    "pack?": "string",
    "band?": "string",
    kind: "Transfer|Shift note|Handover|Administration|Fluid balance|Escalation|Care activity|Discharge plan|Treatment note",
    "bed?": "id",
    "nurse?": "id",
    "order?": "id",
    "lot?": "string",
    "verified?": "true",
    "intake?": "number",
    "output?": "number",
    detail: "string",
  },
  "beds/{id}": { state: "Available|Reserved|Maintenance|Cleaning" },
  "returns/{id}": { reason: "string", confirmed: "true" },
  "corrections/{id}": { value: "number", reason: "string", confirmed: "true" },
  "adjustments/{id}": {
    kind: "Refund|Discount",
    amount: "cash",
    reason: "string",
  },
  "adjustments/{id}/review": { approve: "boolean" },
  rates: {
    service:
      "Consultation|Admission|Blood glucose|HbA1c|Demo medication A|Demo medication B|Procedure|Surgery|Imaging",
    amount: "cash",
  },
  rules: {
    rule: rules.join("|"),
    hours: "integer",
    "criteria?": "All|Missing only|Complete only",
    "stage?": "Any|Offered|Accepted|Scheduled",
    missing: "Review|Record gap",
    notify: "boolean",
  },
  "rules/{id}": { rule: rules.join("|"), op: "Simulate|Activate|Execute" },
  "reviews/{id}": { decision: "string" },
  safety: { patient: "id", reason: "string", confirmed: "true" },
  "safety/{id}": {
    resolution: "Reviewed|Escalated",
    detail: "string",
    confirmed: "true",
  },
  procedures: {
    kind: "Surgery|Imaging",
    encounter: "id",
    service: "string",
    indication: "string",
    ...slot,
  },
  "procedures/{id}": {
    op: "Schedule|Cancel|Prepare|Document|Finalize",
    "report?": "string",
    "anesthesia?": "string",
    "postop?": "string",
    "uid?": "string",
    "recovery?": "id",
    "equipment?": "true",
    "preop?": "true",
    confirmed: "true",
    ...slot,
  },
  emergency: {
    patient: "id",
    arrival: "string",
    triage: "string",
    note: "string",
    confirmed: "true",
  },
  "emergency/{id}": {
    op: "Rapid lab|Bed|Note|Admit|Transfer|Close",
    "bed?": "id",
    "detail?": "string",
    confirmed: "true",
  },
};
export function extend(spec, schema) {
  const paths = spec.paths;
  const body = (x) => {
    if (Array.isArray(x)) return { oneOf: x.map(body) };
    if (typeof x === "object")
      return {
        type: "object",
        properties: Object.fromEntries(
          Object.entries(x).map(([k, v]) => [k.replace("?", ""), body(v)]),
        ),
        required: Object.keys(x).filter((k) => !k.endsWith("?")),
      };
    if (x.endsWith("[]")) return { type: "array", items: body(x.slice(0, -2)) };
    if (x.startsWith("=")) return { type: "string", const: x.slice(1) };
    if (x === "cash")
      return {
        type: "string",
        description: "Decimal rupees, up to two fractional digits",
      };
    if (x === "date-time") return { type: "string", format: x };
    return schema(x);
  };
  const enroll = structuredClone(paths["/login"].post);
  enroll.operationId = "post_enroll";
  enroll.summary = "Redeem a local single-use invitation";
  enroll.requestBody.content["application/json"].schema = body({
    login: "string",
    code: "string",
    password: "string",
  });
  enroll.responses["200"] = {
    description: "Account created. Sign in separately.",
  };
  paths["/enroll"] = { post: enroll };
  const seen = new Set(["/login", "/logout", "/demo", "/health", "/enroll"]);
  for (const [path, method, note] of [
    ["/ready", "get", "Database and private dependency readiness"],
    ["/metrics", "get", "Authenticated Prometheus counters"],
    ["/sso/start", "get", "Begin authorization with the configured provider"],
    [
      "/sso/callback",
      "get",
      "Complete authorization with nonce and browser state checks",
    ],
    ["/sso/switch", "post", "Switch mapped organization and rotate session"],
  ]) {
    seen.add(path);
    const op = structuredClone(
      method === "post" ? paths["/logout"].post : paths["/health"].get,
    );
    op.summary = note;
    op.operationId = method + path.replaceAll("/", "_");
    if (method === "post")
      op.requestBody = {
        required: true,
        content: { "application/json": { schema: body({ id: "string" }) } },
      };
    if (path === "/ready") {
      op.responses = {
        200: { description: "Configured services ready" },
        503: {
          description: "One or more dependencies starting or unavailable",
        },
      };
    }
    if (path === "/metrics") {
      spec.components.securitySchemes.monitor = {
        type: "http",
        scheme: "bearer",
      };
      op.security = [{ monitor: {} }];
    }
    if (path === "/sso/callback")
      op.parameters = ["code", "state"].map((name) => ({
        in: "query",
        name,
        required: true,
        schema: { type: "string" },
      }));
    op.responses =
      path === "/sso/start"
        ? { 302: { description: "Issuer sign-in" } }
        : {
            200: { description: note },
            403: { description: "Not authorized" },
          };
    paths[path] = { [method]: op };
  }
  for (const file of readdirSync("apps/api").filter((x) => x.endsWith(".ts"))) {
    const ast = ts.createSourceFile(
      file,
      readFileSync("apps/api/" + file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(ast) === "route"
      ) {
        const [, m, p, perm, label, , local] = node.arguments;
        const path = p.text.replace(/:(\w+)/g, "{$1}"),
          url = "/" + path,
          method = m.text.toLowerCase();
        seen.add(url);
        paths[url] ??= {};
        const prior = paths[url][method];
        const op =
          prior ||
          structuredClone(
            method === "post"
              ? paths["/visits/{id}/notes"].post
              : paths["/chart/{id}"].get,
          );
        if (!prior || fields[path]) {
          op.operationId = method + "_" + path.replace(/\W/g, "_");
          op.summary = label.text;
          op.responses["200"] = {
            description: label.text,
            content: { "application/json": { schema: {} } },
          };
          op.parameters = op.parameters.filter(
            (q) =>
              (q.in === "header" && q.name !== "Authorization") ||
              (q.in === "path" && path.includes("{id}")),
          );
          if (method === "post") {
            if (!fields[path]) throw Error("Missing request contract: " + path);
            op.requestBody = {
              required: true,
              content: { "application/json": { schema: body(fields[path]) } },
            };
          }
        }
        op.tags = [file.replace(".ts", "")];
        op["x-permission"] = perm.text || "session and handler policy";
        const hospital = op.parameters.find((p) => p.name === "X-Hospital");
        if (hospital)
          hospital.required = local?.kind === ts.SyntaxKind.TrueKeyword;
        if (path === "calendar")
          op.parameters = op.parameters
            .filter((p) => p.in !== "query")
            .concat(
              ["start", "mode"].map((name) => ({
                name,
                in: "query",
                required: true,
                schema: schema(name === "start" ? "date" : "week|month"),
              })),
            );
        if (path === "smart/Patient/{id}")
          op.parameters = op.parameters
            .filter((p) => p.name !== "Authorization")
            .concat([
              {
                name: "Authorization",
                in: "header",
                required: true,
                schema: {
                  type: "string",
                  description:
                    "Bearer token obtained with the same cookie, facility and launch context",
                },
              },
            ]);
        paths[url][method] = op;
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
  for (const url of Object.keys(paths))
    if (!seen.has(url)) throw Error("Stale documentation " + url);
  paths["/invitations/{id}"].post.parameters.find(
    (p) => p.name === "id",
  ).schema = schema("uuid");
  paths["/images/{id}"].get.parameters.find((p) => p.name === "id").schema =
    schema("uuid");
  const props = (path) =>
    paths[path].post.requestBody.content["application/json"].schema.properties;
  for (const path of ["/admissions/{id}", "/visits/{id}/notes"])
    props(path).review = schema("uuid");
  props("/orders/{id}").item = { type: "string" };
  props("/visits/{id}/observations").metric = schema(
    Object.keys(vitals).join("|"),
  );
  const kinds = paths["/fhir/{kind}"].get.parameters.find(
    (x) => x.name === "kind",
  ).schema.enum;
  kinds.push("MedicationAdministration", "Procedure", "Provenance");
  spec.info.version = JSON.parse(readFileSync("package.json", "utf8")).version;
  const ids = Object.values(paths).flatMap((p) =>
    Object.values(p).map((op) => op.operationId),
  );
  if (new Set(ids).size !== ids.length) throw Error("Duplicate operation IDs");
  console.log(ids.length, "operations on", seen.size, "paths");
}
