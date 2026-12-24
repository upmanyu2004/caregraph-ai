import type { FastifyInstance } from "fastify";
import { Probes, getProbe, fhirReady } from "../../packages/config/probes.ts";
import { remote } from "../../packages/config/services.ts";
import { LiveModel } from "../../packages/ai/live.ts";
import { pool } from "./core.ts";

export const privateProbes = () =>
  process.env.CG_PROFILE === "private" && process.env.CG_PROBES === "true";
export const probes = new Probes();
export const active = (key: string) =>
  !privateProbes() || probes.state[key]?.ready === true;
export function readiness(app: FastifyInstance) {
  const enabled = privateProbes();
  if (enabled) {
    let warmed = 0;
    probes.add(
      "model",
      async () => {
        const response = await getProbe("http://model:8080/health");
        if (response?.status !== "ok") {
          warmed = 0;
          return false;
        }
        if (!probes.state.model.ready || Date.now() - warmed > 300000) {
          const result = await new LiveModel().select({
            mode: "Summary",
            evidence: ["Weight", "Condition", "Allergy"].map((label) => ({
              label,
              ref: "probe",
              at: "",
              value: "probe",
            })),
          });
          if (result.indices.length !== 3) return false;
          warmed = Date.now();
        }
        return true;
      },
      10000,
    );
    probes.add("archive", async () =>
      Boolean((await remote("CG_PACS", "/system", {}, 5000)).Version),
    );
    probes.add(
      "identity",
      async () =>
        (await getProbe("http://dex:5556/dex/.well-known/openid-configuration"))
          ?.issuer === process.env.CG_OIDC_ISSUER,
    );
    probes.add("exchange", fhirReady);
    probes.add(
      "worker",
      async () => (await getProbe("http://worker:8081/health"))?.ready === true,
      10000,
    );
    app.addHook("onClose", async () => probes.stop());
  }
  app.get("/api/ready", async (_, reply) => {
    const database = await pool.query("select 1").then(
      () => true,
      () => false,
    );
    const ready =
      database &&
      (!enabled || Object.values(probes.state).every((s) => s.ready));
    return reply
      .code(ready ? 200 : 503)
      .send({ ready, database, services: enabled ? probes.state : {} });
  });
}
