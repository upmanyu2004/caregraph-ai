import type { FastifyInstance, FastifyReply } from "fastify";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { createHash } from "node:crypto";
import { transaction } from "../../packages/config/db.ts";
import { secret } from "../../packages/config/services.ts";
import { digest, token } from "../../packages/auth/index.ts";
import { pool, log, identify, fail } from "./core.ts";
export function requireIssuerMfa(methods: unknown) {
  if (
    !Array.isArray(methods) ||
    !methods.every((x) => typeof x === "string") ||
    !methods.includes("mfa")
  )
    throw Error("Issuer multi-factor authentication required");
}
export function federation(app: FastifyInstance) {
  const issuer = process.env.CG_OIDC_ISSUER,
    client = process.env.CG_OIDC_CLIENT,
    origin = process.env.APP_ORIGIN;
  if (!issuer) return;
  if (!client || !origin || !secret("CG_OIDC_SECRET"))
    throw Error("Incomplete OIDC configuration");
  const local =
    process.env.CG_PROFILE === "private" &&
    issuer === "http://127.0.0.1:5556/dex";
  if (
    !local &&
    (!issuer.startsWith("https://") || !origin.startsWith("https://"))
  )
    throw Error("HTTPS required for OIDC");
  const transport = (url: string) => {
    const u = new URL(url);
    if (
      u.origin !== new URL(issuer).origin ||
      u.username ||
      u.password ||
      u.hash
    )
      throw Error("Unexpected OIDC endpoint");
    if (local) {
      u.hostname = "dex";
      u.port = "5556";
    }
    return u;
  };
  async function metadata() {
    const r = await fetch(
      transport(issuer + "/.well-known/openid-configuration"),
      { redirect: "error", signal: AbortSignal.timeout(6000) },
    );
    const data: any = await r.json();
    if (data.issuer !== issuer || !r.ok) throw Error("Discovery failed");
    for (const u of [
      data.authorization_endpoint,
      data.token_endpoint,
      data.jwks_uri,
    ])
      transport(u);
    return data;
  }
  const redirect = origin + "/api/sso/callback";
  const secure = origin.startsWith("https://");
  const cookie = (reply: FastifyReply, k: string) =>
    reply.setCookie("cg", k, {
      httpOnly: true,
      sameSite: "strict",
      secure,
      path: "/",
      maxAge: 3600,
    });
  app.get(
    "/api/sso/start",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (_, reply) => {
      const m = await metadata().catch(() =>
        fail(503, "Sign-in service unavailable."),
      );
      const state = token(),
        nonce = token(),
        verifier = token(),
        browser = token();
      await pool.query("select begin_sso($1,$2,$3)", [
        digest(state + browser),
        nonce,
        verifier,
      ]);
      reply.setCookie("cg_login", browser, {
        path: "/api/sso",
        sameSite: "lax",
        httpOnly: true,
        secure,
        maxAge: 300,
      });
      const u = new URL(m.authorization_endpoint);
      u.search = new URLSearchParams({
        client_id: client,
        response_type: "code",
        scope: "openid email",
        redirect_uri: redirect,
        state,
        nonce,
        code_challenge_method: "S256",
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
      }).toString();
      return reply.redirect(u.href);
    },
  );
  app.get("/api/sso/callback", async (req, reply) => {
    reply.clearCookie("cg_login", { path: "/api/sso" });
    try {
      const { state, code } = z
        .object({
          state: z.string().length(64),
          code: z.string().min(1).max(4096),
        })
        .parse(req.query);
      const flow = (
        await pool.query("select * from take_sso($1)", [
          digest(state + (req.cookies.cg_login || "")),
        ])
      ).rows[0];
      if (!flow) throw Error();
      const m = await metadata();
      const r = await fetch(transport(m.token_endpoint), {
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        method: "POST",
        headers: {
          authorization:
            "Basic " +
            Buffer.from(client + ":" + secret("CG_OIDC_SECRET")).toString(
              "base64",
            ),
        },
        body: new URLSearchParams({
          code,
          grant_type: "authorization_code",
          code_verifier: flow.verifier,
          redirect_uri: redirect,
        }),
      });
      if (!r.ok) throw Error();
      const data: any = await r.json();
      const { payload: p } = await jwtVerify(
        data.id_token,
        createRemoteJWKSet(transport(m.jwks_uri)),
        {
          issuer,
          audience: client,
          algorithms: ["RS256", "ES256"],
          requiredClaims: ["sub", "exp", "iat", "nonce"],
          maxTokenAge: 300,
        },
      );
      if (
        p.nonce !== flow.nonce ||
        (p.azp && p.azp !== client) ||
        (Array.isArray(p.aud) && p.aud.length > 1 && p.azp !== client)
      )
        throw Error();
      if (!local) requireIssuerMfa(p.amr);
      let sub = p.sub;
      if (local) {
        const fixture =
          typeof p.email === "string" &&
          /^([a-z0-9-]+)@caregraph\.invalid$/.exec(p.email);
        if (!fixture || p.email_verified !== true)
          throw Error("Unknown training identity");
        sub = "private-" + fixture[1];
      }
      const k = token();
      await transaction(pool, async (db) => {
        if (
          !(
            await db.query("select sso_login($1,$2,$3) ok", [
              issuer,
              sub,
              digest(k),
            ])
          ).rows[0].ok
        )
          throw Error();
        await db.query("select set_config('cg.key',$1,true)", [digest(k)]);
        await log(db, "Federated sign in");
      });
      cookie(reply, k);
      // Complete the redirect on our own origin so SameSite=Strict survives cross-domain login.
      return reply
        .header("referrer-policy", "no-referrer")
        .type("text/html")
        .send(
          '<!doctype html><meta http-equiv="refresh" content="0;url=/"><a href="/">Open workspace</a>',
        );
    } catch {
      return reply.code(401).send({
        message:
          "Sign-in failed. Verify the identity mapping or restart sign-in.",
      });
    }
  });
  app.post("/api/sso/switch", async (req, reply) => {
    const id = z
      .string()
      .min(1)
      .max(60)
      .parse((req.body as any)?.id);
    const k = token();
    await transaction(pool, async (db) => {
      await identify(db, req);
      await log(db, "Leave organization");
      if (
        !(
          await db.query("select change_organization($1,$2) ok", [
            id,
            digest(k),
          ])
        ).rows[0].ok
      )
        fail(403, "Workspace unavailable.");
      await db.query("select set_config('cg.key',$1,true)", [digest(k)]);
      await log(db, "Enter organization");
    });
    cookie(reply, k);
    return { ok: true };
  });
}
