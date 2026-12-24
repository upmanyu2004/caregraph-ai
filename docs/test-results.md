# Local verification report

CareGraph 0.10.0 · 24 December 2026 at 05:51 UTC · Windows, Docker Desktop and Chromium

**64 passed · 0 failed · 0 skipped.** The [verification command](../tests/private-check.mjs) ran the TypeScript check, built the production client, then ran the suites below. The HTTPS SMART check was run separately and has since been included in the command. To repeat on an installed synthetic deployment use `npm run private:verify -- --all`. Read the [test setup](private-services.md#verification) first.

After the final image cleanup, all 145 checked files matched in each runtime container. Single sign-on, the live model, SMTP, imaging and claims were repeated successfully. These repeats are excluded from the test counts below. All ten services were running and there were no pending publication or delivery jobs at the final check.

## Installed checks outside the test counts

|Workflow|Observed result|
|---|---|
|Single sign-on and copilot|Passed. A mapped clinician opened an assigned chart, received a local Qwen response with visible evidence and signed out. The previous session could no longer load the profile.|
|Desktop and phone|Passed in Chromium at 1440 × 1000 and 390 × 844. See the [dashboard](network.png) and [phone view](mobile.png).|
|Clinical workflow|Passed from registration through [consultation](consultation.png), signing, follow-up and two acknowledged HAPI transactions.|
|Role checks|Passed in laboratory, billing, pharmacy, nursing, doctor, organization and integration workspaces. The integration view displayed all five readiness states and initial timings.|
|Backup and restore|Passed on a disposable PostgreSQL instance, including the scheduled encrypted snapshot. See the [reconciliation results](recovery.md).|

The [full workspace review](workspaces.md) reached 115 page visits across 32 accounts, including three targeted repeats after rate limiting. These navigation checks are separate from the seven deeper role scenarios above.

The separate [standby exercise](failover.md) checked chart access after database promotion. The [concurrent write test](writes.md) used 60 timed chart writes and 240 reads. The [earlier run](writes-before.md) used the same workload before the seeding process refreshed table statistics.

## Automated tests

The following tables use the runner’s test names. Durations include setup and assertions inside each test. For HTTP response times see [warm reads](benchmark.md) and [mixed reads](mixed-load.md). See [startup timings](cold-start.md) for the separate 0.9.0 restart baseline.

### Isolated workflows

|Test|Result|Time in ms|
|---|---|---:|
|role review rejects self, stale scope and duplicate decisions and reopens after a grant change|Pass|654.2|
|FHIR boundary verifies relationship, hospital and units|Pass|700.0|
|portal binds patient to session, no arbitrary booking or availability access|Pass|177.5|
|registration, duplicate hold, concurrent booking, consultation, versioning and invoice|Pass|671.8|
|two-person duplicate review preserves source records and is reversible|Pass|937.8|
|specialty templates, calendar, scoped files, caregiver grant and revocation|Pass|725.2|
|portal preference and authorized acknowledgement|Pass|154.8|
|approved, cited draft only on assigned open visit with single approval audit|Pass|968.9|
|injection and citation controls fail closed|Pass|137.2|
|approval, purchasing, receiving, issue, movement history and inter-site acceptance|Pass|846.1|
|coverage cannot cross patients, sandbox claim settlement enters ledger once|Pass|491.9|
|onboarding, payroll, credential and conflicts on approved leave|Pass|296.3|
|theatre conflict, rollback on failed reschedule, sign-off, radiology publication|Pass|1,129.5|
|ED requires human triage, assigns one bed, orders a rapid test and admits|Pass|619.6|
|consent, selected disclosure, acceptance, specialist booking and feedback|Pass|2,206.0|
|live validation, replay, dead-letter queue, identity review, provenance and rules|Pass|1,698.2|
|local SMART single-use launch and CDS hooks enforce the patient relationship|Pass|306.6|
|site provisioning validates the administrator and rolls back cross-organization setup|Pass|234.7|
|reference images are restricted to the patient relationship and bounded raster format|Pass|494.4|
|instrument input binds the sample, unit, patient and test before recording a preliminary result|Pass|611.4|
|training pair conflicts are held before issue|Pass|235.4|
|monthly payroll locks contract values, splits approval and rejects duplicates|Pass|571.9|
|a staged openEHR mapping binds one FHIR revision and preserves its source|Pass|323.2|
|workflow filters apply missing and referral conditions before scheduling|Pass|342.2|
|structured extraction preserves sources and rejects wrong units or embedded instructions|Pass|3.4|
|managed token policy requires the explicit issuer MFA marker|Pass|0.7|
|relational fixture minima and matching memberships|Pass|445.0|
|authentication, CSRF, logout and expiry|Pass|377.7|
|non-owner cannot read outside grant or access charts as administrator|Pass|105.3|
|report reconciles encounters, cash, beds, filters, export and directory pages|Pass|4,127.5|
|organization session revocation is immediate|Pass|174.7|
|invitations are scoped, cancellable, expiring and single-use with immediate revocation on role change|Pass|1,202.5|
|concurrent allocation, assigned nursing, signed discharge and cleaning|Pass|1,530.1|
|consultation through lab review, dispensing, stock and sandbox reconciliation|Pass|1,274.9|
|Live selector sends only task and allowlisted categories, rejects invented groups|Pass|46.2|
|remittance requires exact patient, insurer, amount, currency and reference|Pass|1.9|
|signed-in users cannot access scrape metrics, wrong keys fail closed|Pass|232.9|
|federation binds issuer and subject, switches only between mapped organizations, and rotates sessions|Pass|93.7|
|Duplicate orders and exact allergy conflicts are blocked again at pharmacy review|Pass|684.6|
|SMART standalone uses pinned endpoints, S256 and an exact scoped patient identifier|Pass|4.4|
|managed services refuse incomplete production secrets and demo identity|Pass|0.7|
|managed startup checks credentials and rejects delivery on disabled channels|Pass|563.0|
|cold services preserve attempts while ready channels continue independently|Pass|49.2|
|probe starts closed, detects loss, recovers and stops polling|Pass|2,357.4|
|department rollups match the original report for every field across 16 access and filter cases|Pass|1,380.1|
|report refresh rechecks authorization, live audit events and concurrent commits|Pass|251.2|
|emergency window stays read-only and same-session, ends on audit decision or timeout|Pass|1,191.8|
|origin, body size, security headers and scoped request counters|Pass|418.1|
|workflow screens and role-specific browser transactions|Pass|27,657.1|
|pooled requests with identical MRNs in different organizations remain isolated|Pass|1,910.1|
|TLS endpoint validates a trusted certificate and sets secure session policy|Pass|1,917.1|
|transfer, cleaning release, fluid balance, closed-loop MAR, handover, return|Pass|2,653.8|
|HbA1c correction requires repeat review, preserves original and does not bill twice|Pass|763.3|
|refund and discount require separate authorization with immutable entries|Pass|2,383.8|

### Backup and HTTPS checks

|Test|Result|Time in ms|
|---|---|---:|
|snapshot scheduler retries a delayed database, caps the delay and resets after success|Pass|2.2|
|stopping during an active archive allows completion and suppresses the next timer|Pass|0.5|
|streaming archive exceeds 64 MiB, authenticates before restore and discards failed dumps|Pass|1,959.3|
|retention protects the seven newest, young and unrelated files|Pass|17.8|
|managed API rejects local entry and the SMS gateway uses TLS, verified recipients and a stable delivery key|Pass|2,227.5|
|loopback HTTPS SMART discovery, standalone PKCE exchange, scoped read and single-use authorization|Pass|452.2|

### Private services

|Test|Result|Time in ms|
|---|---|---:|
|Qwen inference through the clinician API|Pass|1,754.9|
|Opt-in notification reaches private SMTP catcher and opt-out cancels|Pass|753.7|
|Archive ingestion, study check, rejection and report sign-off|Pass|1,107.4|
|Claim, FHIR read-back, held settlement, paid response and duplicate protection|Pass|2,400.1|

One parallel run encountered browser timeouts under resource contention. An isolated rerun completed without skips or failures. Run the larger test commands one at a time. The [workflow guide](verification.md) describes the assertions and provider boundaries. All data was synthetic. No external partner, production capacity or clinical release was certified.
