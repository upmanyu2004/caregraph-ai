import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { route, fail, log, type Context } from "./core.ts";
import { can } from "../../packages/auth/index.ts";
export const key = z.coerce.number().int().positive().max(2147483647);
export const title = z.string().trim().min(2).max(120);
export const prose = z.string().trim().min(3).max(2000);
export const keyOf = (c: Context) => key.parse((c.req.params as any).id);
export const blocked = (
  msg = "This action is unavailable or has already been completed.",
) => fail(409, msg);
export async function own(c: Context) {
  const m = (
    await c.db.query("select * from clinical_context() where site=$1", [c.site])
  ).rows[0];
  if (!m) fail(403, "No site membership.");
  return m;
}
export async function subject(c: Context, id: number) {
  const p = (
    await c.db.query("select * from patient where site=$1 and id=$2", [
      c.site,
      id,
    ])
  ).rows[0];
  if (!p) fail(404, "Patient unavailable.");
  return p;
}
export function continuity(app: FastifyInstance) {
  route(
    app,
    "GET",
    "calendar",
    "schedule",
    "Calendar read",
    async (c) => {
      const { start, mode } = z
        .object({ start: z.iso.date(), mode: z.enum(["week", "month"]) })
        .parse(c.req.query);
      return (
        await c.db.query(
          "select a.id,a.starts,a.state,a.patient,p.name,s.name clinician,a.arrived from appointment a join patient p on p.site=a.site and p.id=a.patient join staff s on s.site=a.site and s.id=a.doctor where a.site=$1 and a.starts>=$2::date and a.starts<($2::date+$3::int) order by a.starts,a.id",
          [c.site, start, mode === "week" ? 7 : 42],
        )
      ).rows;
    },
    true,
  );
  route(
    app,
    "GET",
    "matches",
    "patients",
    "Identity review",
    async (c) => {
      return (
        await c.db.query(
          "select r.*,p.name preferred,q.name other,p.dob from identity_review r join patient p on (r.site,r.patient)=(p.site,p.id) join patient q on (r.site,r.candidate)=(q.site,q.id) where r.site=$1 order by r.id desc",
          [c.site],
        )
      ).rows;
    },
    true,
  );
  route(
    app,
    "POST",
    "matches",
    "register",
    "Duplicate proposed",
    async (c) => {
      const { patient, candidate, reason } = z
        .object({ patient: key, candidate: key, reason: prose })
        .parse(c.req.body);
      if (
        !(
          await c.db.query("select identity_valid($1,$2,$3) ok", [
            c.site,
            patient,
            candidate,
          ])
        ).rows[0].ok
      )
        blocked(
          "Require matching birth dates, name or phone, the same doctor and no active visit, admission or portal on the duplicate.",
        );
      return (
        await c.db.query(
          "insert into identity_review(site,patient,candidate,reason,proposed) values($1,$2,$3,$4,principal()) returning id",
          [c.site, patient, candidate, reason],
        )
      ).rows[0];
    },
    true,
  );
  route(
    app,
    "POST",
    "matches/:id",
    "document",
    "Identity decision",
    async (c) => {
      const x = z
        .object({
          state: z.enum(["Merged", "Rejected", "Reversed"]),
          decision: prose,
          reviewed: z.literal(true),
        })
        .parse(c.req.body);
      const r = (
        await c.db.query(
          "select * from identity_review where site=$1 and id=$2 for update",
          [c.site, keyOf(c)],
        )
      ).rows[0];
      if (
        !r ||
        r.proposed === c.user.id ||
        r.state !== (x.state === "Reversed" ? "Merged" : "Pending")
      )
        blocked();
      if (x.state === "Merged") {
        for (const n of [r.patient, r.candidate].sort((a, b) => a - b))
          await c.db.query("select pg_advisory_xact_lock($1)", [n]);
        if (
          !(
            await c.db.query("select identity_valid($1,$2,$3) ok", [
              c.site,
              r.patient,
              r.candidate,
            ])
          ).rows[0].ok
        )
          blocked("Resolve active obligations first.");
      }
      await c.db.query(
        "update identity_review set state=$3,reviewer=principal(),decision=concat_ws(' / ',decision,$4::text) where site=$1 and id=$2",
        [c.site, r.id, x.state, x.decision],
      );
      await log(c.db, "Identity " + x.state, String(r.id));
    },
    true,
  );
  route(
    app,
    "GET",
    "templates",
    "document",
    "Consultation templates",
    async (c) =>
      (
        await c.db.query(
          "select specialty,prompts from note_template where site=$1",
          [c.site],
        )
      ).rows,
    true,
  );
  route(
    app,
    "POST",
    "templates",
    "document",
    "Customize template",
    async (c) => {
      const x = z
        .object({
          specialty: title,
          prompts: z.object({
            subjective: title,
            objective: title,
            assessment: title,
            plan: title,
          }),
        })
        .parse(c.req.body);
      await c.db.query(
        "insert into note_template values($1,principal(),$2,$3) on conflict(site,actor,specialty) do update set prompts=excluded.prompts",
        [c.site, x.specialty, x.prompts],
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "images/:id",
    "document",
    "Added reference image",
    async (c) => {
      const p = await subject(c, keyOf(c));
      const x = z
        .object({
          title,
          confirmed: z.literal(true),
          image: z
            .object({
              width: key.max(400),
              height: key.max(400),
              pixels: z.base64().max(120000),
            })
            .strict(),
        })
        .strict()
        .parse(c.req.body);
      const { width, height, pixels } = x.image,
        bytes = Buffer.from(pixels, "base64");
      if (
        bytes.length !== width * height * 3 ||
        bytes.toString("base64") !== pixels
      )
        fail(400, "Image dimensions do not match.");
      return (
        await c.db.query(
          "insert into chart_image(site,patient,id,title,author,width,height,pixels) values($1,$2,$3,$4,principal(),$5,$6,$7) returning id",
          [c.site, p.id, randomUUID(), x.title, width, height, bytes],
        )
      ).rows[0];
    },
    true,
  );
  route(
    app,
    "GET",
    "images/:id",
    "",
    "Read reference image",
    async (c) => {
      if (!can(c.user.role, "chart") && !can(c.user.role, "self"))
        fail(403, "Care access required.");
      const x = (
        await c.db.query(
          "select width,height,pixels from chart_image where site=$1 and id=$2",
          [c.site, z.uuid().parse((c.req.params as any).id)],
        )
      ).rows[0];
      if (!x) fail(404, "Image unavailable.");
      return { ...x, pixels: x.pixels.toString("base64") };
    },
    true,
  );
  route(
    app,
    "POST",
    "documents/:id",
    "document",
    "Added clinical text document",
    async (c) => {
      const p = await subject(c, keyOf(c));
      const x = z
        .object({
          title,
          body: z
            .string()
            .trim()
            .min(1)
            .max(48000)
            .refine(
              (s) =>
                !/[\x00-\x08\x0b\x0c\x0e-\x1f\uFFFD]/.test(s) &&
                Buffer.byteLength(s) <= 48000,
            ),
        })
        .strict()
        .parse(c.req.body);
      return (
        await c.db.query(
          "insert into attachment values($1,$2,$3,$4,$5,principal()) returning id",
          [c.site, randomUUID(), p.id, x.title, x.body],
        )
      ).rows[0];
    },
    true,
  );
  route(
    app,
    "GET",
    "documents/:id",
    "",
    "Documents and permissions",
    async (c) => {
      if (!can(c.user.role, "chart") && !can(c.user.role, "self"))
        fail(403, "Requires care access.");
      const p = await subject(c, keyOf(c));
      return {
        images: (
          await c.db.query(
            "select id,title,author,created,width,height from chart_image where site=$1 and patient=$2 order by created desc",
            [c.site, p.id],
          )
        ).rows,
        files: (
          await c.db.query(
            "select * from attachment where site=$1 and patient=$2 order by created desc",
            [c.site, p.id],
          )
        ).rows,
        consents: (
          await c.db.query(
            "select distinct on(purpose,recipient) * from consent_event where site=$1 and patient=$2 order by purpose,recipient,id desc",
            [c.site, p.id],
          )
        ).rows,
      };
    },
    true,
  );
  route(
    app,
    "POST",
    "consent",
    "self",
    "Patient consent",
    async (c) => {
      const x = z
        .object({
          purpose: z.enum(["Referral", "Caregiver", "Messaging"]),
          recipient: title,
          granted: z.boolean(),
        })
        .strict()
        .parse(c.req.body);
      const m = await own(c);
      if (
        x.purpose === "Caregiver" &&
        x.granted &&
        !(
          await c.db.query("select caregiver_allowed($1,$2) ok", [
            c.site,
            x.recipient,
          ])
        ).rows[0].ok
      )
        blocked("Choose a different, enabled caregiver in your hospital.");
      if (
        x.purpose === "Referral" &&
        (x.recipient === c.site ||
          !["central", "community", "heart"].includes(x.recipient))
      )
        blocked();
      await c.db.query("select pg_advisory_xact_lock($1)", [m.patient_id]);
      const r = (
        await c.db.query(
          "insert into consent_event(site,patient,purpose,recipient,granted,actor) values($1,$2,$3,$4,$5,principal()) returning id",
          [c.site, m.patient_id, x.purpose, x.recipient, x.granted],
        )
      ).rows[0];
      await log(
        c.db,
        x.granted ? "Consent granted" : "Consent withdrawn",
        String(r.id),
      );
      return r;
    },
    true,
  );
  route(
    app,
    "GET",
    "shared",
    "self",
    "Caregiver · read granted observations",
    async (c) => {
      const rows = (
        await c.db.query("select * from caregiver_data($1)", [c.site])
      ).rows;
      for (const r of rows)
        await log(c.db, "Caregiver read", String(r.patient));
      return rows;
    },
    true,
  );
  route(app, "GET", "inbox", "", "Notifications read", async (c) => ({
    items: (
      await c.db.query(
        "select * from inbox order by (state='Done'),id desc limit 100",
      )
    ).rows,
    channels: {
      mail: process.env.CG_MAIL === "true",
      sms: process.env.CG_TEXT === "true",
      private: process.env.CG_PROFILE === "private",
    },
    deliveries: (
      await c.db.query(
        "select id,source_id,channel,status from delivery_job where channel<>'Claim' order by id desc limit 5",
      )
    ).rows,
    preferences: (await c.db.query("select * from preferences")).rows[0] ?? {
      reminders: true,
      channel: "In app",
    },
  }));
  route(
    app,
    "POST",
    "inbox/:id",
    "",
    "Notification acknowledgement",
    async (c) => {
      const { state } = z
        .object({ state: z.enum(["Acknowledged", "Done"]) })
        .parse(c.req.body);
      if (
        !(
          await c.db.query(
            "update inbox set state=$3 where site=$1 and id=$2 and state<>'Done'",
            [c.site, keyOf(c), state],
          )
        ).rowCount
      )
        blocked();
    },
    true,
  );
  route(
    app,
    "POST",
    "preferences",
    "self",
    "Notification preferences",
    async (c) => {
      const x = z
        .object({
          reminders: z.boolean(),
          channel: z.enum([
            "In app",
            "Sandbox SMS",
            "Sandbox email",
            "Email",
            "SMS",
          ]),
        })
        .parse(c.req.body);
      if (
        (x.channel === "Email" && process.env.CG_MAIL !== "true") ||
        (x.channel === "SMS" && process.env.CG_TEXT !== "true") ||
        (x.channel.startsWith("Sandbox") && process.env.CG_PROFILE)
      )
        fail(400, "Channel unavailable.");
      await c.db.query(
        "insert into preferences values($1,principal(),$2,$3) on conflict(site,actor) do update set reminders=excluded.reminders,channel=excluded.channel",
        [c.site, x.reminders, x.channel],
      );
    },
    true,
  );
}
