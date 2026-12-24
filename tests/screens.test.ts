import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import "dotenv/config";
test(
  "workflow screens and role-specific browser transactions",
  { skip: !process.env.SCREENS },
  async () => {
    if (!process.env.CAREGRAPH_TEST_DB?.startsWith("cg_test_"))
      throw Error("Use isolated test runner");
    process.env.NODE_ENV = "test";
    const { createApp } = await import("../apps/api/main.ts");
    const { pool } = await import("../apps/api/core.ts");
    const app = await createApp();
    const origin = await app.listen({ port: 0, host: "127.0.0.1" });
    process.env.APP_ORIGIN = origin;
    const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe";
    const browser = await chromium.launch({
      executablePath: existsSync(exe) ? exe : undefined,
    });
    const page = await browser.newPage({
      viewport: { width: 1400, height: 940 },
    });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 500) errors.push(r.url());
    });
    page.setDefaultTimeout(25000);
    const btn = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const login = async (id: string) => {
      await page.getByLabel("Demo workspace").selectOption(id);
      await btn("Sign in").click();
      await btn("User profile").waitFor();
    };
    const logout = async () => {
      await btn("User profile").click();
      await btn("Sign out").click();
      await btn("Sign in").waitFor();
    };
    try {
      await page.goto(origin);
      await login("doctor");
      await page.getByLabel("Schedule view").selectOption("week");
      await page.locator(".calendar section").first().waitFor();
      await page.getByLabel("Schedule view").selectOption("month");
      await page
        .locator(".calendar section")
        .nth(41)
        .waitFor({ state: "attached" });
      assert.equal(await page.locator(".calendar section").count(), 42);
      await btn("Identity review").click();
      await page
        .getByRole("heading", { name: "Identity review" })
        .first()
        .waitFor();
      await btn("Appointments").click();
      await btn("Consult").first().click();
      await btn("Start consultation").click();
      await page.getByLabel("Specialty").selectOption("Cardiology");
      await page.getByPlaceholder("Cardiac symptom history").waitFor();
      await page
        .getByLabel("Objective", { exact: true })
        .fill("Preserve clinician evidence");
      await btn("Copilot").click();
      await page.getByLabel("Assistant task").selectOption("SOAP draft");
      await btn("Review evidence").click();
      await btn("Use in consultation").click();
      await page.getByText(/Assisted section/).waitFor();
      await btn("Add reference image").click();
      await page.getByLabel("Image title").fill("Test swatch");
      const swatch = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 12;
        c.height = 12;
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "#107b9c";
        ctx.fillRect(0, 0, 12, 12);
        return c.toDataURL().split(",")[1];
      });
      await page
        .locator("input[type=file]")
        .setInputFiles({
          name: "sample.png",
          mimeType: "image/png",
          buffer: Buffer.from(swatch, "base64"),
        });
      await page.getByRole("dialog").getByRole("checkbox").check();
      await btn("Confirm").click();
      await page.getByRole("button", { name: /Test swatch/ }).click();
      await page.getByRole("img", { name: "Test swatch" }).waitFor();
      await btn("Close").click();
      await btn("Add text file").click();
      await page.getByLabel("Document title").fill("Demo history");
      await page.locator("input[type=file]").setInputFiles({
        name: "case.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Training only"),
      });
      await btn("Confirm").click();
      await page
        .getByText(/Demo history/)
        .first()
        .waitFor();
      assert.ok(
        (
          await page
            .getByRole("textbox", { name: "Objective", exact: true })
            .inputValue()
        ).startsWith("Preserve clinician evidence\n"),
      );
      for (const s of ["Subjective", "Assessment", "Plan"])
        await page.getByLabel(s, { exact: true }).fill("Reviewed by clinician");
      await btn("Review & sign").click();
      await btn("Confirm signature").click();
      await page.getByText(/Assisted section/).waitFor({ state: "detached" });
      await logout();
      await login("nurse");
      await btn("Chart").first().click();
      await btn("Wristband").click();
      await btn("Print barcode").waitFor();
      await btn("Close").click();
      await btn("Fluid balance").click();
      await page.getByLabel("Intake (mL)").fill("120");
      await page.getByLabel("Output (mL)").fill("100");
      await page.getByLabel("Notes", { exact: true }).fill("Training record");
      await page.getByRole("checkbox").check();
      await btn("Confirm").click();
      await page
        .getByText(/Admissions and handovers · 1 events/)
        .first()
        .waitFor();
      await logout();
      await login("hospital");
      await btn("Bed capacity").click();
      await btn("Update bed status").click();
      await btn("Close").click();
      await btn("Settlement review").click();
      await btn("Set tariff").click();
      await btn("Close").click();
      await logout();
      await login("pharmacy");
      await page.getByText("Lot inventory").waitFor();
      await logout();
      for (const [role, pageName, action] of [
        ["inventory", "Supply chain", "Request stock"],
        ["insurance", "Insurance", "Add coverage"],
        ["hr", "Staffing", "Onboard"],
        ["emergency", "Emergency", "Emergency arrival"],
        ["surgeon", "Scheduled care", "Book theatre"],
      ]) {
        await login(role);
        await btn(pageName).click();
        if (role === "hr") {
          await btn("Prepare month").click();
          await page.getByLabel("Month", { exact: true }).waitFor();
          await btn("Close").click();
        }
        await btn(action).click();
        await btn("Close").click();
        await logout();
      }
      await login("engineer");
      await page
        .getByLabel("Hospital", { exact: true })
        .selectOption("central");
      await btn("Integration center").click();
      await btn("Import message").click();
      const envelope = await page
        .getByLabel("Unique source message ID")
        .inputValue();
      await btn("Confirm").click();
      await page
        .getByRole("row")
        .filter({ hasText: envelope })
        .getByText("Imported", { exact: true })
        .waitFor();
      await btn("Review workflows").click();
      await page.getByLabel("Data included").selectOption("Missing only");
      await page.getByLabel("Data included").selectOption("All");
      await btn("Save version").click();
      await btn("Confirm").click();
      await btn("Simulate").click();
      await page.getByRole("checkbox", { name: /I reviewed/ }).check();
      await btn("Confirm").click();
      await page.getByText("Simulated", { exact: true }).waitFor();
      await logout();
      await login("primary");
      await btn("Patients").click();
      await page.getByPlaceholder("Search name or MRN").fill("701");
      await btn("Chart").first().click();
      await btn("Refer patient").click();
      await btn("Close").click();
      await logout();
      await login("navigator");
      await page.getByText("Follow up on specialist referrals").waitFor();
      await logout();
      await login("auditor");
      await btn("Emergency access").click();
      await page.getByText("Independent access review").waitFor();
      await logout();
      await login("engineer");
      await btn("Service metrics").click();
      await btn("Refresh counters").click();
      await logout();
      await login("organization");
      await btn("Brief").click();
      await btn("Download report").waitFor();
      await btn("Close").click();
      await btn("Access & roles").click();
      const account = page
        .getByRole("row")
        .filter({ hasText: "Laboratory Technician" })
        .first();
      await account
        .getByRole("button", { name: "Review", exact: true })
        .click();
      await btn("Confirm current access").click();
      await account.getByText(/^Due \d{2}\/\d{2}\/\d{4}$/).waitFor();
      await account
        .getByRole("button", { name: "Review", exact: true })
        .click();
      await page.getByText(/Last reviewed by organization on/).waitFor();
      assert.equal(await btn("Confirm current access").count(), 0);
      await btn("Close").click();
      await page
        .getByLabel("Hospital", { exact: true })
        .selectOption("central");
      await btn("Invite user").click();
      await page.getByLabel("Display name").fill("Invitation Demo");
      await page.getByLabel(/Account · local-/).fill("local-browser");
      await page.getByLabel("Operational role").selectOption("coordinator");
      await page.getByRole("checkbox", { name: /I reviewed/ }).check();
      await btn("Confirm").click();
      const code = await page.getByLabel("Invitation code").inputValue();
      await btn("Close").click();
      await logout();
      await btn("Use invitation").click();
      await page.getByLabel("Account", { exact: true }).fill("local-browser");
      await page.getByLabel("Invitation code").fill(code);
      await page.getByLabel(/New password/).fill(crypto.randomUUID());
      await btn("Activate and sign in").click();
      await page
        .getByText("Independent access review")
        .waitFor({ state: "detached" });
      await page.getByText("Follow up on specialist referrals").waitFor();
      await logout();
      assert.deepEqual(errors, []);
    } catch (e) {
      console.log((await page.locator("body").innerText()).slice(-550));
      console.log(errors);
      throw e;
    } finally {
      await browser.close();
      await app.close();
      await pool.end();
    }
  },
);
