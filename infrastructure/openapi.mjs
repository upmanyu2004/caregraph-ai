import { readFileSync, writeFileSync } from "node:fs";
const spec = JSON.parse(readFileSync("docs/openapi.json", "utf8"));
const paths = spec.paths;
const schema = (s) =>
  s === "id"
    ? { type: "integer", minimum: 1 }
    : s === "soap"
      ? {
          type: "object",
          properties: Object.fromEntries(
            ["subjective", "objective", "assessment", "plan"].map((x) => [
              x,
              { type: "string" },
            ]),
          ),
        }
      : s === "true"
        ? { type: "boolean", const: true }
        : s === "date" || s === "uuid"
          ? { type: "string", format: s }
          : s.includes("|")
            ? { type: "string", enum: s.split("|") }
            : { type: s };
const routes = [
  [
    "availability",
    "Busy half-hour slots for assigned clinician",
    null,
    { patient: "id", date: "date" },
  ],
  ["portal", "Personal history and sandbox statements"],
  [
    "portal/book",
    "Reserve a slot for the signed-in patient",
    { starts: "string" },
  ],
  [
    "visits/{id}/history",
    "Append a structured history item",
    {
      kind: "AllergyIntolerance|Condition|CarePlan|Immunization|FamilyMemberHistory",
      detail: "string",
      onset: "date",
      "relative?": "string",
    },
  ],
  ["allocation/{id}", "Available beds and nurses for local MRN"],
  [
    "admissions/{id}",
    "Request by MRN, then allocate or discharge by admission ID",
    {
      op: "request|allocate|discharge",
      "bed?": "id",
      "nurse?": "id",
      "fields?": "soap",
      "reviewed?": "true",
    },
  ],
  [
    "nursing/{id}",
    "Record assigned inpatient pulse by admission ID",
    { value: "number" },
  ],
  [
    "orders/{id}",
    "Authorize a request for an open encounter",
    {
      kind: "Prescription|Laboratory",
      instructions: "string",
      authorized: "true",
    },
  ],
  [
    "orders/{id}/step",
    "Advance assigned order after human confirmation",
    {
      op: "collect|process|result|verify|publish|dispense",
      confirmed: "true",
      "value?": "number",
    },
  ],
  [
    "worklist",
    "Role-limited lab, pharmacy or invoice queue",
    null,
    { "q?": "string", "page?": "id" },
  ],
  [
    "invoices/{id}/payment",
    "Sandbox amount in rupees and unique reference",
    { amount: "string", reference: "uuid" },
  ],
];
for (const [path, summary, fields, params = {}] of routes) {
  const method = fields ? "post" : "get";
  const sample = structuredClone(
    fields ? paths["/visits/{id}/notes"].post : paths["/chart/{id}"].get,
  );
  sample.operationId = method + "_" + path.replace(/\W/g, "_");
  sample.summary = summary;
  sample.parameters = sample.parameters.filter(
    (p) => p.in !== "path" || path.includes("{id}"),
  );
  for (const [k, v] of Object.entries(params))
    sample.parameters.push({
      in: "query",
      name: k.replace("?", ""),
      required: !k.includes("?"),
      schema: schema(v),
    });
  if (fields)
    sample.requestBody.content["application/json"].schema = {
      type: "object",
      required: Object.keys(fields).filter((k) => !k.includes("?")),
      properties: Object.fromEntries(
        Object.entries(fields).map(([k, v]) => [k.replace("?", ""), schema(v)]),
      ),
    };
  sample.responses["200"].description = summary;
  paths["/" + path] = { [method]: sample };
}
paths["/fhir/{kind}"].get.parameters.find(
  (p) => p.name === "kind",
).schema.enum = [
  "Observation",
  "Encounter",
  "DocumentReference",
  "ServiceRequest",
  "MedicationRequest",
  "MedicationDispense",
  "DiagnosticReport",
  "Condition",
  "CarePlan",
  "AllergyIntolerance",
  "FamilyMemberHistory",
  "Immunization",
];
import { extend } from "./routes.mjs";
extend(spec, schema);
writeFileSync("docs/openapi.json", JSON.stringify(spec, null, 2) + "\n");
