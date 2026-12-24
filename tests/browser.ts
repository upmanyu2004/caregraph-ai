import "dotenv/config";
import { signIn, loginControl } from "./signin.ts";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync, existsSync } from "node:fs";
const dir = process.env.ARTIFACTS || "artifacts";
mkdirSync(dir, { recursive: true });
const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({
  executablePath: existsSync(exe) ? exe : undefined,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    timezoneId: "Asia/Kolkata",
  });
  page.setDefaultTimeout(25000);
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const select = (name: string) =>
    page.getByRole("combobox", { name, exact: true });
  const shot = async (name: string) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: dir + "/" + name + ".png", fullPage: true });
  };
  try {
    await page.goto(process.env.APP_ORIGIN!);
    await signIn(page, "organization");
    await page.locator(".comparison tbody tr").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await shot("overview");
    assert.equal(await page.locator(".comparison tbody tr").count(), 3);
    const download = page.waitForEvent("download");
    await button("Export").click();
    assert.ok((await download).suggestedFilename().endsWith(".csv"));
    await select("Hospital").selectOption("heart");
    await page.locator(".comparison tbody tr").first().waitFor();
    assert.equal(await page.locator(".comparison tbody tr").count(), 5);
    await select("Department").selectOption("Cardiology");
    await page.waitForFunction(
      () => document.querySelectorAll(".comparison tbody tr").length === 1,
    );
    await button("Last 30 days").click();
    await button("7 days").click();
    await button("Last 7 days").waitFor();
    await select("Hospital").selectOption("");
    await button("Workforce").click();
    await button("Next page").click();
    await page.getByText("13–24 of 150").waitFor();
    await page.getByPlaceholder("Find a staff member").fill("zzzzzz");
    await page.getByText("No matching records.").waitFor();
    await page.keyboard.press("Control+k");
    await page.getByRole("dialog").getByText("Overview").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".ringtxt").waitFor();
    await shot("mobile");
    assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
    await button("Open menu").click();
    await button("Bed capacity").click();
    await page.locator(".rooms").first().waitFor();
    await button("User profile").click();
    await button("Sign out").click();
    await loginControl(page).waitFor();
    await signIn(page, "patient");
    await page.getByText("My invoices").waitFor();
    await button("Book appointment").click();
    await page
      .locator("select[name=slot] option:not([disabled])")
      .nth(1)
      .waitFor({ state: "attached" });
    await button("Close").click();
    await button("Sign out").click();
    await loginControl(page).waitFor();
    assert.deepEqual(errors, []);
    console.log("Browser checks passed on desktop and phone");
  } catch (e) {
    await shot("failure");
    console.error((await page.locator("body").innerText()).slice(0, 700));
    throw e;
  }
} finally {
  await browser.close();
}
