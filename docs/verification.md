# Workflow verification log

For an installed private release, use `npm run private:verify -- --all` on an isolated workstation with fictional data. The [service guide](private-services.md#verification) lists prerequisites and test side effects. Allow the suite to finish before testing other roles against Dex. For the smaller developer setup run `npm test` after `npm run migrate`. The test runner creates a new random PostgreSQL database, copies schema only and seeds a fresh network. Set SCREENS=true after npm run build to include Chromium interactions in the isolated fixture. See tests for executable assertions. Production integrations and external reviews are outside this test environment.

## Phase 2

- continuity.test.ts covers two-person duplicate linking, prevention of booking under a retired MRN, reversal and preservation of the original source. It also covers personal specialty prompts, site calendar, text size and format restrictions, caregiver grant and revocation, appointment notices and account-specific acknowledgement.
- The controlled merge is a reversible clinical history view. The two original registrations, bills and FHIR references stay distinct. It requires a matching date of birth, matching name or phone, the same clinician and no unresolved encounter, booking or portal on the retiring identity. Registration holds an exact name and birth date conflict. Data owners must still handle conflicting demographics.
- Calendar times are India local. A booked slot is 30 minutes. The site calendar includes day queues, week, month and chronological views. Personal templates store prompts only. No generated findings enter a note when selecting a specialty.
- The hospital database accepts validated UTF-8 text up to 48,000 bytes and separate RGB previews up to 30,000 pixels. Uploaded PNG and JPEG containers are decoded in the browser. Synthetic caregiver access permits observation reads only. The isolated suite tests sandbox preferences. The private delivery test uses SMTP to a local capture inbox.

## Phase 3

- ward.test.ts exercises transfer, occupied-bed protections, cleaning release, intake and output, escalation, medication administration against a verified dispensing and matching lot, rejection of a second event for the same pack, returned packs, nursing handover and loss of access at discharge.
- The result-correction test originally detected a second invoice on repeat approval. The fix preserves completion time and keys a service charge to the originating order. The rerun verifies two revisions and one charge. Refunds and discounts post through a separate hospital administrator and retain original ledger rows.
- Catalogs are deliberately limited to two synthetic medications and two laboratory mappings. A dose is never selected by the system. Pack-level administration has one event per issued pack. Returned stock requires an explicit eligibility check. Returns create a finance review task and never silently refund a sandbox payment.
- Receipt amounts are integer paise. Discounts reduce the balance and are excluded from collections. Refunds are negative ledger entries. Pricing is evaluated on new charges. Historical fixtures predating the order ledger are not retrospectively attributed to new orders.

## Phase 4

- enterprise.test.ts exercises purchase approval, receipt races, stock conservation, authorized shipment acceptance, invoice-bound coverage, insurer settlement, payroll summaries, credential storage, leave overlap and failed theatre rescheduling. Booking locks cover patients, team members and rooms in 15-minute increments. Valid starts are quarter hours. Postoperative bed reservation blocks manual turnover and goes to cleaning after verification.
- ED triage requires a person to enter the category. A previously registered MRN is required. The emergency workflow records a care request and location, and can order a rapid lab, request admission, document transfer or close. It does not send clinical data to an external endpoint.
- The isolated enterprise suite uses local insurer decisions and synthetic study identifiers. The private suite separately verifies FHIR transactions and Orthanc lookups. Roster changes and contract summaries are operational examples, with no statutory pay engine.
- Procurement cost is a single approved PO total, separate from patient receipts. Issue removes stock from the central store. Balances on receiving departments are not a second warehouse ledger. Transfers between Central and Heart are enabled for the corresponding user personas.

## Phase 5

- exchange.test.ts covers transfer authorization, withdrawal before acceptance, a new authorization, the coordinator's limited reminder function, scheduling, check-in, signing and cross-site feedback. It checks selected evidence and rejects an unrelated record. The specialist appointment is brought forward with a fixture-only database update.
- The same file exercises synthetic FHIR, HL7, CSV and JSON ingestion, provenance, manual matching, idempotent processing, validation failures, bounded retries, independent rule approval, SMART-style single-use credentials and the patient-view hook. See [exchange coverage](exchange.md).
- The deployed clinical browser test uses CHECK_DELIVERY=true. The queue worker validates the transaction entries and reads back the resource before marking a row Sent. The private HAPI projection uses a local Docker volume.

## Phase 6

- copilot.test.ts exercises an empty chart, an unrelated clinician, an unrelated hospital, a cited vital, refusal without approval, a signature linked to one audited review, an uploaded instruction, a wrong-unit measurement, an unrelated document and invalid provider outputs. ward.test.ts checks a mismatched review identifier cannot complete discharge.
- screens.test.ts types a clinician's own text, inserts generated evidence, verifies preservation, fills the other sections and signs. It also opens an operational brief. The offline provider proposes up to 18 fact indices. The server checks the schema and source bounds and renders up to six facts in the brief. Retrieval looks at up to 250 recent resource identities and up to four facts per recognized label. “Missing” means absent from that limited evidence set. The process makes no diagnosis or treatment recommendation.
- Review references are author, patient, encounter, site and mode specific. Approved reviews link to a signed document. Local copy and paste is outside provenance controls. The demonstration does not establish accuracy for unrestricted questions, clinical translation or real records.

## Phase 7

- foundation.test.ts checks origin handling, session expiry and revocation, direct non-owner isolation, site grants, fixture counts, operational totals, filters, CSV and pagination. safety.test.ts checks emergency access, denial of ordinary chart expansion, expiry, audit closure, payload limits, security headers and service counters. transport.test.ts uses a temporary trusted certificate to check HTTPS sign-in.
- The browser suites cover mobile and desktop reports, export, menus, account switching, role-specific queues, consultation, follow-up and publication. The isolated screen test exercises extra forms. Individual state changes and denial paths are primarily verified through HTTP handlers backed by real PostgreSQL.
- [Recovery drill](recovery.md) and [read benchmark](benchmark.md) are local evidence only. The [OpenAPI document](openapi.json) enumerates public and protected routes. Run npm run spec to synchronize it from the typed route declarations and request schema descriptions. Some responses remain generic JSON. Conditional transition requirements, fixture requests and expected failures are demonstrated in the test files.

- tenancy.test.ts creates a second, synthetic organization. It exercises hospital denial and 18 concurrent reads over pooled connections with identical local patient numbers. It verifies that each clinician sees only their assigned chart and documents.
- invitations.test.ts checks restricted operational role selection, required site, cross-site cancellation denial, expiration, cancellation, concurrent redemption and forced sign-out after the administrator changes a grant. The isolated browser exercises both the administrator issuing the local code and the new user setting a password and entering their workspace. It also confirms a laboratory role, verifies that a new due date appears, then reopens the account and checks the reviewer identity and absence of a duplicate action.

## Private providers and managed configuration

Follow [the service guide](private-services.md) for the separate private test deployment. These checks have distinct boundaries.

|Test|What it verifies|
|---|---|
|extension.test.ts|Validates transactional site onboarding, image access, device messages, medication exclusions, monthly payroll, local mapping persistence, workflow criteria, structured document extraction and the MFA claim policy.|
|smart-service.mjs|Runs a temporary SMART service on HTTPS loopback. Exercises real discovery, PKCE exchange and a patient read with a fictional provider. Rejects reused codes and incorrect verifiers and reports a patient mismatch.|
|readiness.test.ts|Validates recovery of failed service checks and independent email and claim queue selection. A held job must retain its original retry budget.|
|certification.test.ts|Validates organization scope, explicit confirmation, duplicate and self-review denial, stale grants, changed assignments and expiry.|
|archive-stream.mjs|Exercises an archive larger than 64 MiB, compatibility with existing files, corrupt input, an incorrect key, a failing dump source and retention safeguards.|
|report-parity.test.ts|Checks equality against the original query across 16 date, role, site and department combinations. Also checks current audit counts, concurrent out-of-order commits, changes in hospital scope and disabled access.|
|production.test.ts|Category-only model input, invalid inference rejection, exact remittance checks, authenticated metrics, encryption round trip, federated account switch and session expiry, duplicate and exact allergy conflicts, SMART PKCE and managed service guards. SMART discovery and responses are supplied by the test.|
|managed-http.mjs|Runs in a separate process with an ephemeral certificate and a loopback HTTPS receiver. Managed mode rejects local sign-in, invitation redemption and the training SMART endpoint. Tests SMS recipient isolation, bearer authorization, generic body, a repeatable idempotency key and rejection of malformed receipts. No SMS provider or phone is contacted.|
|private-live.ts|Uses deployed llama.cpp, Mailpit, Orthanc and HAPI with an isolated PostgreSQL fixture. Verifies inference, SMTP acceptance and cancellation, DICOM intake, a PNG preview, wrong study rejection, report sign-off, synthetic response generation, claim read-back, single posting and receipt mismatch detection.|
|sso-browser.ts|Uses Dex consent and callback in a fresh Chromium context. Checks the mapped doctor, live Qwen evidence response, visible references and session removal at sign-out.|
|recovery.mjs --snapshot|Installs the schema using temporary credential files, repeats the migration, checks a consistent database export and restores a separately encrypted service snapshot. Both restored copies undergo restricted-role checks.|
|archive-schedule.mjs|Exercises startup failures, bounded retries, one pending timer, the return to a 24-hour interval after success and the shutdown of an active backup.|
|roles.ts|Signs into laboratory, billing, pharmacy, nursing, physician, organization and integration workspaces. With CHECK_SERVICES=true it verifies the state and initial readiness time of each private dependency in Service metrics.|

During the installed browser workflow the first R4 publication took about one minute after a long idle interval. A separate short probe timed out. Both real transaction acknowledgements and read-backs completed in the same run. The read benchmark excludes background publication and model inference. Measure these separately on deployment hardware.

Before the startup changes, a first model request after the broader regression suite hit the 60-second timeout. The service withheld the draft and recorded the denial. The next run completed, including sign-out. The private configuration now prevents the inference container from using swap. After the full stack restart on 24 December the model had completed structured inference by 19.28 seconds. Once all services were ready, the first sign-in through sign-out with a scoped chart and live response took 11.5 seconds. See [mixed read results](mixed-load.md) for the separate four-session exercise. Keep checking inference latency under memory pressure. No sustained guarantee is implied.

The [restart rehearsal](cold-start.md) checks a stopped deployment, readiness, rejection of direct login and first use of the live model. The [private operations guide](resilience.md) covers the independent volume restore and how to repeat it locally.

The hosted CI definition includes the isolated regression, scheduler, archive stream, managed HTTPS and SMART HTTPS checks. The provider suite and sign-in test need the private deployment. The [hosted checks for the published 0.10.0 source](https://github.com/upmanyu2004/caregraph-ai/actions/runs/51641071764) passed. The [tour checks](public-tour.md) exercise a separate browser-only build.
