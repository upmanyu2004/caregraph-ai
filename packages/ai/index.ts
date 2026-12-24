import { z } from "zod";
import { vitals } from "../fhir/index.ts";
export const modes = [
  "Summary",
  "SOAP draft",
  "Discharge draft",
  "Lab results",
  "Documentation gaps",
  "Follow-up task",
  "Extract document",
  "Ask about chart",
] as const;
export const mode = z.enum(modes);
export type Mode = z.infer<typeof mode>;
export const source = z
  .object({
    ref: z.string().min(1).max(200),
    label: z.string().min(1).max(140),
    value: z.string().min(1).max(250),
    at: z.string(),
  })
  .strict();
export type Evidence = z.infer<typeof source>;
export type Request = { mode: Mode; evidence: Evidence[]; question?: string };
export interface Provider {
  readonly name: string;
  select(input: Request): Promise<unknown>;
}
export const proposal = z
  .object({ indices: z.array(z.number().int().min(0)).max(24) })
  .strict();
export class Local implements Provider {
  name = "Deterministic demo · offline";
  async select({ mode, evidence, question }: Request) {
    const q = question?.toLowerCase() || "";
    const indices = evidence
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => {
        if (mode === "Lab results")
          return ["Blood glucose", "HbA1c", "Diagnostic report"].includes(
            x.label,
          );
        if (mode === "Extract document") return x.ref.startsWith("Document/");
        if (mode === "Ask about chart")
          return q
            .split(/[^a-z0-9]+/)
            .some(
              (k) =>
                k.length > 2 && x.label.toLowerCase().split(" ").includes(k),
            );
        return true;
      })
      .slice(0, 18)
      .map((x) => x.i);
    return { indices };
  }
}
export function extract(text: string, ref: string, at: string): Evidence[] {
  const result: Evidence[] = [];
  if (text.trimStart().startsWith("{")) {
    const reading = z
      .object({
        label: z.enum(
          Object.keys(vitals) as [
            keyof typeof vitals,
            ...(keyof typeof vitals)[],
          ],
        ),
        value: z.string().regex(/^\d{1,4}(?:\.\d{1,3})?$/),
        unit: z.string().max(20),
      })
      .strict();
    try {
      const parsed = z
        .object({ measurements: z.array(reading).min(1).max(12) })
        .strict()
        .parse(JSON.parse(text));
      if (parsed.measurements.some((x) => vitals[x.label][2] !== x.unit))
        return [];
      return parsed.measurements.map((x) => ({
        ref,
        at,
        label: x.label,
        value: x.value + " " + x.unit,
      }));
    } catch {
      return [];
    }
  }
  for (const line of text.split(/\r?\n/)) {
    const match =
      /^(Heart rate|Weight|Temperature|Blood glucose|HbA1c|Oxygen saturation|Systolic pressure|Diastolic pressure):\s*(\d{1,4}(?:\.\d{1,3})?)\s*(bpm|kg|°C|mg\/dL|%|mmHg)$/i.exec(
        line.trim(),
      );
    if (!match) continue;
    const label = match[1].toLowerCase();
    if (
      (
        {
          "systolic pressure": "mmHg",
          "diastolic pressure": "mmHg",
          "heart rate": "bpm",
          weight: "kg",
          temperature: "°C",
          "blood glucose": "mg/dL",
          hba1c: "%",
          "oxygen saturation": "%",
        } as Record<string, string>
      )[label] !== match[3]
    )
      continue;
    result.push({
      ref,
      at,
      label: Object.keys(vitals).find((x) => x.toLowerCase() === label)!,
      value: match[2] + " " + match[3],
    });
  }
  return result.slice(0, 12);
}
export async function assist(
  request: Request,
  provider: Provider = new Local(),
) {
  const list = z.array(source).parse(request.evidence);
  const picks = proposal.parse(
    await provider.select({ ...request, evidence: structuredClone(list) }),
  );
  if (picks.indices.some((i) => i >= list.length))
    throw Error("Invalid citation");
  const facts = [...new Set(picks.indices)].map((i) => list[i]);
  const missing = [
    "Allergy",
    "Condition",
    "Medication request",
    "Care plan",
    "Measurement",
    "Signed note",
  ].filter(
    (name) =>
      !list.some((x) =>
        name === "Measurement"
          ? x.ref.startsWith("Observation/")
          : x.label === name,
      ),
  );
  const summary = facts.length
    ? facts
        .slice(0, 6)
        .map((x, i) => x.label + " · " + x.value + " [" + (i + 1) + "]")
        .join("\n")
    : "No matching documented facts in the authorized record.";
  const draft = request.mode.endsWith("draft")
    ? {
        subjective: "",
        objective: facts
          .slice(0, 6)
          .map((f) => f.label + ": " + f.value + " (" + f.ref + ")")
          .join("\n")
          .slice(0, 2300),
        assessment: "",
        plan: "",
      }
    : null;
  return {
    provider: provider.name,
    mode: request.mode,
    facts,
    missing,
    summary:
      request.mode === "Follow-up task"
        ? "Review the documented records and confirm whether follow-up is arranged.\n" +
          summary
        : summary,
    draft,
    reviewRequired: true,
  };
}
