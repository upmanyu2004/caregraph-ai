import "dotenv/config";
import { signIn, loginControl } from "./signin.ts";
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({
  executablePath: existsSync(exe) ? exe : undefined,
});
const page = await browser.newPage();
page.setDefaultTimeout(20000);
const buttons = (name: string) =>
  page.getByRole("button", { name, exact: true });
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(process.env.APP_ORIGIN!);
  for (const role of [
    "laboratory",
    "billing",
    "pharmacy",
    "nurse",
    "doctor",
    "organization",
    "engineer",
  ]) {
    await signIn(page, role);
    await buttons("User profile").waitFor();
    if (["laboratory", "billing", "pharmacy"].includes(role)) {
      await page.locator("tbody tr").first().waitFor();
      if (role === "billing") {
        await buttons("Record payment").first().click();
        await page.getByRole("dialog").waitFor();
        await buttons("Close").click();
      }
    } else if (role === "nurse") {
      await buttons("Chart").first().click();
      await buttons("Record pulse").click();
      await buttons("Close").click();
    } else if (role === "doctor") {
      await buttons("Consult").first().click();
      await page.getByText("Care coordination", { exact: true }).waitFor();
      await buttons("Place order").click();
      await buttons("Close").click();
    } else if (role === "organization") {
      await buttons("Network guide").click();
      await page.getByLabel("Diagram").selectOption("10");
      await buttons("Verified").click();
      await page.getByText("Authorized person verifies the result.").waitFor();
    } else {
      await page.getByText("R4 publication queue").waitFor();
      await buttons("Service metrics").click();
      await buttons("Refresh counters").click();
      if (
        (await page
          .getByRole("cell", { name: "model", exact: true })
          .count()) ||
        process.env.CHECK_SERVICES === "true"
      ) {
        for (const service of [
          "model",
          "archive",
          "exchange",
          "identity",
          "worker",
        ]) {
          const row = page
            .getByRole("row")
            .filter({
              has: page.getByRole("cell", { name: service, exact: true }),
            });
          await row.getByRole("cell", { name: "Ready", exact: true }).waitFor();
          await row.getByText(/^\d+\.\d s$/).waitFor();
        }
      }
    }
    await buttons("User profile").click();
    await buttons("Sign out").click();
    await loginControl(page).waitFor();
    console.log("OK", role);
  }
  assert.deepEqual(errors, []);
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(0, 600));
  throw e;
} finally {
  await browser.close();
}
