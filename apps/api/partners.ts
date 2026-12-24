import { active } from "./readiness.ts";
import { remote } from "../../packages/config/services.ts";
import { fail, type Context } from "./core.ts";
import { z } from "zod";
export async function verifyStudy(b: any, uid: string, index?: number) {
  if (!active("archive"))
    fail(503, "The archive is starting. No study was verified.");
  const full = uid.replace(/^urn:oid:/, ""),
    patient = b.site + "-" + b.patient,
    accession = "CG" + b.id;
  const matches = await remote(
    "CG_PACS",
    "/tools/find",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        Level: "Study",
        Query: {
          PatientID: patient,
          StudyInstanceUID: full,
          AccessionNumber: accession,
        },
        Expand: true,
        Limit: 2,
      }),
    },
    25000,
  ).catch(() => fail(503, "Imaging archive unavailable."));
  const study = matches?.[0];
  if (
    matches.length !== 1 ||
    study?.MainDicomTags?.StudyInstanceUID !== full ||
    study?.PatientMainDicomTags?.PatientID !== patient ||
    study?.MainDicomTags?.AccessionNumber !== accession ||
    !study.Series?.length
  )
    fail(
      409,
      "The archive could not verify the study, accession and patient together.",
    );
  const modality = (
    { CT: "CT", MRI: "MR", "X-ray": "DX", Ultrasound: "US" } as Record<
      string,
      string
    >
  )[b.service];
  const series = await remote(
    "CG_PACS",
    "/studies/" +
      z
        .string()
        .regex(/^[a-f0-9-]+$/)
        .parse(study.ID) +
      "/series",
    {},
    25000,
  ).catch(() => fail(503, "Series lookup unavailable."));
  if (
    !series.some(
      (s: any) => s.MainDicomTags?.Modality === modality && s.Instances?.length,
    )
  )
    fail(409, "No matching image series in the archive.");
  if (index !== undefined) {
    const instances = series
      .filter(
        (s: any) =>
          s.MainDicomTags?.Modality === modality && s.ParentStudy === study.ID,
      )
      .flatMap((s: any) => s.Instances ?? [])
      .sort();
    const id = z
      .string()
      .regex(/^[a-f0-9-]{44}$/)
      .safeParse(instances[index]);
    if (!id.success) return fail(404, "Image unavailable.");
    const path = "/instances/" + id.data;
    const tags = await remote("CG_PACS", path + "/simplified-tags").catch(() =>
      fail(503, "Unable to verify instance."),
    );
    if (
      tags.PatientID !== patient ||
      tags.AccessionNumber !== accession ||
      tags.Modality !== modality ||
      tags.StudyInstanceUID !== full
    )
      fail(409, "Study mismatch.");
    const pixels = await remote(
      "CG_PACS",
      path + "/preview",
      { headers: { Accept: "image/png" } },
      15000,
      true,
    ).catch(() => fail(503, "Archive preview unavailable."));
    return { index, total: instances.length, pixels, accession };
  }
  return {
    verified: new Date().toISOString(),
    series: series.length,
    accession,
  };
}
export function paidResponse(
  resource: any,
  claim: string,
  amount: number,
  mrn: string,
  insurer: string,
) {
  const payment = resource?.payment;
  if (
    resource?.resourceType !== "ClaimResponse" ||
    resource.status !== "active" ||
    resource.outcome !== "complete" ||
    resource.use !== "claim" ||
    resource.request?.reference !== "Claim/" + claim ||
    resource.error?.length ||
    resource.insurer?.display !== insurer ||
    resource.patient?.identifier?.system !== "urn:caregraph:mrn" ||
    resource.patient?.identifier?.value !== mrn ||
    !payment?.date ||
    payment.amount?.currency !== "INR" ||
    typeof payment.amount?.value !== "number" ||
    payment.amount.value !== amount / 100
  )
    return null;
  const record = z
    .object({
      response: z.string().regex(/^[a-zA-Z0-9.-]{1,64}$/),
      receipt: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/),
      date: z.iso.date(),
    })
    .safeParse({
      response: resource.id,
      receipt: payment.identifier?.value,
      date: payment.date,
    });
  return record.success ? record.data : null;
}
export async function requirePayment(c: Context, id: number, post: boolean) {
  if (!active("exchange"))
    fail(503, "The claims service is starting. No payment was posted.");
  const claim = "claim-" + c.site + "-" + id;
  const s = (
    await c.db.query(
      "select s.amount,c.patient,c.provider from submission s join coverage c on c.site=s.site and c.id=s.coverage join delivery_job j on j.source_id=s.id and j.site=s.site and j.channel='Claim' and j.status='Delivered' where s.site=$1 and s.id=$2 and j.receipt=$3",
      [c.site, id, claim],
    )
  ).rows[0];
  if (!s)
    fail(409, "Wait for a verified payer submission before checking payment.");
  const bundle = await remote(
    "CG_PAYER",
    "/ClaimResponse?request=Claim%2F" + claim + "&_count=2",
    {
      headers: { "cache-control": "no-cache", accept: "application/fhir+json" },
    },
    25000,
  ).catch(() => fail(503, "Payer response unavailable."));
  const paid = paidResponse(
    bundle.entry?.[0]?.resource,
    claim,
    s.amount,
    c.site + "-" + s.patient,
    s.provider,
  );
  if (
    !paid ||
    bundle.resourceType !== "Bundle" ||
    bundle.type !== "searchset" ||
    bundle.entry?.length !== 1 ||
    bundle.link?.some((l: any) => l.relation === "next") ||
    (bundle.total != null && bundle.total !== 1)
  )
    return fail(
      409,
      "A unique completed response and matching INR payment are required.",
    );
  if (post)
    await c.db.query(
      "insert into remittance(site,submission,response_id,receipt,reviewer) values($1,$2,$3,$4,principal())",
      [c.site, id, paid.response, paid.receipt],
    );
  return paid;
}
