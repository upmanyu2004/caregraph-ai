import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { route, paged, list, fail, log } from "./core.ts";
import { approveDraft } from "./copilot.ts";
import { append } from "./clinical.ts";
import { noteBody, observation, soap } from "../../packages/fhir/index.ts";
import { can } from "../../packages/auth/index.ts";
const id = z.coerce.number().int().positive().max(2147483647);
const invalid = () =>
  fail(
    409,
    "Action unavailable. Check assignment, stock or current status and refresh.",
  );
export function operations(app: FastifyInstance) {
  route(
    app,
    "GET",
    "allocation/:id",
    "document",
    "Admission planning",
    async (c) => {
      const n = id.parse((c.req.params as any).id);
      const dept = (
        await c.db.query("select dept from patient where site=$1 and id=$2", [
          c.site,
          n,
        ])
      ).rows[0]?.dept;
      if (!dept) invalid();
      const beds = (
        await c.db.query(
          "select b.id,b.room,w.name from bed b join room r on b.site=r.site and b.room=r.id join ward w on w.site=r.site and w.id=r.ward where b.site=$1 and (w.dept=$2 or w.icu) and state='Available' order by w.icu,b.id",
          [c.site, dept],
        )
      ).rows;
      const nurses = (
        await c.db.query(
          "select id,name,shift from staff where site=$1 and dept=$2 and job='Nurse' order by id",
          [c.site, dept],
        )
      ).rows;
      return { beds, nurses };
    },
    true,
  );
  route(
    app,
    "POST",
    "admissions/:id",
    "document",
    "Inpatient transition",
    async (c) => {
      const x = z
        .discriminatedUnion("op", [
          z.object({ op: z.literal("request") }),
          z.object({ op: z.literal("allocate"), bed: id, nurse: id }),
          z.object({
            op: z.literal("discharge"),
            review: z.uuid().optional(),
            fields: soap,
            reviewed: z.literal(true),
          }),
        ])
        .parse(c.req.body);
      const n = id.parse((c.req.params as any).id);
      if (x.op === "discharge") {
        const e = (
          await c.db.query(
            "select encounter id,patient from admission where site=$1 and id=$2 and state='Admitted'",
            [c.site, n],
          )
        ).rows[0];
        if (!e || Object.values(x.fields).some((v) => !v)) invalid();
        const r = noteBody(c.site, e, x.fields, "final", c.user.name);
        r.id = "discharge-" + c.site + "-" + e.id;
        r.type.text = "Discharge summary";
        if (x.review)
          await approveDraft(c, x.review, e.id, r.id, "Discharge draft");
        await append(c, e, r);
      }
      const result = (
        await c.db.query("select ward_action($1,$2,$3,$4,$5) ref", [
          c.site,
          x.op,
          n,
          x.op === "allocate" ? x.bed : null,
          x.op === "allocate" ? x.nurse : null,
        ])
      ).rows[0].ref;
      if (!result) invalid();
      await log(c.db, "Admission " + x.op, String(n));
      return { id: result };
    },
    true,
  );
  route(
    app,
    "POST",
    "nursing/:id",
    "nursing",
    "Inpatient vital",
    async (c) => {
      const n = id.parse((c.req.params as any).id);
      const p = (
        await c.db.query(
          "select encounter id,patient from admission where site=$1 and id=$2 and state='Admitted'",
          [c.site, n],
        )
      ).rows[0];
      if (!p) invalid();
      const value = z
        .number()
        .finite()
        .parse((c.req.body as any)?.value);
      const r = observation.parse({
        resourceType: "Observation",
        status: "final",
        id: "obs-" + crypto.randomUUID(),
        effectiveDateTime: new Date().toISOString(),
        subject: { reference: "Patient/" + c.site + "-" + p.patient },
        encounter: { reference: "Encounter/" + c.site + "-" + p.id },
        code: {
          text: "Heart rate",
          coding: [{ system: "http://loinc.org", code: "8867-4" }],
        },
        valueQuantity: {
          value,
          system: "http://unitsofmeasure.org",
          code: "/min",
          unit: "bpm",
        },
      });
      await append(c, p, r);
      return r;
    },
    true,
  );
  route(
    app,
    "POST",
    "orders/:id",
    "document",
    "Signed clinical order",
    async (c) => {
      const x = z
        .object({
          kind: z.enum(["Laboratory", "Prescription"]),
          item: z.string().optional(),
          instructions: z.string().trim().max(400),
          authorized: z.literal(true),
        })
        .parse(c.req.body);
      const n = id.parse((c.req.params as any).id);
      const e = (
        await c.db.query(
          "select id,patient from encounter where id=$1 and site=$2 and ended is null",
          [n, c.site],
        )
      ).rows[0];
      if (!e) invalid();
      const order = (
        await c.db.query("select order_create($1,$2,$3,$4) id", [
          c.site,
          n,
          x.kind,
          x.instructions,
        ])
      ).rows[0].id;
      if (!order) invalid();
      const lab = x.kind === "Laboratory";
      const item = x.item ?? (lab ? "Blood glucose" : "Demo medication A");
      if (
        !(
          await c.db.query("select choose_catalog($1,$2,$3) ok", [
            c.site,
            order,
            item,
          ])
        ).rows[0].ok
      )
        invalid();
      const ref = c.site + "-" + order;
      const r = {
        status: "active",
        intent: "order",
        subject: { reference: "Patient/" + c.site + "-" + e.patient },
        encounter: { reference: "Encounter/" + c.site + "-" + e.id },
        authoredOn: new Date().toISOString(),
        requester: { display: c.user.name },
        ...(lab
          ? {
              resourceType: "ServiceRequest",
              id: "lab-" + ref,
              code: {
                text: item,
                coding: [
                  {
                    system: "http://loinc.org",
                    code: item === "HbA1c" ? "4548-4" : "2339-0",
                  },
                ],
              },
            }
          : {
              resourceType: "MedicationRequest",
              id: "rx-" + ref,
              medicationCodeableConcept: { text: item },
              dosageInstruction: [{ text: x.instructions }],
            }),
      };
      await append(c, e, r);
      await log(c.db, "Authorized " + x.kind, String(order));
      return { id: order };
    },
    true,
  );
  route(
    app,
    "GET",
    "worklist",
    "",
    "Assigned worklist",
    async (c) => {
      const { q, page } = list.parse(c.req.query);
      const billing = can(c.user.role, "billing");
      if (!billing && !can(c.user.role, "pharmacy") && !can(c.user.role, "lab"))
        fail(403, "No worklist access.");
      return paged(
        c.db,
        "select * from " +
          (billing ? "invoice_queue" : "service_queue") +
          "($1) where strpos(lower(person||' '||patient||' '||id),lower($2))>0",
        [c.site, q],
        page,
        billing ? "issued desc,id desc" : "ordered desc,id desc",
      );
    },
    true,
  );
  route(
    app,
    "POST",
    "instrument/:id",
    "lab",
    "Instrument result received",
    async (c) => {
      const n = id.parse((c.req.params as any).id),
        tag = z.string().regex(/^[a-zA-Z0-9._-]{1,64}$/);
      const x = z
        .object({ confirmed: z.literal(true), reading: z.string().max(4096) })
        .strict()
        .parse(c.req.body);
      let data: unknown;
      try {
        data = JSON.parse(x.reading);
      } catch {
        return fail(400, "Choose a valid device JSON file.");
      }
      const m = z
        .object({
          device: tag,
          message: tag,
          sample: tag,
          code: z.enum(["2339-0", "4548-4"]),
          unit: z.enum(["mg/dL", "%"]),
          value: z.number().nonnegative().max(999999),
          patient: id,
        })
        .strict()
        .parse(data);
      const r = (
        await c.db.query("select order_step($1,$2,'result',$3) result", [
          c.site,
          n,
          m.value,
        ])
      ).rows[0].result;
      if (
        !r ||
        r.patient !== m.patient ||
        r.sample !== m.sample ||
        Number(r.value) !== m.value ||
        !(r.item === "HbA1c"
          ? m.code === "4548-4" && m.unit === "%"
          : r.item === "Blood glucose" &&
            m.code === "2339-0" &&
            m.unit === "mg/dL")
      )
        return fail(
          409,
          "Patient, specimen, test and units must match a processing order.",
        );
      await c.db.query(
        "insert into instrument_event(site,device,message,order_id,sample,actor) values($1,$2,$3,$4,$5,principal())",
        [c.site, m.device, m.message, n, m.sample],
      );
      return { state: r.state };
    },
    true,
  );
  route(
    app,
    "POST",
    "orders/:id/step",
    "",
    "Order transition",
    async (c) => {
      const n = id.parse((c.req.params as any).id);
      const x = z
        .object({
          op: z.enum([
            "collect",
            "process",
            "result",
            "verify",
            "publish",
            "dispense",
          ]),
          value: z.number().min(0).optional(),
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      const result = (
        await c.db.query("select order_step($1,$2,$3,$4) result", [
          c.site,
          n,
          x.op,
          x.value ?? null,
        ])
      ).rows[0].result;
      if (!result) invalid();
      await log(c.db, result.state, String(n));
      if (x.op === "publish") {
        const ref = c.site + "-" + n;
        const subject = {
          reference: "Patient/" + c.site + "-" + result.patient,
        };
        const encounter = {
          reference: "Encounter/" + c.site + "-" + result.encounter,
        };
        const hba = result.item === "HbA1c",
          unit = hba ? "%" : "mg/dL";
        const code = {
          text: result.item,
          coding: [
            { system: "http://loinc.org", code: hba ? "4548-4" : "2339-0" },
          ],
        };
        const common = {
          status: "final",
          subject,
          encounter,
          code,
          effectiveDateTime: new Date().toISOString(),
        };
        const e = { id: result.encounter, patient: result.patient };
        const obs = observation.parse({
          ...common,
          id: (hba ? "a1c-" : "glucose-") + ref,
          resourceType: "Observation",
          valueQuantity: {
            value: result.value,
            unit,
            code: unit,
            system: "http://unitsofmeasure.org",
          },
        });
        const rev = (
          await c.db.query(
            "select coalesce(max(revision),0)+1 n from resource where site=$1 and id=$2",
            [c.site, obs.id],
          )
        ).rows[0].n;
        await append(
          c,
          e,
          rev > 1 ? { ...obs, status: "corrected" } : obs,
          rev,
        );
        await append(
          c,
          e,
          {
            ...common,
            id: "report-" + ref,
            status: rev > 1 ? "corrected" : "final",
            resourceType: "DiagnosticReport",
            basedOn: [{ reference: "ServiceRequest/lab-" + ref }],
            result: [{ reference: "Observation/" + obs.id }],
          },
          rev,
        );
      }
      return { state: result.state, lot: result.lot };
    },
    true,
  );
  route(
    app,
    "POST",
    "invoices/:id/payment",
    "billing",
    "Sandbox payment",
    async (c) => {
      const n = id.parse((c.req.params as any).id);
      const { amount, reference } = z
        .object({
          amount: z.string().regex(/^\d{1,9}(\.\d{1,2})?$/),
          reference: z.uuid(),
        })
        .parse(c.req.body);
      const [whole, part = ""] = amount.split(".");
      const minor = Number(whole) * 100 + Number(part.padEnd(2, "0"));
      if (
        !(
          await c.db.query("select sandbox_payment($1,$2,$3,$4) ok", [
            c.site,
            n,
            minor,
            reference,
          ])
        ).rows[0].ok
      )
        invalid();
      return { sandbox: true, minor };
    },
    true,
  );
}
