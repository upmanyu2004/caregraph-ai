import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { preview } from "vite";
import { chromium } from "playwright";

const remote = process.argv.includes("--public");
const server = remote
  ? null
  : await preview({
      root: "showcase",
      base: "/caregraph-ai/",
      preview: { host: "127.0.0.1", port: 4472 },
    });
const url = remote
  ? "https://upmanyu2004.github.io/caregraph-ai/"
  : server.resolvedUrls.local[0];
const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
let browser;
try {
  browser = await chromium.launch({
    executablePath: existsSync(exe) ? exe : undefined,
  });
  for (const width of [1440, 390, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 1440 ? 960 : 844 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const errors = [];
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url() + " " + r.status());
    });
    page.on("request", (r) => {
      if (!r.url().startsWith(url) && !r.url().startsWith("data:"))
        errors.push(r.url());
      if (
        ["xhr", "fetch", "websocket"].includes(r.resourceType()) ||
        r.method() !== "GET"
      )
        errors.push("API request");
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const link = (name) => page.getByRole("link", { name, exact: true });
    const check = async (id) => {
      // Hash navigation updates the URL before React commits the next view.
      await page.locator(`nav a[href="#${id}"][aria-current="page"]`).waitFor();
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      assert.equal(overflow, 0, id + " horizontal overflow at " + width);
      if (process.env.SHOWCASE_SHOTS && width !== 320) {
        mkdirSync("artifacts", { recursive: true });
        await page.screenshot({
          path: "artifacts/" + id + "-" + width + ".png",
          fullPage: id !== "home",
        });
      }
    };
    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
    await link("Start patient visit").waitFor();
    await check("home");
    if (width === 1440 && !remote && process.argv.includes("--preview-image")) {
      mkdirSync("showcase/public", { recursive: true });
      await page.screenshot({
        path: "showcase/public/preview.png",
        clip: { x: 0, y: 0, width: 1440, height: 740 },
      });
    }
    await link("Start patient visit").click();
    await check("visit");
    for (const label of [
      "Check in Mira",
      "Save draft & order test",
      "Submit for verification",
      "Publish & send order",
      "Dispense demo pack",
      "Sign sample note",
      "Record demo payment",
    ]) {
      await button(label).click();
    }
    await page.getByText("₹0 · Paid").waitFor();
    assert.equal(await page.locator(".events .past").count(), 7);
    await link("Explore copilot").click();
    await check("copilot");
    const insert = button("Add to draft");
    assert(await insert.isDisabled());
    await page.getByText("Source 2 · Lab result").click();
    await page
      .locator(".evidence")
      .getByText("Blood glucose · 96 mg/dL")
      .waitFor();
    for (let i = 0; i < 3; i++) {
      assert(await insert.isDisabled());
      await button("Confirm match").click();
    }
    await insert.click();
    await page.getByText("Draft note · Unsigned").waitFor();
    await button("Start over").click();
    assert(await insert.isDisabled());
    await link("Patient visit").click();
    await button("Restart").click();
    await button("Check in Mira").click();
    await link("Overview").click();
    await link("Resume visit").click();
    await button("Save draft & order test").waitFor();
    await link("Hospitals").click();
    await check("network");
    const scope = page.getByRole("combobox", { name: "Hospital filter" });
    const metrics = page.locator(".metrics strong");
    await metrics.nth(3).waitFor();
    assert.deepEqual(await metrics.allTextContents(), [
      "1,000",
      "1,737",
      "74.7%",
      "₹56,53,975",
    ]);
    await page
      .locator(".sites button")
      .filter({ hasText: "Heart Institute" })
      .click();
    assert.equal(await scope.inputValue(), "2");
    for (const [i, occupancy] of ["76.7%", "64.4%", "82.2%"].entries()) {
      await scope.selectOption(String(i));
      assert.equal(await metrics.nth(2).innerText(), occupancy);
    }
    await button("Show all hospitals").click();
    assert.equal(await scope.inputValue(), "-1");
    await button("Copy link").click();
    await button("Link copied").waitFor();
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      url + "#network",
    );
    await page.reload();
    await page.getByRole("heading", { name: "Hospital network" }).waitFor();
    await link("Overview").click();
    for (const name of ["Consultation", "Mobile view", "Network dashboard"]) {
      await button(name).click();
      await button("Enlarge screenshot").click();
      await page.locator("dialog img").evaluate((el) => el.decode());
      await button("Close screenshot").click();
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      "PASS",
      width,
      "px · patient visit, copilot, hospitals, sharing, screenshots, no API calls",
    );
  }
} finally {
  await browser?.close();
  await server?.close();
}
