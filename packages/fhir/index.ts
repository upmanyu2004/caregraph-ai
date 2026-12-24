import { z } from "zod";
export const vitals = {
  "Heart rate": ["8867-4", "/min", "bpm"],
  Weight: ["29463-7", "kg", "kg"],
  Temperature: ["8310-5", "Cel", "°C"],
  "Oxygen saturation": ["2708-6", "%", "%"],
  "Blood glucose": ["2339-0", "mg/dL", "mg/dL"],
  HbA1c: ["4548-4", "%", "%"],
  "Systolic pressure": ["8480-6", "mm[Hg]", "mmHg"],
  "Diastolic pressure": ["8462-4", "mm[Hg]", "mmHg"],
} as const;
export const soap = z
  .object({
    subjective: z.string().trim().max(2500),
    objective: z.string().trim().max(2500),
    assessment: z.string().trim().max(2500),
    plan: z.string().trim().max(2500),
  })
  .strict();
const reference = z.object({
  reference: z.string().regex(/^(Patient|Encounter)\/[a-z0-9-]+$/),
});
export const observation = z
  .object({
    resourceType: z.literal("Observation"),
    id: z.string().regex(/^[a-zA-Z0-9.-]{1,64}$/),
    status: z.literal("final"),
    subject: reference,
    encounter: reference,
    effectiveDateTime: z.iso.datetime({ offset: true }),
    code: z.object({
      text: z.enum(
        Object.keys(vitals) as [
          keyof typeof vitals,
          ...(keyof typeof vitals)[],
        ],
      ),
      coding: z
        .array(
          z.object({ system: z.literal("http://loinc.org"), code: z.string() }),
        )
        .length(1),
    }),
    valueQuantity: z.object({
      value: z.number().finite(),
      code: z.string(),
      system: z.literal("http://unitsofmeasure.org"),
      unit: z.string(),
    }),
  })
  .refine(
    (x) =>
      x.code.coding[0].code === vitals[x.code.text][0] &&
      x.valueQuantity.code === vitals[x.code.text][1] &&
      x.subject.reference.startsWith("Patient/") &&
      x.encounter.reference.startsWith("Encounter/"),
  );
export function patientR4(x: any) {
  return {
    resourceType: "Patient",
    id: x.site + "-" + x.id,
    identifier: [
      { system: "urn:caregraph:mrn:" + x.site, value: String(x.id) },
    ],
    name: [{ text: x.name }],
    birthDate: x.dob,
    gender: x.gender,
    ...(x.phone ? { telecom: [{ system: "phone", value: x.phone }] } : {}),
  };
}
export function encounterR4(e: any) {
  const code = ({ OPD: "AMB", IPD: "IMP", ED: "EMER" } as any)[e.kind];
  return {
    resourceType: "Encounter",
    id: e.site + "-" + e.id,
    status: e.ended ? "finished" : "in-progress",
    class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code },
    subject: { reference: "Patient/" + e.site + "-" + e.patient },
    period: { start: e.started, ...(e.ended ? { end: e.ended } : {}) },
  };
}
export function noteBody(
  site: string,
  e: any,
  fields: z.infer<typeof soap>,
  status: string,
  author: string,
) {
  return {
    resourceType: "DocumentReference",
    id: "soap-" + site + "-" + e.id,
    status: "current",
    docStatus: status,
    date: new Date().toISOString(),
    subject: { reference: "Patient/" + site + "-" + e.patient },
    author: [{ display: author }],
    type: { text: "SOAP consultation" },
    context: { encounter: [{ reference: "Encounter/" + site + "-" + e.id }] },
    content: [
      {
        attachment: {
          contentType: "application/json",
          data: Buffer.from(JSON.stringify(fields)).toString("base64"),
        },
      },
    ],
  };
}
export const noteFields = (body: any) =>
  soap.parse(
    JSON.parse(
      Buffer.from(body.content[0].attachment.data, "base64").toString(),
    ),
  );
export function transactionBundle(person: any, visit: any, payload: any) {
  const patient = patientR4(person),
    encounter = encounterR4(visit);
  if (
    visit.site !== person.site ||
    visit.patient !== person.id ||
    payload.subject.reference !== "Patient/" + patient.id ||
    !["Observation", "DocumentReference"].includes(payload.resourceType)
  )
    throw Error("Context mismatch");
  return {
    resourceType: "Bundle",
    type: "transaction",
    entry: [patient, encounter, payload].map((resource) => ({
      resource,
      request: {
        method: "PUT",
        url: resource.resourceType + "/" + resource.id,
      },
    })),
  };
}
