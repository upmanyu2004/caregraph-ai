import "dotenv/config";
import { signIn } from "./signin.ts";
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { connect, transaction } from "../packages/config/db.ts";
import assert from "node:assert/strict";
const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({
  executablePath: existsSync(exe) ? exe : undefined,
});
const page = await browser.newPage({ viewport: { width: 1370, height: 970 } });
page.setDefaultTimeout(15000);
page.on("pageerror", (e) => console.log(e.message));
const dir = process.env.ARTIFACTS || "artifacts";
mkdirSync(dir, { recursive: true });
const button = (name: string) =>
  page.getByRole("button", { name, exact: true });
const login = async (role: string) => {
  await signIn(page, role);
};
const patient = "Sample " + randomUUID().slice(0, 8);
const db = connect(true);
try {
  await page.goto(process.env.APP_ORIGIN!);
  await login("reception");
  await button("Patients").click();
  await button("Register patient").click();
  await page.getByLabel("Full name").fill(patient);
  await page.getByLabel("Date of birth").fill("1985-04-15");
  await page.getByLabel("Phone").fill("0000000000");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Register patient" })
    .click();
  await page.getByText(patient, { exact: true }).first().waitFor();
  await button("Walk in").click();
  await page.getByText(/Patient checked in/).waitFor();
  await button("User profile").click();
  await button("Sign out").click();
  await login("doctor");
  await page.getByPlaceholder("Search name or MRN").fill(patient);
  await page.getByText(patient, { exact: true }).first().waitFor();
  await button("Consult").click();
  await button("Start consultation").click();
  await button("Record vital").click();
  await page.getByLabel("Value").fill("74");
  await button("Save measurement").click();
  await page.getByText("Measurement recorded.").waitFor();
  const fields = ["Subjective", "Objective", "Assessment", "Plan"];
  for (const f of fields)
    await page
      .getByLabel(f, { exact: true })
      .fill(f + " · synthetic training note");
  await button("Save draft").click();
  await page.getByText(/Saved preliminary/).waitFor();
  await page.locator(".editor").waitFor();
  await page.screenshot({ path: dir + "/consultation.png", fullPage: true });
  await button("Review & sign").click();
  await button("Confirm signature").click();
  await page.getByText(/Saved final/).waitFor();
  await button("Follow-up").click();
  await page
    .locator("select[name=slot] option:not([disabled])")
    .nth(1)
    .waitFor({ state: "attached" });
  await page
    .locator("select[name=slot]")
    .selectOption(
      (await page
        .locator("select[name=slot] option:not([disabled])")
        .nth(1)
        .getAttribute("value")) as string,
    );
  await button("Confirm booking").click();
  await page.getByText("Follow-up booked.").waitFor();
  await button("User profile").click();
  await button("Sign out").click();
  const rows = (
    await db.query(
      "select q.id,q.resource from publication q join patient p on p.site=q.site and p.id=q.patient where p.name=$1",
      [patient],
    )
  ).rows;
  assert.equal(rows.length, 2);
  console.log(
    "Browser clinical workflow passed. Queue IDs",
    rows.map((r) => r.id),
  );
  if (process.env.CHECK_DELIVERY) {
    let completed = false;
    for (let attempt = 0; attempt < 140 && !completed; attempt++) {
      const result = await db.query(
        "select status from publication where id=any($1)",
        [rows.map((r) => r.id)],
      );
      completed = result.rows.every((r) => r.status === "Sent");
      if (!completed) await page.waitForTimeout(2000);
    }
    assert.ok(completed, "FHIR delivery timeout");
    console.log("Both HAPI transaction responses accepted.");
  }
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-900));
  await page.screenshot({
    path: dir + "/clinical-failure.png",
    fullPage: true,
  });
  throw e;
} finally {
  await browser.close();
  await transaction(db, async (c) => {
    const p = (
      await c.query(
        "select id from patient where name=$1 and site='central' and phone='0000000000'",
        [patient],
      )
    ).rows[0];
    if (!p) return;
    await c.query(
      "delete from invoice where site='central' and encounter in(select id from encounter where site='central' and patient=$1)",
      [p.id],
    );
    for (const t of ["publication", "resource", "encounter", "appointment"])
      await c.query(
        "delete from " + t + " where site='central' and patient=$1",
        [p.id],
      );
    await c.query("delete from patient where site='central' and id=$1", [p.id]);
  });
  await db.end();
}
