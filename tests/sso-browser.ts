import "dotenv/config";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({
  executablePath: existsSync(exe) ? exe : undefined,
});
const page = await browser.newPage();
page.setDefaultTimeout(30000);
const origin = "http://127.0.0.1:4430";
try {
  await page.goto(origin);
  await page.getByRole("button", { name: "Hospital single sign-on" }).click();
  await page.waitForURL("http://127.0.0.1:5556/dex/**");
  if (await page.getByText("Log in with Email").count())
    await page.getByText("Log in with Email").click();
  const login = page.locator("input[name=login]");
  await login.waitFor();
  assert.equal(new URL(page.url()).origin, "http://127.0.0.1:5556");
  await login.fill("clinician@caregraph.invalid");
  await page
    .locator("input[type=password]")
    .fill(
      readFileSync(
        join(process.env.CG_PRIVATE_DIR || ".runtime", "dex-password"),
        "utf8",
      ).trim(),
    );
  await page.locator("button[type=submit]").first().click();
  await page.waitForURL(
    (u) => u.pathname.includes("approval") || u.origin === origin,
  );
  if (new URL(page.url()).origin !== origin)
    await page
      .getByRole("button", { name: /grant access|approve|allow/i })
      .click();
  await page.getByRole("button", { name: "User profile" }).waitFor();
  const profile = await (await page.request.get(origin + "/api/me")).json();
  assert.equal(profile.role, "doctor");
  assert.equal(profile.identities.length, 1);
  await page.getByRole("button", { name: "Patients", exact: true }).click();
  await page.getByPlaceholder("Search name or MRN").fill("1");
  await page
    .getByRole("button", { name: "Chart", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Copilot" }).click();
  await page.getByRole("button", { name: "Review evidence" }).click();
  await page.getByText(/Live model · qwen/).waitFor({ timeout: 75000 });
  assert.ok(await page.locator(".copilot .entry").count());
  console.log(
    "Dex sign-in, scoped doctor chart, live Qwen inference and linked evidence passed",
  );
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "User profile" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByRole("button", { name: "Hospital single sign-on" }).waitFor();
  assert.equal((await page.request.get(origin + "/api/me")).status(), 401);
} catch (e: any) {
  console.error(
    "Failed at",
    new URL(page.url()).pathname,
    e.name,
    (await page.getByRole("alert").count())
      ? "Service reported an error"
      : "No alert",
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
