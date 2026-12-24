import { createHash } from "node:crypto";
import { z } from "zod";
export type Settings = {
  issuer: string;
  client: string;
  authorizationOrigin: string;
  redirect: string;
  patientSystem: string;
};
function check(url: string, origin: string) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    u.origin !== origin ||
    u.username ||
    u.password ||
    u.hash ||
    u.search
  )
    throw Error("Partner origin mismatch");
  return u;
}
export class SmartClient {
  settings: Settings;
  call: typeof fetch;
  constructor(settings: Settings, call: typeof fetch = fetch) {
    this.settings = settings;
    this.call = call;
    check(settings.issuer, new URL(settings.issuer).origin);
    check(settings.redirect, new URL(settings.redirect).origin);
  }
  async request(url: string, options: RequestInit = {}) {
    const r = await this.call(url, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok || Number(r.headers.get("content-length")) > 1048576)
      throw Error("Partner request rejected");
    const reader = r.body?.getReader();
    if (!reader) throw Error("No partner response");
    let n = 0;
    const bytes = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > 1048576) {
        await reader.cancel();
        throw Error("Oversize partner response");
      }
      bytes.push(value);
    }
    return JSON.parse(Buffer.concat(bytes).toString("utf8"));
  }
  async metadata() {
    const s = this.settings;
    const m = await this.request(
      s.issuer + "/.well-known/smart-configuration",
      { headers: { accept: "application/json" } },
    );
    if (
      !m.code_challenge_methods_supported?.includes("S256") ||
      !m.capabilities?.includes("launch-standalone") ||
      !m.capabilities?.includes("client-public")
    )
      throw Error("Partner client profile unavailable");
    return {
      authorize: check(m.authorization_endpoint, s.authorizationOrigin),
      token: check(m.token_endpoint, s.authorizationOrigin),
    };
  }
  async launch(state: string, verifier: string) {
    const s = this.settings,
      { authorize } = await this.metadata();
    authorize.search = new URLSearchParams({
      response_type: "code",
      client_id: s.client,
      redirect_uri: s.redirect,
      scope: "launch/patient patient/Patient.r",
      state,
      aud: s.issuer,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    }).toString();
    return authorize.href;
  }
  async confirm(code: string, verifier: string, expected: string) {
    const s = this.settings,
      { token } = await this.metadata();
    const auth = await this.request(token.href, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: s.redirect,
        client_id: s.client,
        code_verifier: verifier,
      }),
    });
    if (
      auth.token_type?.toLowerCase() !== "bearer" ||
      !auth.scope?.split(" ").includes("patient/Patient.r") ||
      !auth.access_token
    )
      throw Error("Insufficient partner scope");
    const id = z
      .string()
      .regex(/^[a-zA-Z0-9.-]{1,64}$/)
      .parse(auth.patient);
    const patient = await this.request(s.issuer + "/Patient/" + id, {
      headers: {
        accept: "application/fhir+json",
        authorization: "Bearer " + auth.access_token,
      },
    });
    if (
      patient.resourceType !== "Patient" ||
      patient.id !== id ||
      patient.active === false ||
      !Array.isArray(patient.identifier)
    )
      return false;
    const ids = patient.identifier.filter(
      (i: any) => i.system === s.patientSystem,
    );
    return ids.length === 1 && ids[0].value === expected;
  }
}
