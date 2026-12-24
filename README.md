# CareGraph AI
**Connected Hospitals. Intelligent Healthcare.**

**[Try the interactive demo](https://upmanyu2004.github.io/caregraph-ai/)** · [View the walkthrough](docs/walkthrough.md) · [Check release status](STATUS.md) · [See test runs](https://github.com/upmanyu2004/caregraph-ai/actions/workflows/checks.yml)

CareGraph AI brings patient care and hospital operations together across three fictional hospitals. Try the public tour on your phone or computer. No account, download or setup is required.

[![CareGraph AI interactive demo with illustrations of the three hospitals](showcase/public/preview.png)](https://upmanyu2004.github.io/caregraph-ai/)

| Try a workflow | What you can do |
| --- | --- |
| [Patient visit](https://upmanyu2004.github.io/caregraph-ai/#visit) | Check in a patient, follow a lab order, dispense a training pack, sign the visit and settle the invoice. |
| [Hospital network](https://upmanyu2004.github.io/caregraph-ai/#network) | Switch hospitals and compare patient activity, bed availability and revenue. |
| [Copilot review](https://upmanyu2004.github.io/caregraph-ai/#copilot) | Trace each sentence to a sample chart entry before adding the summary to a draft. |

The [public tour](docs/public-tour.md) runs in the browser with fictional records and a prepared copilot example. Reloading resets the visit. It has no connection to the private deployment.

## Full application

The full application adds admissions, wards, claims, procurement, staffing, theatres, imaging, emergency care and audited referrals. It uses React, TypeScript, Fastify and PostgreSQL. The private profile includes local Qwen inference, Dex sign-in, HAPI FHIR, Orthanc, Mailpit and Prometheus. After installation, open [the local application](http://127.0.0.1:4430).

**Keep this environment on a trusted local machine.** The installed private profile requires Dex sign-in. The separate developer profile offers passwordless synthetic accounts when DEMO_ACCESS is true. Only enter fictional data. The private profile connects to local services only. Keep clinical data, actual payments and external recipients out of this installation.

![Organization dashboard](docs/network.png)

See the [mobile view](docs/mobile.png) and [consultation screen](docs/consultation.png).

## Local workflows

The [0.10.0 workflow guide](docs/local-workflows.md) covers hospital provisioning, image and measurement files, lab device exports, wristband and pack labels, Orthanc previews, the training payer, reconciliation and payroll approvals. It includes repeatable checks for all 32 accounts and a separate PostgreSQL [standby drill](docs/failover.md).

## Resume an existing private installation

With Docker Desktop running, use `npm run private:start` from the original CareGraph directory. The command checks the project and version, starts stopped services and waits for real dependency checks. It skips package installation, builds, downloads, data seeding and schema changes. Run `npm run private:ready` to check an active installation. Use `npm run private:verify` for sign-in and live provider checks or `npm run private:verify -- --all` for the full [local workflow suite](docs/private-services.md#verification). Both commands generate synthetic test artifacts.

## Install or upgrade the private services
Use Docker Desktop with Linux containers and Compose v2+, Node 24.14 or later in the 24 line or Node 26, and npm. Start in this folder. A first start requires internet access for dependencies, container images and the pinned model download. The supplied source archive excludes secrets and model weights.

```sh
npm ci
node infrastructure/start-private.mjs
```

Read the [private service guide](docs/private-services.md) for single sign-on, the live copilot, HAPI, claims, SMTP, Orthanc, Prometheus, backups and service checks. Use the [external connection guide](docs/external.md) for the separate managed configuration. No partner is enabled. See the [restart measurement](docs/cold-start.md) and [resilience guide](docs/resilience.md) for service health, alerts, access review and recovery.

## Lightweight developer mode

On a dedicated local machine, use `npm ci` followed by `npm run demo` for an isolated development profile without the live model, archive, SMTP or insurer adapters. Stop the private profile before starting another server on the same port. Keep separate projects and database volumes for these profiles.

This generates local secrets if absent, starts PostgreSQL, applies checksummed migrations, creates synthetic fixtures once, checks TypeScript, bundles the React client and serves it with the API. Subsequent starts preserve database changes. Visit the exact loopback address above. The browser and API use one origin. On PowerShell, npm.cmd can replace npm. The default local command queues FHIR publications until the optional worker is running.

## Minimal container deployment
To run the API, worker and a temporary R4 service from a clean checkout, use the following commands in place of the local server. Stop a local Node server first if it occupies port 4430.

```sh
node infrastructure/setup.mjs
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml up --build -d
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml ps
```

A successful init container exits with code zero. The API waits for it. The HAPI starter can require several minutes to warm up. Docker exposes the API on 127.0.0.1:4430 and the database on 127.0.0.1:54176. HAPI is internal. To run without publication, omit the FHIR overlay. An optional local-source overlay for development is described in [Operations](docs/operations.md). Check [health](http://127.0.0.1:4430/api/health).

## Private sign-in and account guide

Choose **Hospital single sign-on**. For the network dashboard use `organization@caregraph.invalid` with the password in the private file `identities/organization`. For the Central doctor use `clinician@caregraph.invalid` with the `dex-password` file. The remaining accounts use the ID below plus `@caregraph.invalid` and the matching file in `identities/`. Files are under CG_PRIVATE_DIR, or .runtime on a new installation. Never share the complete directory. Dex retains its own session. Use a fresh browser profile to switch identities.

The following convenience procedure applies to the lightweight developer profile only. Select Organization Admin and sign in. The profile menu signs out. For a private local password exercise set DEMO_ACCESS=false in .env, restart the app, use the account IDs below and the generated DEMO_PASSWORD in that file. The 32 seeded accounts across 21 roles have distinct salts and share this single synthetic password. Treat the file as secret. Deleting or changing the file after seeding does not change stored credentials.

|Account ID|Workspace|
|---|---|
|organization|Three hospitals, metrics, export, directory, bed states, permissions and audit|
|platform|Network measures and audit without chart access|
|hospital, director|Central Hospital management views|
|reception|Patient registration, assigned clinician, booking and check-in|
|doctor, specialist, surgeon|Central Hospital consultations for assigned patients|
|nurse|Patients assigned to the nurse during admission|
|laboratory, pharmacy, billing|Separate job queues and permitted transitions|
|patient|Own records, appointments and invoices|
|engineer|FHIR publishing, inbound feeds, workflow simulation and service metrics|
|auditor|Audit events and independent emergency-access reviews|
|hr, radiology, insurance, inventory, emergency|Staff contracts and roster, imaging reports, claims, store operations and emergency triage respectively|
|coordinator, navigator|Outgoing referral tracking and reminders at Central and Community respectively|
|family, relief, secondlab|Caregiver demo, second ward nurse, second laboratory account|
|primary, outreach, communitydesk|Community doctor, patient and reception for referral walkthrough|
|heart, heartdesk, heartstore, manager|Heart Institute specialist, reception, inventory and administrator|

### Inviting an operational user
The invitation exercise is available only in the developer profile. In Organization Admin → Access & roles choose a single hospital and select Invite user. Enter a fictional display name and a unique account ID beginning with local-. Assign an operational role and confirm. Copy the one-time code from the dialog and keep it private. The recipient uses Use invitation on the sign-in page, enters the account ID and code and chooses a password of 15–150 characters. Subsequent sign-in uses Use password. Cancellation invalidates a pending invitation. Changing the role of an invited user closes all their active sessions. Invitations expire after 24 hours. The operator shares the one-time invitation manually. Portal notifications use a separate consent and delivery workflow.

## Checks
Run against the local environment after installation and migration. The integration harness creates a disposable database by copying schema only, generates a fresh baseline, runs tests sequentially, then drops only its own generated test database. Browser tests require an active app, the private training credentials or a developer demo account, and Chrome on Windows or a Playwright Chromium installation. Use an isolated demo instance. Browser checks write synthetic records and leave audit evidence. The clinical test removes its temporary patient rows on exit. Private HAPI retains its synthetic copies on a local volume. The minimal overlay uses memory only.

```sh
npm run build
npm test
node --test tests/managed-http.mjs tests/archive-schedule.mjs tests/archive-stream.mjs tests/archive-stream.mjs
npm run spec
npm run recovery
npm run e2e
npx tsx tests/roles.ts
npm run bench
node tests/capacity.ts
```

The transport test needs OpenSSL 3 on PATH or in its standard Git for Windows location. Set SCREENS=true for the additional isolated cross-role browser test. On PowerShell use `$env:SCREENS='true'` before npm test. The recovery command starts its own temporary PostgreSQL container and checks clean startup and a snapshot restore. See [verification](docs/verification.md), [exchange](docs/exchange.md) and [recovery](docs/recovery.md).

Set CHECK_DELIVERY=true for the clinical browser test to require HAPI acknowledgements and read-back. On systems without Chrome, run npx playwright install chromium. During a rebuild the bundled client directory is replaced. Reload after build completion.

The generator uses deterministic SQL series, names and arithmetic. Set SEED_DATE to an ISO date before seeding a fresh volume to reproduce the same dates. The default anchor is the current India date. If using a past anchor, choose those dates in reports. Fixtures are never reset by startup. Credentials, audit timestamps and interactive changes are deliberately outside deterministic seeding.

## Reference
- [Walkthrough](docs/walkthrough.md) · [Delivery status](STATUS.md) · [Test results](docs/test-results.md) · [Workspace coverage](docs/workspaces.md) · [Concurrent chart writes](docs/writes.md) · [Local benchmark](docs/benchmark.md)
- [Design and ownership](docs/01-design.md) · [Mermaid diagrams](docs/diagrams.md) · [FHIR and metrics](docs/data.md)
- [OpenAPI](docs/openapi.json) · [Threats and safety](docs/security.md) · [Runbook](docs/operations.md) · [Delivery portfolio](docs/delivery.md)

Tested versions include Node 26.13.1, npm 11.20, TypeScript 5.9.3, React 19.3.1, Vite 7.3.8, Fastify 5.12.10, pg 8.23.0 or later in the locked 8.x line, Zod 4.6.7, Recharts 3.11.3, PostgreSQL 17, Playwright 1.66.1 and HAPI 9.0.0 with R4 4.0.1. See package-lock.json for the dependency tree.
