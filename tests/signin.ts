import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "playwright";
import assert from "node:assert/strict";
export const loginControl = (page: Page) =>
  page
    .getByRole("button", { name: /^(Hospital single sign-on|Sign in)$/ })
    .first();
export async function signIn(page: Page, id: string) {
  await loginControl(page).waitFor({ timeout: 30000 });
  if (await page.getByLabel("Demo workspace").count()) {
    await page.getByLabel("Demo workspace").selectOption(id);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    return;
  }
  assert.equal(new URL(page.url()).origin, "http://127.0.0.1:4430");
  assert.match(id, /^[a-z0-9-]+$/);
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Hospital single sign-on" }).click();
  await page.waitForURL("http://127.0.0.1:5556/dex/**");
  if (await page.getByText("Log in with Email").count())
    await page.getByText("Log in with Email").click();
  await page.locator("input[name=login]").waitFor();
  assert.equal(new URL(page.url()).origin, "http://127.0.0.1:5556");
  const root = process.env.CG_PRIVATE_DIR || ".runtime";
  const file =
    id === "doctor" ? join(root, "dex-password") : join(root, "identities", id);
  await page
    .locator("input[name=login]")
    .fill((id === "doctor" ? "clinician" : id) + "@caregraph.invalid");
  await page
    .locator("input[type=password]")
    .fill(readFileSync(file, "utf8").trim());
  await page.locator("button[type=submit]").first().click();
  await page.waitForURL(
    (u) =>
      u.pathname.includes("approval") || u.origin === "http://127.0.0.1:4430",
  );
  if (new URL(page.url()).origin !== "http://127.0.0.1:4430")
    await page
      .getByRole("button", { name: /grant access|approve|allow/i })
      .click();
  await page.waitForURL("http://127.0.0.1:4430/");
  const profile = await page.request.get("http://127.0.0.1:4430/api/me");
  assert.equal(profile.status(), 200);
  assert.equal((await profile.json()).id, id);
}
export async function benchmarkSession(origin: string) {
  assert.equal(origin, "http://127.0.0.1:4430");
  const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({
    executablePath: existsSync(exe) ? exe : undefined,
  });
  try {
    const page = await browser.newPage();
    await page.goto(origin);
    await signIn(page, "organization");
    await page.locator(".comparison tbody tr").first().waitFor();
    const cookie = (await page.context().cookies(origin)).find(
      (c) => c.name === "cg",
    );
    if (!cookie) throw Error("No browser session");
    return "cg=" + cookie.value;
  } finally {
    await browser.close();
  }
}
