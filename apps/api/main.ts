import Fastify from "fastify";
import { managed, ssoOnly } from "../../packages/config/managed.ts";
import { readFileSync } from "node:fs";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rate from "@fastify/rate-limit";
import serve from "@fastify/static";
import { resolve } from "node:path";
import { ZodError } from "zod";
import { pool, fail } from "./core.ts";
import { safety } from "./safety.ts";
import { invitations } from "./invitations.ts";
import { partner } from "./partner-launch.ts";
import { federation } from "./federation.ts";
import { identity } from "./identity.ts";
import { copilot } from "./copilot.ts";
import { exchange } from "./exchange.ts";
import { intelligence } from "./intelligence.ts";
import { compositions } from "./composition.ts";
import { finance } from "./finance.ts";
import { imaging } from "./imaging.ts";
import { scheduling } from "./scheduling.ts";
import { enterprise } from "./enterprise.ts";
import { inpatient } from "./inpatient.ts";
import { continuity } from "./continuity.ts";
import { operations } from "./operations.ts";
import { clinical } from "./clinical.ts";
import { reporting } from "./reporting.ts";
import { readiness } from "./readiness.ts";
export async function createApp() {
  const {
    TLS_CERT_FILE: cert,
    TLS_KEY_FILE: key,
    APP_ORIGIN: origin,
  } = process.env;
  if ((cert || key) && (!cert || !key || !origin?.startsWith("https://")))
    throw Error("Configure HTTPS origin and both TLS files");
  managed("api");
  const transport =
    cert && key
      ? {
          https: {
            cert: readFileSync(cert),
            key: readFileSync(key),
            minVersion: "TLSv1.2" as const,
          },
        }
      : {};
  const app = Fastify({ bodyLimit: 128 * 1024, logger: false, ...transport });
  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        upgradeInsecureRequests: null,
        frameAncestors: ["'none'"],
      },
    },
    strictTransportSecurity:
      process.env.APP_ORIGIN?.startsWith("https://") ?? false,
  });
  await app.register(rate, { max: 600, timeWindow: "1 minute" });
  app.setErrorHandler((err: any, _, reply) => {
    if (err.public)
      return reply.code(err.status).send({ message: err.message });
    if (err instanceof ZodError || err.statusCode === 400)
      return reply
        .code(400)
        .send({ message: "Check your entries and date range." });
    if (["23503", "23514", "22003"].includes(err.code))
      return reply
        .code(400)
        .send({ message: "Check site references and permitted values." });
    if (err.code === "CG003")
      return reply
        .code(409)
        .send({
          message:
            "Training catalog conflict. Review active medicines with pharmacy.",
        });
    if (err.code === "CG001" || err.code === "CG002")
      return reply.code(409).send({
        message:
          err.code === "CG001"
            ? "An active order for this item already exists. Review the current orders."
            : "Exact allergy match. Order blocked for clinical review.",
      });
    if (err.code === "23505")
      return reply
        .code(409)
        .send({ message: "Already reserved or updated. Refresh and retry." });
    if (err.statusCode === 429)
      return reply
        .code(429)
        .send({ message: "Request limit reached. Try again shortly." });
    if (err.statusCode === 413)
      return reply.code(413).send({ message: "Request too large." });
    console.error(
      JSON.stringify({ error: err.code || err.name, context: "request" }),
    );
    return reply
      .code(500)
      .send({ message: "Could not complete this operation." });
  });
  app.addHook("onRequest", async (req, res) => {
    if (ssoOnly() && req.url.startsWith("/api/smart/"))
      fail(404, "Demo launch disabled.");
    if (req.url.startsWith("/api/")) res.header("Cache-Control", "no-store");
    if (
      req.method === "POST" &&
      (req.headers["x-caregraph"] !== "1" ||
        req.headers.origin !== process.env.APP_ORIGIN)
    )
      fail(403, "Invalid request origin.");
  });
  app.get("/api/health", async () => {
    await pool.query("select 1");
    return { status: "ready" };
  });
  readiness(app);
  safety(app);
  identity(app);
  federation(app);
  if (!ssoOnly()) invitations(app);
  reporting(app);
  clinical(app);
  copilot(app);
  partner(app);
  exchange(app);
  intelligence(app);
  scheduling(app);
  imaging(app);
  finance(app);
  compositions(app);
  enterprise(app);
  inpatient(app);
  continuity(app);
  operations(app);
  await app.register(serve, {
    root: resolve(process.env.STATIC_ROOT || "apps/web/dist"),
  });
  app.setNotFoundHandler((req, res) =>
    req.url.startsWith("/api/")
      ? res.code(404).send({ message: "Unknown endpoint." })
      : res.sendFile("index.html"),
  );
  return app;
}
if (process.env.NODE_ENV !== "test") {
  const app = await createApp();
  console.log(
    "CareGraph AI",
    await app.listen({
      port: Number(process.env.PORT || 4430),
      host: process.env.BIND_ADDRESS || "127.0.0.1",
    }),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, async () => {
      await app.close();
      await pool.end();
    });
}
