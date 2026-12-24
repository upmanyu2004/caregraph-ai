import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { route, fail } from "./core.ts";
import { keyOf, blocked } from "./continuity.ts";
import { allow } from "./enterprise.ts";
import { verifyStudy } from "./partners.ts";
import { remote } from "../../packages/config/services.ts";
const uid = z
  .string()
  .max(72)
  .regex(/^urn:oid:[0-9]+(\.[0-9]+)+$/);
const order = async (c: import("./core.ts").Context) => {
  allow(c, "radiology");
  if (
    process.env.CG_PROFILE !== "private" ||
    process.env.CG_PACS_URL !== "http://pacs:8042"
  )
    return fail(403, "Private archive only.");
  const b = (
    await c.db.query(
      "select * from booking where site=$1 and id=$2 and kind='Imaging' and state in ('Scheduled','Documented','Final')",
      [c.site, keyOf(c)],
    )
  ).rows[0];
  if (!b) return fail(404, "Scheduled study unavailable.");
  return b;
};
// Accept a narrow DICOM Part 10 training format, explicit VR little endian, one uncompressed monochrome frame.
export function inspectDicom(bytes: Buffer, b: any) {
  const stop = (): never =>
    fail(400, "Expected a matching uncompressed, single-frame training DICOM.");
  if (
    bytes.length < 240 ||
    bytes.length > 90000 ||
    bytes.toString("latin1", 128, 132) !== "DICM"
  )
    stop();
  const tags = new Map<number, Buffer>();
  let at = 132,
    last = 0;
  while (at < bytes.length) {
    if (at + 8 > bytes.length) stop();
    const tag = bytes.readUInt16LE(at) * 65536 + bytes.readUInt16LE(at + 2),
      vr = bytes.toString("latin1", at + 4, at + 6);
    if (
      tag <= last ||
      !/^(AE|AS|CS|DA|DS|DT|IS|LO|LT|OB|OW|PN|SH|SL|SS|ST|TM|UI|UL|US)$/.test(
        vr,
      )
    )
      stop();
    last = tag;
    const long = vr === "OW" || vr === "OB";
    if (long && at + 12 > bytes.length) stop();
    const n = long ? bytes.readUInt32LE(at + 8) : bytes.readUInt16LE(at + 6);
    at += long ? 12 : 8;
    if (n % 2 || at + n > bytes.length) stop();
    tags.set(tag, bytes.subarray(at, at + n));
    at += n;
  }
  const str = (tag: number) =>
    tags
      .get(tag)
      ?.toString("latin1")
      .replace(/[\x00 ]+$/, "");
  const num = (tag: number) =>
    tags.get(tag)?.length === 2 ? tags.get(tag)!.readUInt16LE() : 0;
  const pixels = num(0x280010) * num(0x280011),
    mode = (
      { CT: "CT", MRI: "MR", "X-ray": "DX", Ultrasound: "US" } as Record<
        string,
        string
      >
    )[b.service];
  if (
    str(0x020010) !== "1.2.840.10008.1.2.1" ||
    str(0x100020) !== b.site + "-" + b.patient ||
    str(0x080050) !== "CG" + b.id ||
    !mode ||
    str(0x080060) !== mode ||
    str(0x020003) !== str(0x080018) ||
    !str(0x080018) ||
    !str(0x20000e) ||
    !pixels ||
    num(0x280002) !== 1 ||
    num(0x280100) !== 16 ||
    str(0x280004) !== "MONOCHROME2" ||
    (str(0x280008) ?? "1") !== "1" ||
    tags.get(0x7fe00010)?.length !== pixels * 2 ||
    last !== 0x7fe00010
  )
    stop();
  return uid.parse("urn:oid:" + str(0x20000d));
}
export function imaging(app: FastifyInstance) {
  route(
    app,
    "POST",
    "dicom/:id",
    "procedures",
    "Imaging intake",
    async (c) => {
      const b = await order(c);
      if (b.state !== "Scheduled") blocked();
      const x = z
          .object({ file: z.base64().max(120000), confirmed: z.literal(true) })
          .strict()
          .parse(c.req.body),
        bytes = Buffer.from(x.file, "base64");
      const study = inspectDicom(bytes, b);
      const r = await remote(
        "CG_PACS",
        "/instances",
        {
          method: "POST",
          headers: { "content-type": "application/dicom" },
          body: new Uint8Array(bytes),
        },
        30000,
      ).catch(() =>
        fail(
          503,
          "Archive intake unavailable. Check the archive before retrying.",
        ),
      );
      if (!["AlreadyStored", "Success"].includes(r.Status)) blocked();
      await verifyStudy(b, study);
      return { uid: study };
    },
    true,
  );
  route(
    app,
    "POST",
    "preview/:id",
    "procedures",
    "Private archive preview",
    async (c) => {
      const b = await order(c);
      const x = z
        .object({ uid, index: z.number().int().min(0).max(9999).default(0) })
        .strict()
        .parse(c.req.body);
      if (b.docs.uid && b.docs.uid !== x.uid) blocked();
      const result = await verifyStudy(b, x.uid, x.index);
      return result;
    },
    true,
  );
}
