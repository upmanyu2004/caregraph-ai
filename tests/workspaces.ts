import "dotenv/config";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { existsSync, writeFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { roles } from "../packages/auth/index.ts";
import { personas } from "../packages/contracts/personas.ts";
import { signIn, loginControl } from "./signin.ts";
const origin = process.env.APP_ORIGIN!;
assert.equal(origin, "http://127.0.0.1:4430");
// A cold browser context also loads the application assets. Respect the same IP budget as an interactive user.
async function waitForBudget() {
  for (let attempt = 0; attempt < 4; attempt++) {
    const r = await fetch(origin + "/api/demo", {
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    await r.body?.cancel();
    const remaining = Number(r.headers.get("x-ratelimit-remaining") ?? "600");
    if (r.ok && remaining >= 100) return;
    if (!r.ok && r.status !== 429) throw Error("Unable to check the local API");
    const seconds = Number(
      r.headers.get("x-ratelimit-reset") ??
        r.headers.get("retry-after") ??
        "60",
    );
    console.log("Waiting for request budget to reset");
    await delay((Math.min(60, Math.max(1, seconds)) + 1) * 1000);
  }
  throw Error("No request budget available");
}
await waitForBudget();
const login = await (
  await fetch(origin + "/api/demo", { redirect: "error" })
).json();
assert.ok(login.sso && login.managed && !login.demo);
const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe",
  browser = await chromium.launch({
    executablePath: existsSync(exe) ? exe : undefined,
  });
const bad: string[] = [],
  summary: string[] = [];
let count = 0;
try {
  const ids = [...Object.keys(roles), ...Object.keys(personas)];
  const selected = process.argv.slice(2);
  assert.ok(selected.every((id) => ids.includes(id)));
  for (const id of selected.length ? selected : ids) {
    await waitForBudget();
    const start = Date.now();
    const page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
    });
    page.setDefaultTimeout(30000);
    page.on("response", (r) => {
      if (r.status() === 429) console.warn("Request budget exhausted", id);
    });
    try {
      await page.goto(origin);
      await signIn(page, id);
      const patient = personas[id]?.[0] === "patient" || id === "patient";
      await page
        .getByRole("button", {
          name: patient ? "Book appointment" : "User profile",
        })
        .waitFor();
      const me = await (await page.request.get(origin + "/api/me")).json();
      assert.equal(me.id, id);
      assert.equal(me.role, personas[id]?.[0] ?? id);
      const errors: string[] = [];
      page.on("pageerror", () => errors.push("browser exception"));
      page.on("response", (r) => {
        if (r.url().startsWith(origin + "/api/") && r.status() >= 400)
          errors.push(
            r.status() + " " + new URL(r.url()).pathname.split("/")[2],
          );
      });
      const entries = page.locator("nav button[title]");
      if (!patient) await entries.first().waitFor();
      const names = await entries.evaluateAll((items) =>
        items.map((el) => el.getAttribute("title")!),
      );
      if (patient) names.push("Patient portal");
      assert.ok(names.length);
      for (const name of names) {
        if (patient) {
          await page
            .getByRole("heading", { name: "My appointments" })
            .waitFor();
          await page.waitForLoadState("networkidle");
          assert.equal(await page.locator("main .error").count(), 0);
          assert.deepEqual(errors, []);
          count++;
          continue;
        }
        const item = page.locator('nav button[title="' + name + '"]');
        await item.click();
        await page
          .locator('nav button[title="' + name + '"][aria-current="page"]')
          .waitFor();
        await page.waitForLoadState("networkidle");
        await page
          .locator("main .skeleton")
          .first()
          .waitFor({ state: "hidden" });
        assert.ok((await page.locator("main h1").innerText()).trim());
        assert.equal(
          await page.locator("main .error").count(),
          0,
          id + " " + name + " " + errors.join(","),
        );
        assert.deepEqual(errors, [], id + " " + name + " " + errors.join(","));
        count++;
      }
      if (!patient)
        await page.getByRole("button", { name: "User profile" }).click();
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await loginControl(page).waitFor();
      assert.equal((await page.request.get(origin + "/api/me")).status(), 401);
      summary.push("|" + id + "|" + me.role + "|" + names.join(", ") + "|");
      console.log("Verified", id, names.length, me.role);
    } catch (e: any) {
      bad.push(id);
      console.log("Failed", id, e.name, e.message.split("\n")[0].slice(0, 126));
    } finally {
      await page.close();
    }
    await delay(Math.max(0, 3400 - (Date.now() - start)));
  }
} finally {
  await browser.close();
}
assert.deepEqual(bad, []);
if (process.argv.length === 2)
  writeFileSync(
    "docs/workspaces.md",
    [
      "# Installed workspace checks",
      "",
      new Date().toISOString() +
        " · " +
        summary.length +
        " local Dex sign-ins covering " +
        Object.keys(roles).length +
        " distinct roles. Each used a fresh browser context. Verified the expected role, opened " +
        count +
        " navigation entries in total, waited for loading to finish, checked errors, signed out and confirmed session denial. These are navigation checks. Mutating workflows are covered separately in [test results](test-results.md).",
      "",
      "|Account|Role|Pages opened|",
      "|---|---|---|",
      ...summary,
      "",
    ].join("\n"),
  );
console.log("Workspace checks passed", summary.length, count);
