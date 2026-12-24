import { before, after } from "node:test";
import assert from "node:assert/strict";
import { connect } from "../packages/config/db.ts";
import { personas } from "../packages/contracts/personas.ts";
if (!/^cg_test_[a-f0-9]{16}$/.test(process.env.CAREGRAPH_TEST_DB || ""))
  throw Error("Use npm test with isolated fixtures");
process.env.NODE_ENV = "test";
const { createApp } = await import("../apps/api/main.ts");
const { pool } = await import("../apps/api/core.ts");
const server = await createApp();
export const admin = connect(true);
const session: Record<string, string> = {};
after(async () => {
  await server.close();
  await pool.end();
  await admin.end();
});
export async function req(
  role: string,
  path: string,
  body?: object,
  site = personas[role]?.[1] || "central",
  extras: Record<string, string> = {},
) {
  const headers = {
    origin: process.env.APP_ORIGIN,
    "x-caregraph": "1",
    "x-hospital": site,
    ...extras,
  };
  if (!session[role]) {
    const r = await server.inject({
      method: "POST",
      url: "/api/login",
      headers,
      payload: { id: role, password: process.env.DEMO_PASSWORD },
    });
    assert.equal(r.statusCode, 200, r.body);
    session[role] = r.cookies[0].value;
  }
  return server.inject({
    method: body ? "POST" : "GET",
    url: "/api/" + path,
    cookies: { cg: session[role] },
    headers,
    payload: body,
  });
}
export async function ok(
  role: string,
  path: string,
  body?: object,
  site?: string,
) {
  const r = await req(role, path, body, site);
  assert.equal(
    r.statusCode,
    200,
    role + " " + path + " " + r.body.slice(0, 180),
  );
  return r.json();
}
export async function deny(
  role: string,
  path: string,
  body?: object,
  site?: string,
) {
  const r = await req(role, path, body, site);
  assert.ok(
    [400, 403, 404, 409].includes(r.statusCode),
    role + " " + path + " " + r.statusCode,
  );
}
export const person = async (name: string) =>
  (
    await ok("reception", "patients", {
      name,
      gender: "female",
      doctor: 1,
      phone: "0000000001",
      dob: "1989-01-10",
      emergency: "",
    })
  ).id;
export const begin = async (patient: number) =>
  (
    await ok(
      "doctor",
      "appointments/" + (await ok("reception", "walkins", { patient })).id,
      { op: "start" },
    )
  ).id;
