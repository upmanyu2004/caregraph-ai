import { z } from "zod";
import { facts, historyResource } from "../../packages/fhir/history.ts";
import { approveDraft } from "./copilot.ts";
import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { route, fail, list, paged, log, type Context } from "./core.ts";
import {
  observation,
  patientR4,
  encounterR4,
  noteBody,
  noteFields,
  soap,
  vitals,
} from "../../packages/fhir/index.ts";
import { can } from "../../packages/auth/index.ts";
const id = z.coerce.number().int().positive().max(2147483647);
const text = z.string().trim().min(2).max(100);
const starts = z.iso.datetime({ offset: true }).refine((x) => {
  const local = new Date(Date.parse(x) + 19800000);
  return (
    Date.parse(x) > Date.now() &&
    local.getUTCHours() >= 8 &&
    local.getUTCHours() < 18 &&
    [0, 30].includes(local.getUTCMinutes()) &&
    Date.parse(x) % 60000 === 0
  );
}, "Use a future half hour between 08:00 and 18:00 IST");
const rid = (c: Context) => id.parse((c.req.params as any).id);
async function patient(c: Context, p: number) {
  const x = (
    await c.db.query(
      "select p.*,s.name clinician,d.name department from patient p join staff s on (s.site,s.id)=(p.site,p.doctor) join department d on (d.site,d.id)=(p.site,p.dept) where p.site=$1 and p.id=$2",
      [c.site, p],
    )
  ).rows[0];
  if (!x) fail(404, "Patient unavailable for this care relationship.");
  return x;
}
async function visit(c: Context, n: number) {
  const x = (
    await c.db.query(
      "select e.* from encounter e join clinical_context() m on m.site=e.site and m.staff_id=e.doctor where e.site=$1 and e.id=$2 for update of e",
      [c.site, n],
    )
  ).rows[0];
  if (!x) fail(404, "Consultation unavailable.");
  return x;
}
export async function append(c: Context, e: any, body: any, rev = 1) {
  await c.db.query(
    "insert into resource(site,id,revision,patient,encounter,kind,body,author,source) values($1,$2,$3,$4,$5,$6,$7,$8,'CareGraph')",
    [c.site, body.id, rev, e.patient, e.id, body.resourceType, body, c.user.id],
  );
}
export function clinical(app: FastifyInstance) {
  route(
    app,
    "GET",
    "patients",
    "patients",
    "Patient directory",
    async ({ db, req }) => {
      const { q, page } = list.parse(req.query);
      return paged(
        db,
        "select p.id,p.name,p.dob,p.gender,p.site,s.name clinician,d.name department from patient p join staff s on (s.site,s.id)=(p.site,p.doctor) join department d on (d.site,d.id)=(p.site,p.dept) where not exists(select 1 from identity_review x where x.site=p.site and x.candidate=p.id and x.state='Merged') and strpos(lower(p.name||' '||p.id),lower($1))>0",
        [q],
        page,
        "id desc",
      );
    },
    true,
  );
  route(
    app,
    "GET",
    "clinicians",
    "register",
    "Booking directory",
    async ({ db }) =>
      (
        await db.query(
          "select s.id,s.name,d.name department from staff s join department d on s.site=d.site and s.dept=d.id where job='Doctor' order by s.id",
        )
      ).rows,
    true,
  );
  route(
    app,
    "POST",
    "patients",
    "register",
    "Registration",
    async (c) => {
      const x = z
        .object({
          name: text,
          dob: z.iso
            .date()
            .refine((s) => Date.parse(s) <= Date.now() && s >= "1900-01-01"),
          gender: z.enum(["female", "male", "other", "unknown"]),
          phone: z.string().regex(/^\+?[0-9]{8,15}$/),
          emergency: z.string().max(120),
          doctor: id,
        })
        .strict()
        .parse(c.req.body);
      await c.db.query("select pg_advisory_xact_lock(hashtext($1))", [
        c.site + x.name.toLowerCase() + x.dob,
      ]);
      if (
        (
          await c.db.query(
            "select 1 from patient where lower(name)=lower($1) and dob=$2",
            [x.name, x.dob],
          )
        ).rowCount
      )
        fail(
          409,
          "Possible duplicate. Review existing patients before registering.",
        );
      const p = (
        await c.db.query(
          "insert into patient(site,dept,doctor,name,dob,gender,phone,emergency) select site,dept,id,$1,$2,$3,$4,$5 from staff where site=$6 and id=$7 and job='Doctor' returning id",
          [x.name, x.dob, x.gender, x.phone, x.emergency, c.site, x.doctor],
        )
      ).rows[0];
      if (!p) fail(400, "Choose a clinician from this hospital.");
      await log(c.db, "Registered MRN", String(p.id));
      return p;
    },
    true,
  );
  route(
    app,
    "GET",
    "appointments",
    "schedule",
    "Appointment queue",
    async ({ db, req }) => {
      const { page, q, state, date } = list
        .extend({
          state: z
            .enum(["Booked", "Completed", "Checked in", "Cancelled", ""])
            .default(""),
          date: z.union([z.iso.date(), z.literal("")]).default(""),
        })
        .parse(req.query);
      return paged(
        db,
        "select a.*,p.name,s.name clinician,d.name department from appointment a join patient p on (p.site,p.id)=(a.site,a.patient) join staff s on (s.site,s.id)=(a.site,a.doctor) join department d on (d.site,d.id)=(a.site,a.dept) where ($1='' or a.state=$1) and ($2='' or a.starts::date=nullif($2,'')::date) and strpos(lower(p.name||' '||s.name||' '||p.id),lower($3))>0",
        [state, date, q],
        page,
        "case state when 'Checked in' then 1 when 'Booked' then 2 else 3 end,starts,id",
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "appointments",
    "schedule",
    "Appointment booked",
    async (c) => {
      const x = z.object({ patient: id, starts }).parse(c.req.body);
      const p = await patient(c, x.patient);
      const appointment = (
        await c.db.query(
          "insert into appointment(site,patient,doctor,dept,starts,state) values($1,$2,$3,$4,$5,'Booked') returning *",
          [c.site, p.id, p.doctor, p.dept, x.starts],
        )
      ).rows[0];
      await log(c.db, "Booked slot", String(appointment.id));
      return appointment;
    },
    true,
  );
  route(
    app,
    "POST",
    "walkins",
    "register",
    "Walk-in check-in",
    async (c) => {
      const p = await patient(c, id.parse((c.req.body as any)?.patient));
      await c.db.query("select pg_advisory_xact_lock($1)", [p.id]);
      if (
        (
          await c.db.query(
            "select 1 from appointment where site=$1 and patient=$2 and state='Checked in'",
            [c.site, p.id],
          )
        ).rowCount
      )
        fail(409, "This patient is already checked in.");
      const row = (
        await c.db.query(
          "insert into appointment(site,patient,doctor,dept,starts,state,arrived) values($1,$2,$3,$4,now(),'Checked in',now()) returning id",
          [c.site, p.id, p.doctor, p.dept],
        )
      ).rows[0];
      await log(c.db, "Walk-in", String(row.id));
      return row;
    },
    true,
  );
  route(
    app,
    "POST",
    "appointments/:id",
    "schedule",
    "Appointment update",
    async (c) => {
      const { op, slot } = z
        .object({
          op: z.enum(["cancel", "checkin", "reschedule", "start"]),
          slot: starts.optional(),
        })
        .parse(c.req.body);
      const n = rid(c);
      const a = (
        await c.db.query(
          "select *,starts::date=current_date today from appointment where site=$1 and id=$2 for update",
          [c.site, n],
        )
      ).rows[0];
      if (!a) fail(404, "Appointment unavailable.");
      if (op === "start") {
        if (!can(c.user.role, "document"))
          fail(403, "Only assigned clinicians may start a visit.");
        if (a.state !== "Checked in") fail(409, "Check in this patient first.");
        const result = await c.db.query(
          "insert into encounter(site,patient,dept,doctor,kind,started,appointment,wait_min) values($1,$2,$3,$4,'OPD',now(),$5,greatest(0,extract(epoch from (now()-$6::timestamptz))/60)::int) returning id",
          [c.site, a.patient, a.dept, a.doctor, n, a.arrived],
        );
        return result.rows[0];
      }
      if (a.state !== "Booked") fail(409, "Only booked visits can be changed.");
      if (op === "reschedule" && !slot) fail(400, "Select a new time.");
      if (op === "checkin" && !a.today)
        fail(409, "Only today's patients may check in.");
      await c.db.query(
        "update appointment set state=$3,arrived=case when $3='Checked in' then now() end,starts=coalesce($4::timestamptz,starts) where site=$1 and id=$2",
        [
          c.site,
          n,
          op === "cancel"
            ? "Cancelled"
            : op === "checkin"
              ? "Checked in"
              : "Booked",
          op === "reschedule" ? slot : null,
        ],
      );
      await log(c.db, op, String(n));
    },
    true,
  );
  route(
    app,
    "GET",
    "chart/:id",
    "chart",
    "Treatment · chart read",
    async (c) => {
      const p = await patient(c, rid(c));
      const get = async (sql: string) =>
        (await c.db.query(sql, [c.site, p.id])).rows;
      const encounters = await get(
        "select * from encounter where site=$1 and (patient=$2 or patient in(select candidate from identity_review where site=$1 and patient=$2 and state='Merged')) order by started desc",
      );
      const records = await get(
        "select * from resource where site=$1 and (patient=$2 or patient in(select candidate from identity_review where site=$1 and patient=$2 and state='Merged')) order by recorded desc,revision desc",
      );
      const orders = await get("select * from orders_for_chart($1,$2)");
      const appointments = await get(
        "select * from appointment where site=$1 and patient=$2 and state in ('Booked','Checked in') order by starts",
      );
      const visible = records.filter(
        (r) => r.body.docStatus !== "preliminary" || r.author === c.user.id,
      );
      const admission = (
        await get(
          "select a.*,s.name nurse_name from admission a left join staff s on s.site=a.site and s.id=a.nurse where a.site=$1 and a.patient=$2 and a.state<>'Discharged'",
        )
      )[0];
      return {
        admission,
        patient: p,
        partner: !!process.env.CG_SMART_ISSUER,
        encounters,
        orders,
        appointments,
        records: visible.map((r) => ({
          ...r,
          fields:
            r.kind === "DocumentReference" ? noteFields(r.body) : undefined,
        })),
      };
    },
    true,
  );
  route(
    app,
    "POST",
    "visits/:id/notes",
    "document",
    "Treatment · SOAP revision",
    async (c) => {
      const { fields, revision, op, reviewed, review } = z
        .object({
          fields: soap,
          revision: z.number().int().min(0),
          op: z.enum(["draft", "sign", "amend"]),
          reviewed: z.boolean(),
          review: z.uuid().optional(),
        })
        .parse(c.req.body);
      const e = await visit(c, rid(c));
      if (e.kind !== "OPD" || !e.appointment)
        fail(409, "Only scheduled consultations support signing.");
      const last =
        (
          await c.db.query(
            "select max(revision) rev from resource where site=$1 and id=$2",
            [c.site, "soap-" + c.site + "-" + e.id],
          )
        ).rows[0].rev ?? 0;
      if (
        last !== revision ||
        Boolean(e.ended) !== (op === "amend") ||
        (op === "amend" && !last)
      )
        fail(409, "This record changed. Reopen it before editing.");
      if (
        op !== "draft" &&
        (!reviewed || Object.values(fields).some((x) => !x))
      )
        fail(400, "Complete all SOAP sections and confirm your review.");
      const status =
        op === "draft" ? "preliminary" : op === "sign" ? "final" : "amended";
      const resource = noteBody(c.site, e, fields, status, c.user.name);
      if (review) {
        if (!reviewed || op !== "sign")
          fail(400, "Review and sign assisted content before saving.");
        await approveDraft(c, review, e.id, resource.id, "SOAP draft");
      }
      await append(c, e, resource, last + 1);
      if (op === "sign") {
        await c.db.query(
          "update encounter set ended=now() where site=$1 and id=$2",
          [c.site, e.id],
        );
        await c.db.query(
          "update appointment set state='Completed' where site=$1 and id=$2",
          [c.site, e.appointment],
        );
        await c.db.query(
          "insert into invoice(site,encounter,amount) select id,$2,tariff from hospital where id=$1",
          [c.site, e.id],
        );
      }
      await log(c.db, "SOAP " + status, resource.id + " v" + (last + 1));
      return { revision: last + 1, status };
    },
    true,
  );
  route(
    app,
    "POST",
    "visits/:id/observations",
    "document",
    "Treatment · observation",
    async (c) => {
      const e = await visit(c, rid(c));
      if (e.ended) fail(409, "This visit is closed.");
      const x = z
        .object({
          metric: z.enum(
            Object.keys(vitals) as [
              keyof typeof vitals,
              ...(keyof typeof vitals)[],
            ],
          ),
          value: z.number().finite(),
        })
        .parse(c.req.body);
      const [code, ucum, unit] = vitals[x.metric];
      const r = observation.parse({
        resourceType: "Observation",
        status: "final",
        id: "obs-" + randomUUID(),
        effectiveDateTime: new Date().toISOString(),
        subject: { reference: "Patient/" + c.site + "-" + e.patient },
        encounter: { reference: "Encounter/" + c.site + "-" + e.id },
        code: {
          text: x.metric,
          coding: [{ system: "http://loinc.org", code }],
        },
        valueQuantity: {
          value: x.value,
          system: "http://unitsofmeasure.org",
          code: ucum,
          unit,
        },
      });
      await append(c, e, r);
      return r;
    },
    true,
  );
  route(
    app,
    "GET",
    "fhir/Patient/:id",
    "chart",
    "Treatment · FHIR Patient",
    async (c) => patientR4(await patient(c, rid(c))),
    true,
  );
  route(
    app,
    "GET",
    "fhir/:kind",
    "chart",
    "Treatment · FHIR search",
    async (c) => {
      const kind = z
        .enum([
          "Observation",
          "DocumentReference",
          "Encounter",
          "ServiceRequest",
          "Procedure",
          "Provenance",
          "DiagnosticReport",
          "MedicationRequest",
          "MedicationDispense",
          "MedicationAdministration",
          "Condition",
          "AllergyIntolerance",
          "CarePlan",
          "FamilyMemberHistory",
          "Immunization",
        ])
        .parse((c.req.params as any).kind);
      const p = await patient(c, id.parse((c.req.query as any).patient));
      const result =
        kind === "Encounter"
          ? (
              await c.db.query(
                "select * from encounter where site=$1 and patient=$2",
                [c.site, p.id],
              )
            ).rows.map(encounterR4)
          : (
              await c.db.query(
                "select distinct on(id) body from resource where site=$1 and patient=$2 and kind=$3 and coalesce(body->>'docStatus','')<>'preliminary' order by id,revision desc",
                [c.site, p.id, kind],
              )
            ).rows.map((x) => x.body);
      await log(c.db, "FHIR " + kind, String(p.id));
      return {
        resourceType: "Bundle",
        type: "searchset",
        total: result.length,
        entry: result.map((resource) => ({ resource })),
      };
    },
    true,
  );
  route(
    app,
    "GET",
    "availability",
    "",
    "Appointment availability",
    async (c) => {
      if (!can(c.user.role, "schedule") && !can(c.user.role, "self"))
        fail(403, "Scheduling access required.");
      const x = z
        .object({ patient: id, date: z.iso.date() })
        .parse(c.req.query);
      await patient(c, x.patient);
      return (
        await c.db.query("select slot from busy_slots($1,$2)", [
          x.patient,
          x.date,
        ])
      ).rows.map((row) => row.slot);
    },
    true,
  );
  route(
    app,
    "POST",
    "visits/:id/history",
    "document",
    "Treatment · add chart item",
    async (c) => {
      const e = await visit(c, rid(c));
      if (e.ended) fail(409, "Consultation is closed.");
      const r = historyResource(c.site, e, facts.parse(c.req.body));
      await append(c, e, r);
      return r;
    },
    true,
  );
  route(
    app,
    "GET",
    "portal",
    "self",
    "Patient · own record",
    async (c) => {
      const data = (
        await c.db.query(
          "select personal_timeline(patient_id) data from clinical_context()",
        )
      ).rows[0]?.data;
      if (!data) fail(403, "No linked record.");
      data.medications = (
        await c.db.query("select * from patient_medications($1,$2)", [
          c.site,
          data.person.id,
        ])
      ).rows;
      return {
        ...data,
        records: data.records.map((r: any) =>
          r.resourceType === "DocumentReference"
            ? { ...r, fields: noteFields(r) }
            : r,
        ),
      };
    },
    true,
  );
  route(
    app,
    "POST",
    "portal/book",
    "self",
    "Patient · self booking",
    async (c) => {
      const { starts: time } = z.object({ starts }).strict().parse(c.req.body);
      const me = (await c.db.query("select patient_id from clinical_context()"))
        .rows[0];
      const p = await patient(c, me.patient_id);
      const a = (
        await c.db.query(
          "insert into appointment(site,patient,doctor,dept,starts,state) values($1,$2,$3,$4,$5,'Booked') returning id",
          [c.site, p.id, p.doctor, p.dept, time],
        )
      ).rows[0];
      await log(c.db, "Self booking", String(a.id));
      return a;
    },
    true,
  );
  route(
    app,
    "GET",
    "delivery",
    "integration",
    "Integration status",
    async (c) => (await c.db.query("select * from delivery_health()")).rows,
  );
}
