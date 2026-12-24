# Delivery portfolio · CareGraph AI

## Product requirements

A hospital group needs an accurate view of service activity without giving executives chart privileges. Staff need a single visit identity across reception, clinical documentation, diagnostics, dispensing and billing. The demonstration must show both the happy path and what happens when two people compete for the same resource.

The intended outcome is a repeatable local demonstration. No interviews, hospital participation, clinical validation or contracted delivery outcomes are implied.

|Stakeholder|Job and decision|Evidence to request|
|---|---|---|
|Network sponsor|Compare facilities, capacity, collections and pending work|Reconciled figures with period definitions|
|Hospital administrator|Manage local access and resources|Site switch and denial evidence|
|Reception lead|Prevent duplicate registration and appointment collisions|Namesake and concurrent slot tests|
|Clinical lead|Protect chart context, document care and review results|Draft, signature, amendment and audit sequence|
|Nursing lead|Identify who is responsible for an inpatient|Assigned census before and after discharge|
|Lab and pharmacy leads|Separate request, review, execution and release|Specimen, verification and stock ledger|
|Finance controller|Explain every charge and receipt|Minor units and payment retries|
|Patient advocate|Understand released information and protect privacy|Self-only portal and changed-identifier tests|
|Integration and security leads|Operate delivery and investigate access|Queue status, read-back and denial records|

### Discovery hypotheses for validation
Does an assigned doctor retain access after discharge? Which clinicians may verify a lab result? Who may amend signed notes or release a room after cleaning? Can a patient have simultaneous IPD and OPD obligations? How should cross-hospital consent, pediatric access and caregiver authority be verified? Confirm these decisions with clinical, legal and hospital operations leads before deployment. The synthetic rules are documented examples.

## Workstreams and dependencies

|Stream|Primary work|Dependency and handoff|
|---|---|---|
|Frontend and clinical UX|Role navigation, worklists, record context, review and error states|Contracts from operations and privacy review of each screen|
|Backend and operations|Transactions, admission, charts, reporting and invariants|Shared ID design before UI, FHIR and downstream delivery|
|Interoperability and data|Mappings, validation, synthetic fixtures, outbox and reconciliation|Stable patient and encounter references, signed release states|
|AI, security and QA|Authorization tests, safety cases, evidence review, benchmarks and release checks|All streams supply failure paths. AI requires authorized retrieval and independent review.|

## Sprint-level backlog and acceptance

|Sprint|Story and measurable acceptance|Demonstration|
|---|---|---|
|1 Foundation|As a network leader I can export authorized department figures. Direct site substitution is denied in SQL and HTTP.|Filter, drill down, reconcile, revoke a session.|
|2 Clinical|As a clinician I can sign a reviewed chart once. A stale revision fails and a patient sees only released records.|Reception to doctor, amended SOAP and portal access.|
|3 Operations|As a hospital team we can allocate a bed once, restrict vitals to the assigned nurse, verify a lab result and dispense one pack once.|Race two allocations, discharge, publish results, post partial payment.|
|4 Administration|As a purchaser I can trace approved request through receipt, stock issue and correction. Theatre resources cannot overlap.|Inspect ledger conservation, scheduling and human approval failures.|
|5 Interoperability|As a referring clinician I can release a selected snapshot only under active consent. Replayed messages have no duplicate effects.|Revoke before acceptance, inspect identity review, retry and dead letters.|
|6 Copilot|As a clinician I see referenced facts, unknowns and a draft awaiting signature. An injected document cannot override policy.|Run evaluations with missing records, conflicting data and unrelated patient IDs.|
|7 Readiness|As an operator I can restore, trace requests and roll back safely.|Timed recovery, alert handling and independently reviewed release evidence.|

Functional gates follow [the design](01-design.md). Non-functional targets include a measured local p95 under 500 ms for selected reads, privacy-conscious logs, keyboard reachability, no public FHIR port, bounded retries, reproducible fixtures and transaction-safe updates. No production availability or recovery commitment is implied.

## Review and release practice

- Definition of done includes acceptance and denial cases, migration and restore implications, updated API definitions, role-specific keyboard paths, an evidence link, and explicit limitations.
- Code review starts with the data owner. Check SQL parameters, policy bypass, search path on privileged routines, lock order, rollback behavior, duplicate events, disclosure through filters, and whether a derived record can conflict with its source. Review clinical labels, unknown states and release gates with a qualified clinician before real use.
- Exercise browser paths on desktop and phone. Compare report totals with raw SQL. Run concurrency tests on a disposable schema. For integration changes inspect an actual R4 response, observe replay and retain sanitized evidence. Add regional profile tests before exchange.
- Release checklist includes frozen dependencies, clean build, migrations twice, current fixture counts, role denial tests, browser checks, performance record, dependency review, tested recovery, deployment record and sign-off. Any unresolved patient data exposure, duplicated financial event or unsafe clinical automation blocks a live release.

## Client demonstration report

The current increment demonstrates the network dashboard, selected patient-facing and clinical journeys, service queues and a private R4 publication path. Reproduce the sessions with [the walkthrough](walkthrough.md). See [measured results](benchmark.md) and [the status register](../STATUS.md). The enterprise demonstration also covers procurement, credential records, R4 claim exchange with a synthetic response, specialist feedback, private model inference, local sign-in federation, Orthanc study verification, SMTP delivery to a test inbox and encrypted archive recovery. Priorities for a pilot are independent clinical review, managed identity and storage, external conformance and repeated recovery exercises. No other team contributions, customer feedback or approval results have been attributed.
