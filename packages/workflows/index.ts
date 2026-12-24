import { z } from "zod";
export const rules = [
  "Missed follow-up",
  "Lab verification",
  "Medication conflict",
  "Referral follow-up",
  "Discharge documentation",
  "Administrative review",
  "Imported observation",
] as const;
export const graph = z
  .object({
    rule: z.enum(rules),
    hours: z.number().int().min(0).max(8760),
    missing: z.enum(["Review", "Record gap"]),
    notify: z.boolean(),
    criteria: z.enum(["All", "Missing only", "Complete only"]).optional(),
    stage: z.enum(["Any", "Offered", "Accepted", "Scheduled"]).optional(),
  })
  .strict();
export type Workflow = z.infer<typeof graph>;
export function evaluate(
  g: Workflow,
  input: {
    ref: string;
    state: string;
    stamp: string | null;
    missing: boolean;
  }[],
  at: number,
) {
  return input
    .filter(
      (x) =>
        (!g.stage ||
          g.stage === "Any" ||
          g.rule !== "Referral follow-up" ||
          x.state === g.stage) &&
        (g.criteria === "Missing only"
          ? x.missing || !x.stamp
          : g.criteria === "Complete only"
            ? !x.missing && !!x.stamp
            : true),
    )
    .map((x) => {
      const gap = x.missing || !x.stamp;
      const due = !!x.stamp && at - Date.parse(x.stamp) >= g.hours * 3600000;
      const action = gap ? g.missing : due ? "Review" : "Not due";
      return {
        source: x.ref,
        trigger: x,
        action,
        reviewer: "Medical Director",
        explanation:
          g.rule +
          " · " +
          (g.criteria ?? "All") +
          " · " +
          x.state +
          ". " +
          (gap
            ? "Required information is missing. No negative inference was made."
            : due
              ? "The configured " + g.hours + " hour review window has elapsed."
              : "Within the configured review window."),
      };
    });
}
