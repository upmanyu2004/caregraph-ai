import nodemailer from "nodemailer";
import type pg from "pg";
import { z } from "zod";
import { remote, secret } from "../../packages/config/services.ts";

function recipient(job: any) {
  if (process.env.CG_PROFILE === "private" && job.channel === "Email")
    return "portal-" + job.site + "-" + job.recipient + "@caregraph.invalid";
  const map = JSON.parse(secret("CG_RECIPIENTS") || "{}");
  const destination = map[job.site]?.[job.recipient]?.[job.channel];
  return job.channel === "Email"
    ? z.email().parse(destination)
    : z
        .string()
        .regex(/^\+[1-9]\d{7,14}$/)
        .parse(destination);
}
export async function send(job: any) {
  if (
    process.env.CG_PROFILE === "managed" &&
    ((job.channel === "Email" && process.env.CG_MAIL !== "true") ||
      (job.channel === "SMS" && process.env.CG_TEXT !== "true"))
  ) {
    throw Error("Channel disabled");
  }
  const message =
    "A new notice is available. Sign in to your CareGraph portal to review it.";
  const key = "caregraph-" + job.site + "-" + job.id;
  if (job.channel === "Email") {
    const local =
      process.env.CG_PROFILE === "private" &&
      process.env.CG_SMTP_HOST === "mail";
    const port = local ? 1025 : Number(process.env.CG_SMTP_PORT || 587);
    if (
      !local &&
      (!process.env.CG_SMTP_HOST ||
        !secret("CG_SMTP_PASSWORD") ||
        !process.env.CG_SMTP_USER)
    )
      throw Error("SMTP disabled");
    const transport = nodemailer.createTransport({
      host: process.env.CG_SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: !local,
      ignoreTLS: local,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: local
        ? undefined
        : { user: process.env.CG_SMTP_USER, pass: secret("CG_SMTP_PASSWORD") },
    });
    const id = key + "@caregraph.invalid";
    const r = await transport.sendMail({
      from: z.email().parse(process.env.CG_FROM),
      to: recipient(job),
      messageId: "<" + id + ">",
      subject: "Portal notification",
      text: message,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    if (r.accepted.length !== 1) throw Error("SMTP rejection");
    return id;
  }
  if (job.channel === "SMS") {
    const r = await remote("CG_SMS", "/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify({ to: recipient(job), text: message }),
    });
    return z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,80}$/)
      .parse(r.id);
  }
  const { claim, subscriber, insurer, expires } = job.payload;
  const person = claim.patient.reference.split("/")[1];
  const body = {
    ...claim,
    patient: { reference: "#person" },
    insurance: [
      { sequence: 1, focal: true, coverage: { reference: "#coverage" } },
    ],
    contained: [
      {
        resourceType: "Patient",
        id: "person",
        identifier: [{ system: "urn:caregraph:mrn", value: person }],
      },
      {
        resourceType: "Coverage",
        id: "coverage",
        status: "active",
        subscriberId: subscriber,
        beneficiary: { reference: "#person" },
        payor: [{ display: insurer }],
        period: { end: expires },
      },
    ],
  };
  const path = "/Claim/" + claim.id;
  const headers = {
    "content-type": "application/fhir+json",
    accept: "application/fhir+json",
  };
  await remote(
    "CG_PAYER",
    path,
    { method: "PUT", headers, body: JSON.stringify(body) },
    60000,
  );
  const read = await remote("CG_PAYER", path, { headers }, 30000);
  if (
    read.id !== claim.id ||
    read.resourceType !== "Claim" ||
    read.total?.value !== claim.total.value ||
    read.total?.currency !== "INR" ||
    read.contained?.find((x: any) => x.id === "person")?.identifier?.[0]
      ?.value !== person
  )
    throw Error("Readback mismatch");
  return claim.id;
}
export async function dispatch(
  pool: pg.Pool,
  site: string,
  channels?: string[],
) {
  if (channels && !channels.length) return false;
  const j = (
    channels
      ? await pool.query("select * from lease_delivery($1,$2::text[])", [
          site,
          channels,
        ])
      : await pool.query("select * from lease_delivery($1)", [site])
  ).rows[0];
  if (!j) return false;
  let receipt = null;
  try {
    receipt = await send(j);
  } catch (e: any) {
    console.warn(
      JSON.stringify({
        delivery: j.id,
        channel: j.channel,
        result: "unconfirmed",
        type: e.name,
        status: e.integrationStatus,
      }),
    );
  }
  await pool.query("select end_delivery($1,$2,$3,$4)", [
    site,
    j.id,
    j.lease,
    receipt,
  ]);
  return true;
}
