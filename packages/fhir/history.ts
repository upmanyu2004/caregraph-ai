import { z } from "zod";
import { randomUUID } from "node:crypto";
export const facts = z
  .object({
    kind: z.enum([
      "Condition",
      "AllergyIntolerance",
      "CarePlan",
      "Immunization",
      "FamilyMemberHistory",
    ]),
    detail: z.string().trim().min(2).max(500),
    onset: z.iso.date().refine((x) => Date.parse(x) <= Date.now()),
    relative: z.string().trim().max(60).optional(),
  })
  .refine((x) => x.kind !== "FamilyMemberHistory" || x.relative);
export function historyResource(
  site: string,
  e: any,
  x: z.infer<typeof facts>,
) {
  const subject = { reference: "Patient/" + site + "-" + e.patient },
    code = { text: x.detail };
  const base = { resourceType: x.kind, id: "fact-" + randomUUID() };
  switch (x.kind) {
    case "Condition":
      return {
        ...base,
        subject,
        code,
        onsetDateTime: x.onset,
        clinicalStatus: {
          coding: [
            {
              system:
                "http://terminology.hl7.org/CodeSystem/condition-clinical",
              code: "active",
            },
          ],
        },
      };
    case "AllergyIntolerance":
      return {
        ...base,
        patient: subject,
        code,
        onsetDateTime: x.onset,
        clinicalStatus: {
          coding: [
            {
              system:
                "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical",
              code: "active",
            },
          ],
        },
      };
    case "CarePlan":
      return {
        ...base,
        subject,
        status: "active",
        intent: "plan",
        description: x.detail,
        period: { start: x.onset },
      };
    case "Immunization":
      return {
        ...base,
        patient: subject,
        status: "completed",
        vaccineCode: code,
        occurrenceDateTime: x.onset,
      };
    case "FamilyMemberHistory":
      return {
        ...base,
        patient: subject,
        status: "completed",
        relationship: { text: x.relative },
        date: x.onset,
        condition: [{ code }],
      };
  }
}
