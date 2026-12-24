import { admin, ok, deny } from "./client.ts";
import test from "node:test";
import assert from "node:assert/strict";
test("role review rejects self, stale scope and duplicate decisions and reopens after a grant change", async () => {
  const request = { role: "billing", sites: ["central"], confirmed: true };
  const target = "review-access/billing";
  await deny("hospital", target, request);
  await deny("organization", "review-access/organization", request);
  await deny("organization", target, { ...request, sites: ["heart"] });
  await deny("organization", target, { ...request, role: "doctor" });
  await deny("organization", target, { ...request, confirmed: false });
  await ok("organization", target, request);
  const check = async () =>
    (await ok("organization", "access")).accounts.find(
      (a: any) => a.id === "billing",
    );
  assert.equal((await check()).reviewer, "organization");
  await deny("organization", target, request);
  await admin.query("update account set enabled=false where id='billing'");
  await admin.query("update account set enabled=true where id='billing'");
  assert.equal((await check()).reviewer, null);
  await ok("organization", target, request);
  await admin.query(
    "update access_review set expires=now()-interval '1 second' where actor='billing'",
  );
  await ok("organization", target, request);
});
