import test from "node:test";
import assert from "node:assert/strict";
import { ok, deny, req, admin } from "./client.ts";
test("invitations are scoped, cancellable, expiring and single-use with immediate revocation on role change", async () => {
  const details = {
    login: "local-qa1",
    name: "Test coordinator",
    role: "coordinator",
    confirmed: true,
  };
  await deny("hospital", "invitations", details);
  await deny("organization", "invitations", { ...details, role: "doctor" });
  await deny("organization", "invitations", details, "");
  const first = await ok("organization", "invitations", details);
  const redeem = (code: string) => ({
    login: details.login,
    code,
    password: process.env.DEMO_PASSWORD,
  });
  await deny(
    "organization",
    "invitations/" + first.id,
    { action: "Cancel", confirmed: true },
    "heart",
  );
  await ok("organization", "invitations/" + first.id, {
    action: "Cancel",
    confirmed: true,
  });
  await deny("organization", "enroll", redeem(first.code));
  const expired = await ok("organization", "invitations", details);
  await admin.query("update invitation set expires=now() where id=$1", [
    expired.id,
  ]);
  await deny("organization", "enroll", redeem(expired.code));
  const active = await ok("organization", "invitations", details);
  assert.equal(
    JSON.stringify(await ok("organization", "invitations")).includes(
      active.code,
    ),
    false,
  );
  assert.deepEqual(
    (
      await Promise.all(
        [1, 2].map(() => req("organization", "enroll", redeem(active.code))),
      )
    )
      .map((x) => x.statusCode)
      .sort(),
    [200, 400],
  );
  assert.equal((await ok(details.login, "me")).role, "coordinator");
  await deny(details.login, "chart/1");
  await deny(details.login, "coordination", undefined, "heart");
  await ok("organization", "invitations/" + active.id, {
    action: "inventory",
    confirmed: true,
  });
  assert.equal((await req(details.login, "me")).statusCode, 401);
  assert.equal(
    (await admin.query("select role from account where id=$1", [details.login]))
      .rows[0].role,
    "inventory",
  );
});
