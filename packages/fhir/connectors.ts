import { z } from "zod";
import { vitals, observation } from "./index.ts";
import { digest } from "../auth/index.ts";
export const source = z.enum(["FHIR", "HL7", "CSV", "JSON", "External"]);
export type Feed = z.infer<typeof source>;
const row = z
  .object({
    mrn: z.coerce.number().int().positive().max(2147483647).optional(),
    name: z.string().min(2).max(100).optional(),
    dob: z.iso.date().optional(),
    code: z.string().min(1).max(50),
    value: z
      .union([
        z.number(),
        z
          .string()
          .trim()
          .regex(/^-?\d+(\.\d+)?$/),
      ])
      .transform(Number),
    unit: z.string().min(1).max(30),
    at: z.iso.datetime({ offset: true }),
  })
  .refine((x) => x.mrn || (x.name && x.dob));
export type Input = z.infer<typeof row>;
function fromFHIR(raw: string, site: string) {
  const resource = z.object({
    resourceType: z.literal("Observation"),
    status: z.literal("final"),
    subject: z.object({
      reference: z.string().startsWith("Patient/" + site + "-"),
    }),
    effectiveDateTime: z.string(),
    code: z.object({
      coding: z
        .array(
          z.object({ system: z.literal("http://loinc.org"), code: z.string() }),
        )
        .length(1),
    }),
    valueQuantity: z.object({
      value: z.number(),
      system: z.literal("http://unitsofmeasure.org"),
      code: z.string(),
    }),
  });
  const packet = JSON.parse(raw);
  const items =
    packet.resourceType === "Bundle"
      ? z
          .object({
            resourceType: z.literal("Bundle"),
            type: z.literal("collection"),
            entry: z.array(z.object({ resource })).min(1).max(50),
          })
          .parse(packet)
          .entry.map((x) => x.resource)
      : [resource.parse(packet)];
  return items.map((x) =>
    row.parse({
      mrn: x.subject.reference.slice(("Patient/" + site + "-").length),
      code: x.code.coding[0].code,
      value: x.valueQuantity.value,
      unit: x.valueQuantity.code,
      at: x.effectiveDateTime,
    }),
  );
}
export function parseFeed(feed: Feed, raw: string, site: string): Input[] {
  let items: Input[];
  if (feed === "FHIR" || feed === "External") items = fromFHIR(raw, site);
  else if (feed === "CSV") {
    const [header, ...lines] = raw.trim().split(/\r?\n/);
    if (header !== "mrn,code,value,unit,at" || raw.includes('"'))
      throw Error("CSV");
    items = lines.map((l) => {
      const part = l.split(",");
      if (part.length !== 5) throw Error("CSV");
      return row.parse(
        Object.fromEntries(header.split(",").map((k, i) => [k, part[i]])),
      );
    });
  } else if (feed === "HL7") {
    const lines = raw
      .trim()
      .split(/[\r\n]+/)
      .map((l) => l.split("|"));
    const header = lines[0],
      pid = lines.filter((x) => x[0] === "PID");
    if (
      header[0] !== "MSH" ||
      !header[8]?.startsWith("ORU^R01") ||
      pid.length !== 1
    )
      throw Error("HL7");
    items = lines
      .filter((x) => x[0] === "OBX")
      .map((x) => {
        if (x[2] !== "NM" || x[11] !== "F") throw Error("HL7");
        const d = x[14] || header[6];
        if (!/^\d{14}[+-]\d{4}$/.test(d)) throw Error("Date");
        return row.parse({
          mrn: pid[0][3].split("^")[0],
          code: x[3].split("^")[0],
          value: x[5],
          unit: x[6].split("^")[0],
          at:
            d.slice(0, 4) +
            "-" +
            d.slice(4, 6) +
            "-" +
            d.slice(6, 8) +
            "T" +
            d.slice(8, 10) +
            ":" +
            d.slice(10, 12) +
            ":" +
            d.slice(12, 14) +
            d.slice(14, 17) +
            ":" +
            d.slice(17),
        });
      });
  } else items = [row.parse(JSON.parse(raw))];
  if (
    !items.length ||
    items.length > 50 ||
    items.some((x) => x.mrn !== items[0].mrn)
  )
    throw Error("Context");
  return items;
}
export function transform(
  x: Input,
  site: string,
  p: number,
  e: number,
  aliases: Record<string, string>,
  source: string,
) {
  const label = (Object.keys(vitals) as (keyof typeof vitals)[]).find(
    (k) => x.code === vitals[k][0] || aliases[x.code] === k,
  );
  if (!label) throw Error("Mapping");
  const [code, unit, display] = vitals[label];
  if (x.unit !== unit) throw Error("Unit");
  return observation.parse({
    resourceType: "Observation",
    id:
      "in-" +
      digest([site, p, source, x.at, code, x.value].join("|")).slice(0, 40),
    status: "final",
    subject: { reference: "Patient/" + site + "-" + p },
    encounter: { reference: "Encounter/" + site + "-" + e },
    effectiveDateTime: x.at,
    code: { text: label, coding: [{ system: "http://loinc.org", code }] },
    valueQuantity: {
      value: x.value,
      unit: display,
      code: unit,
      system: "http://unitsofmeasure.org",
    },
  });
}
export interface OpenEhrAdapter {
  toComposition(
    resource: z.infer<typeof observation>,
  ): Promise<{ templateId: string; composition: unknown }>;
}
