import { z } from "zod";
import { Local, type Provider, type Request } from "./index.ts";
import { remote } from "../config/services.ts";
import { vitals } from "../fhir/index.ts";

const vocabulary = new Set([
  ...Object.keys(vitals),
  "Condition",
  "Allergy",
  "Medication request",
  "Care plan",
  "Signed note",
  "Diagnostic report",
  "Immunization",
  "Procedure",
  "Blood glucose",
  "HbA1c",
  "Weight",
  "Oxygen saturation",
  "Temperature",
  "Heart rate",
]);
const synonyms: Record<string, string> = {
  pulse: "heart rate",
  sugar: "blood glucose",
  glucose: "blood glucose",
  prescriptions: "medication",
  medications: "medication",
  allergies: "allergy",
  vaccines: "immunization",
  labs: "diagnostic report glucose hba1c",
  notes: "signed note",
  pressure: "systolic diastolic",
  spo2: "oxygen saturation",
};
export class LiveModel implements Provider {
  name = "No matching evidence · no inference";
  async select(r: Request) {
    const q = (r.question || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .map((t) => synonyms[t] || t)
      .join(" ");
    const candidates = (await new Local().select({ ...r, question: q }))
      .indices;
    if (!candidates.length) return { indices: [] };
    const labels = candidates.map((i) =>
      vocabulary.has(r.evidence[i].label)
        ? r.evidence[i].label
        : "Recorded fact",
    );
    const topics = [...new Set(labels)];
    const model = z
      .string()
      .regex(/^[a-zA-Z0-9_./:-]{1,96}$/)
      .parse(process.env.CG_MODEL_NAME);
    // The provider sees only task and allowlisted category names. It never receives raw questions, files, IDs, dates or values.
    const schema = {
      type: "object",
      additionalProperties: false,
      properties: {
        first: { type: "string", enum: topics },
        second: { type: "string", enum: topics },
      },
      required: ["first", "second"],
    };
    const reply = await remote(
      "CG_MODEL",
      "/chat/completions",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 72,
          stream: false,
          messages: [
            {
              role: "system",
              content:
                "You organize chart excerpts for human review. Select two different headings from the supplied list, most relevant to the task first. If there is only one, repeat it. Return JSON only.",
            },
            {
              role: "user",
              content: JSON.stringify({ task: r.mode, available: topics }),
            },
          ],
          response_format: {
            type: "json_schema",
            json_schema: { name: "evidence_order", strict: true, schema },
          },
        }),
      },
      60000,
    );
    const choice = reply?.choices?.[0];
    if (choice?.finish_reason !== "stop") throw Error("Incomplete inference");
    const ranked = z
      .object({ first: z.string(), second: z.string() })
      .strict()
      .parse(JSON.parse(choice.message.content));
    if (!topics.includes(ranked.first) || !topics.includes(ranked.second))
      throw Error("Unsupported source");
    const order = [...new Set([ranked.first, ranked.second, ...topics])];
    // Lead with the newest record for each category and preserve all other authorized facts as references.
    const indices = order.map((label) => candidates[labels.indexOf(label)]);
    this.name = "Live model · " + model + " · cited excerpts";
    return { indices: [...new Set([...indices, ...candidates])] };
  }
}
