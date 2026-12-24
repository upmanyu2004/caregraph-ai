import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { route, fail, log, type Context } from "./core.ts";
import { allow, rows, exec } from "./enterprise.ts";
import { blocked, key, keyOf, prose, title } from "./continuity.ts";
import { verifyStudy } from "./partners.ts";
const slot = z.object({
  room: z.enum(["Theatre 1", "Theatre 2", "CT", "MRI", "X-ray", "Ultrasound"]),
  starts: z.iso
    .datetime({ offset: true })
    .refine((s) => Date.parse(s) % 900000 === 0 && Date.parse(s) > Date.now()),
  minutes: z.number().int().min(15).max(480).multipleOf(15),
  team: z.array(key).max(10).default([]),
});
async function allocate(c: Context, b: any, s: z.infer<typeof slot>) {
  const theatre = b.kind === "Surgery";
  if (
    (theatre && !s.room.startsWith("Theatre")) ||
    (!theatre && s.room !== b.service)
  )
    blocked("Choose a room suitable for the procedure.");
  const members = [...new Set([b.doctor, ...s.team])];
  if (theatre && members.length < 2) blocked("Add a surgical team member.");
  if (
    (
      await rows(c, "select id from staff where site=$1 and id=any($2)", [
        members,
      ])
    ).length !== members.length
  )
    blocked("Team member is unavailable.");
  const keys = [
    "room/" + s.room,
    "patient/" + b.patient,
    ...members.map((x) => "staff/" + x),
  ].sort();
  await c.db.query("delete from booking_lock where site=$1 and booking=$2", [
    c.site,
    b.id,
  ]);
  await c.db.query(
    "insert into booking_lock select $1,k,$3::timestamptz+i*interval '15 minutes',$2 from unnest($4::text[]) k,generate_series(0,$5::int/15-1)i order by k,i",
    [c.site, b.id, s.starts, keys, s.minutes],
  );
  await c.db.query(
    "update booking set state='Scheduled',room=$3,starts=$4,ends=$4::timestamptz+$5::int*interval '1 minute',team=$6 where site=$1 and id=$2",
    [c.site, b.id, s.room, s.starts, s.minutes, members],
  );
}
export function scheduling(app: FastifyInstance) {
  route(
    app,
    "GET",
    "procedures",
    "procedures",
    "Imaging and theatre schedule",
    async (c) => ({
      preview:
        process.env.CG_PROFILE === "private" && !!process.env.CG_PACS_URL,
      archive: !!process.env.CG_PACS_URL,
      cases: await rows(
        c,
        "select * from booking where site=$1 order by starts desc nulls first,id desc",
      ),
      staff: await rows(
        c,
        "select id,name from staff where site=$1 order by id",
      ),
      beds:
        c.user.role === "surgeon"
          ? await rows(
              c,
              "select id,room from bed where site=$1 and state='Available' order by id",
            )
          : [],
      visits:
        c.user.role === "radiology"
          ? []
          : await rows(
              c,
              "select e.id,e.patient,p.name,e.kind from encounter e join patient p on p.id=e.patient and p.site=e.site where e.site=$1 order by e.started desc limit 200",
            ),
    }),
    true,
  );
  route(
    app,
    "POST",
    "procedures",
    "document",
    "Procedure requested",
    async (c) => {
      const x = z
        .object({
          kind: z.enum(["Surgery", "Imaging"]),
          encounter: key,
          service: title,
          indication: prose,
        })
        .parse(c.req.body);
      if (x.kind === "Surgery") allow(c, "surgeon");
      else z.enum(["CT", "MRI", "X-ray", "Ultrasound"]).parse(x.service);
      const r = await exec(
        c,
        "insert into booking(site,kind,patient,encounter,doctor,service,state,docs) select site,$3,patient,id,doctor,$4,'Ordered',$5 from encounter where site=$1 and id=$2 returning *",
        [x.encounter, x.kind, x.service, { indication: x.indication }],
      );
      if (x.kind === "Surgery") await allocate(c, r, slot.parse(c.req.body));
      return { id: r.id };
    },
    true,
  );
  route(
    app,
    "POST",
    "procedures/:id",
    "procedures",
    "Scheduled care action",
    async (c) => {
      const x = z
        .object({
          op: z.enum(["Schedule", "Cancel", "Prepare", "Document", "Finalize"]),
          report: prose.optional(),
          anesthesia: prose.optional(),
          postop: prose.optional(),
          uid: z
            .string()
            .regex(/^urn:oid:[0-9]+(\.[0-9]+)+$/)
            .optional(),
          recovery: key.optional(),
          equipment: z.literal(true).optional(),
          preop: z.literal(true).optional(),
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      const b = (
        await rows(
          c,
          "select * from booking where site=$1 and id=$2 for update",
          [keyOf(c)],
        )
      )[0];
      if (!b) fail(404, "Procedure unavailable.");
      const surgery = b.kind === "Surgery";
      if (surgery) allow(c, "surgeon");
      else allow(c, "radiology");
      if (["Ordered", "Scheduled"].includes(b.state) && x.op === "Schedule")
        await allocate(c, b, slot.parse(c.req.body));
      else if (
        x.op === "Cancel" &&
        ["Ordered", "Scheduled", "Ready"].includes(b.state)
      ) {
        await c.db.query(
          "delete from booking_lock where site=$1 and booking=$2",
          [c.site, b.id],
        );
        await c.db.query(
          "update booking set state='Cancelled' where site=$1 and id=$2",
          [c.site, b.id],
        );
      } else if (
        surgery &&
        x.op === "Prepare" &&
        b.state === "Scheduled" &&
        x.preop &&
        x.equipment &&
        x.recovery
      ) {
        await c.db.query(
          "update booking set state='Ready',recovery=$3,docs=docs||$4 where site=$1 and id=$2",
          [
            c.site,
            b.id,
            x.recovery,
            { preop: true, equipment: true, reviewedBy: c.user.id },
          ],
        );
      } else if (
        x.op === "Document" &&
        x.report &&
        b.state === (surgery ? "Ready" : "Scheduled") &&
        (surgery ? x.anesthesia && x.postop : x.uid)
      ) {
        await c.db.query(
          "update booking set state='Documented',docs=docs||$3 where site=$1 and id=$2",
          [
            c.site,
            b.id,
            {
              ...x,
              author: c.user.id,
              archive:
                !surgery && process.env.CG_PACS_URL
                  ? await verifyStudy(b, x.uid!)
                  : undefined,
            },
          ],
        );
      } else if (x.op === "Finalize" && b.state === "Documented") {
        if (!surgery && process.env.CG_PACS_URL)
          await verifyStudy(b, b.docs.uid);
        await exec(c, "select book_finish($1,$2) ok", [b.id]);
      } else blocked();
      await log(c.db, b.kind + " " + x.op, String(b.id));
    },
    true,
  );
  route(
    app,
    "GET",
    "emergency",
    "emergency",
    "Emergency worklist",
    async (c) => ({
      preview:
        process.env.CG_PROFILE === "private" && !!process.env.CG_PACS_URL,
      archive: !!process.env.CG_PACS_URL,
      cases: await rows(
        c,
        "select * from emergency_case where site=$1 order by id desc",
      ),
      beds: await rows(
        c,
        "select id,room,state from bed where site=$1 order by id",
      ),
    }),
    true,
  );
  route(
    app,
    "POST",
    "emergency",
    "emergency",
    "Clinician triage",
    async (c) => {
      const x = z
        .object({
          patient: key,
          arrival: title,
          triage: title,
          note: prose,
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      return exec(c, "select emergency_intake($1,$2,$3,$4,$5) id", [
        x.patient,
        x.arrival,
        x.triage,
        x.note,
      ]);
    },
    true,
  );
  route(
    app,
    "POST",
    "emergency/:id",
    "emergency",
    "Emergency event",
    async (c) => {
      const x = z
        .object({
          op: z.enum([
            "Rapid lab",
            "Bed",
            "Note",
            "Admit",
            "Transfer",
            "Close",
          ]),
          bed: key.optional(),
          detail: prose,
          confirmed: z.literal(true),
        })
        .parse(c.req.body);
      await exec(c, "select emergency_step($1,$2,$3,$4,$5) ok", [
        keyOf(c),
        x.op,
        x.bed,
        x.detail,
      ]);
      await log(c.db, "ED " + x.op, String(keyOf(c)));
    },
    true,
  );
  route(
    app,
    "GET",
    "insurance/:id/fhir",
    "claims",
    "Sandbox claim mapping",
    async (c) => {
      const claim = (
        await rows(c, "select claim_resource($1,$2) body", [keyOf(c)])
      )[0].body;
      if (!claim) blocked();
      const cov = (
        await rows(
          c,
          "select c.* from coverage c join submission s on s.site=c.site and s.coverage=c.id where s.site=$1 and s.id=$2",
          [claim.id.split("-").at(-1)],
        )
      )[0];
      return {
        resourceType: "Bundle",
        type: "collection",
        entry: [
          { resource: claim },
          {
            resource: {
              resourceType: "Coverage",
              id: "coverage-" + c.site + "-" + cov.id,
              status: "active",
              subscriberId: cov.policy,
              beneficiary: claim.patient,
              payor: [{ display: cov.provider }],
              period: { end: cov.expires },
            },
          },
        ],
      };
    },
    true,
  );
}
