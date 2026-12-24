import { endpoint, secret } from "./services.ts";
export function ssoOnly() {
  return (
    process.env.CG_PROFILE === "managed" ||
    (process.env.CG_PROFILE === "private" &&
      process.env.CG_PRIVATE_SSO === "true")
  );
}
export function managed(role: "api" | "worker" | "migrate" | "provision") {
  const env = process.env;
  if (env.CG_PROFILE !== "managed") return;
  if (
    env.DEMO_ACCESS !== "false" ||
    env.DEMO_PASSWORD ||
    env.CAREGRAPH_TEST_DB ||
    !env.DB_HOST ||
    !secret("CG_DB_CA")
  )
    throw Error(
      "Managed mode refuses demo settings, test databases and missing trust configuration",
    );
  if (role === "migrate" || role === "provision") {
    if (!secret("DB_PASSWORD")) throw Error("Owner secret missing");
    if (role === "migrate") {
      for (const name of ["APP_PASSWORD", "WORKER_PASSWORD"]) {
        if (!/^[0-9a-f]{48}$/.test(secret(name) || ""))
          throw Error("Invalid migration secret file for " + name);
      }
    }
    return;
  }
  const services =
    role === "api"
      ? ["CG_PACS", "CG_PAYER", "CG_MODEL"]
      : ["CG_FHIR", "CG_PAYER"];
  for (const service of services) {
    if (
      !endpoint(service).startsWith("https://") ||
      !(
        secret(service + "_TOKEN") ||
        (service === "CG_PACS" && secret(service + "_BASIC"))
      )
    )
      throw Error("Missing secured service " + service);
  }
  if (role === "api") {
    for (const k of ["CG_METRICS", "CG_OIDC_SECRET", "APP_PASSWORD"])
      if (!secret(k)) throw Error("Secret file missing: " + k);
    if (
      !env.CG_MODEL_NAME ||
      !env.CG_OIDC_CLIENT ||
      !env.APP_ORIGIN?.startsWith("https://") ||
      !env.CG_OIDC_ISSUER?.startsWith("https://") ||
      !env.TLS_CERT_FILE ||
      !env.TLS_KEY_FILE
    )
      throw Error("Identity and transport prerequisites missing");
  } else {
    if (
      !secret("WORKER_PASSWORD") ||
      !env.SITES?.match(/^[a-z0-9-]+(,[a-z0-9-]+)*$/)
    )
      throw Error("Missing worker principal or site list");
    if (
      env.CG_MAIL === "true" &&
      (!env.CG_SMTP_HOST ||
        !secret("CG_RECIPIENTS") ||
        !secret("CG_SMTP_PASSWORD") ||
        !env.CG_FROM ||
        !env.CG_SMTP_USER)
    )
      throw Error("Incomplete SMTP configuration");
    if (
      env.CG_TEXT === "true" &&
      (!env.CG_SMS_URL ||
        !secret("CG_RECIPIENTS") ||
        !secret("CG_SMS_TOKEN") ||
        !endpoint("CG_SMS").startsWith("https://"))
    )
      throw Error("Incomplete SMS configuration");
  }
}
