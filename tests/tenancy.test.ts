import test from "node:test";
import assert from "node:assert/strict";
import { admin, ok, deny } from "./client.ts";
import { hash } from "../packages/auth/index.ts";
test("pooled requests with identical MRNs in different organizations remain isolated", async () => {
  // All writes are confined to the fixture database guarded by client.ts.
  await admin.query(`
 insert into organization values ('isolation','Second organization');
 insert into hospital values('clinic','isolation','Clinic','Demo','Training','INR',100);
 insert into department values('clinic',1,'Test service');
 insert into staff values('clinic',1,1,'Second doctor','Doctor','Day');
 insert into patient(site,id,dept,doctor,name,dob,gender) values('clinic',1,1,1,'Second organization patient','1984-10-01','female');`);
  await admin.query(
    "insert into account(id,name,role,org,pass) values('alternate','Second doctor','doctor','isolation',$1)",
    [hash(process.env.DEMO_PASSWORD!)],
  );
  await admin.query(
    "insert into membership(org,actor,site,staff_id) values('isolation','alternate','clinic',1)",
  );
  const primary = (await ok("doctor", "chart/1")).patient.name;
  const other = (await ok("alternate", "chart/1", undefined, "clinic")).patient
    .name;
  assert.notEqual(primary, other);
  assert.equal(other, "Second organization patient");
  await deny("doctor", "chart/1", undefined, "clinic");
  await deny("alternate", "chart/1", undefined, "central");
  await deny("engineer", "monitor", undefined, "clinic");
  await ok(
    "alternate",
    "documents/1",
    {
      title: "Second organization document",
      body: "Scoped to second organization",
    },
    "clinic",
  );
  await Promise.all(
    Array.from({ length: 18 }, async (_, i) => {
      const second = i % 2 === 0,
        role = second ? "alternate" : "doctor",
        site = second ? "clinic" : "central";
      const data = await ok(role, "chart/1", undefined, site);
      assert.equal(data.patient.name, second ? other : primary);
      const files = await ok(role, "documents/1", undefined, site);
      assert.equal(
        files.files.some(
          (f: any) => f.title === "Second organization document",
        ),
        second,
      );
    }),
  );
  assert.equal((await ok("organization", "me", undefined, "")).sites.length, 3);
});
