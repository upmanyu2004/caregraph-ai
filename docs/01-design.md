# CareGraph AI | Design record 001
Connected Hospitals. Intelligent Healthcare.

## Scope and boundaries

This is a synthetic teaching deployment. The first acceptance gate is a working organization command center. No clinical reliance, live payment processing or external patient data. The host has Node 26, npm, Java 21, Chrome and Docker Desktop with a small shared memory budget. A pre-existing service on 8080 belongs to another deployment. Use a separate Compose project and database. 

```mermaid
flowchart LR
  U[Browser] -->|same origin| G[Fastify boundary]
  G --> I[Identity and authorization]
  I --> S[Scoped transaction]
  S --> O[Operations and reporting]
  S --> C[Clinical services]
  S --> T[Audit]
  O --> DB[(PostgreSQL)]
  T --> DB
  C --> R[FHIR R4 repository]
  R --> DB
  R -. outbox .-> W[Delivery worker]
  W -. private .-> H[HAPI R4 server]
```

Choose an npm TypeScript monorepo, React and Vite with a single Fastify deployment. Use explicit SQL migrations and pg so that policies, locks, constraints and reporting queries are reviewable. Shared packages own permissions, contracts, design tokens, FHIR transformations, workflow specifications and AI providers. The modular monolith keeps each clinical write, operational update and audit event in one transaction. Defer a separate queue broker until delivery volume warrants it.

## Data model and ownership

```mermaid
erDiagram
 ORGANIZATION ||--o{ HOSPITAL : owns
 HOSPITAL ||--|{ DEPARTMENT : runs
 DEPARTMENT ||--o{ WARD : contains
 WARD ||--o{ ROOM : contains
 ROOM ||--o{ BED : contains
 ACCOUNT ||--o{ MEMBERSHIP : grants
 HOSPITAL ||--o{ MEMBERSHIP : accepts
 ACCOUNT ||--o{ SESSION : authenticates
 HOSPITAL ||--o{ PATIENT : registers
 DEPARTMENT ||--o{ STAFF : assigns
 PATIENT ||--o{ APPOINTMENT : books
 PATIENT ||--o{ ENCOUNTER : attends
 ENCOUNTER ||--o{ RESOURCE : documents
 ENCOUNTER ||--o{ INVOICE : charges
 INVOICE ||--o{ PAYMENT : collects
 PATIENT ||--o{ REFERRAL : authorizes
 STOCK ||--o{ MOVEMENT : tracks
```

Each hospital child carries a hospital key. Composite foreign keys reject cross-site relationships. Appointment slots and bed occupancy need unique active reservations. Financial entries use integer minor units. Reporting owns no copies of measurements. A clinical resource is an append-only FHIR JSON revision with a hospital-local subject, author, source and timestamp. Operational records have stable references. HAPI is the planned FHIR server via deterministic, version-aware publication from the repository. It must never be independently edited. No clinical browser talks to HAPI directly.

|Owner|Mapping to R4|Key or reference|
|---|---|---|
|Directory|Organization, Location, Practitioner, PractitionerRole|hospital, physical location, staff identifier and site|
|Registration|Patient, Consent|local MRN, demographic fields, scoped permission|
|Scheduling|Appointment, Schedule, Slot|patient and practitioner, start, end, status|
|Visits|Encounter, Condition, AllergyIntolerance, Procedure, CarePlan|subject, encounter, practitioner, class and period|
|Repository|Observation, DiagnosticReport, DocumentReference, ImagingStudy|LOINC, UCUM, result references, document author and study UID|
|Orders|ServiceRequest, MedicationRequest, MedicationDispense, MedicationAdministration|requester, subject, authorizing prescription|
|Finance|Coverage, Claim|beneficiary, payer, invoice and claim identifier|
|Exchange|Task, Provenance, AuditEvent|reviewer, source, actor and purpose|

This table defines targets. Consult STATUS for implemented resources. Use the [R4 REST specification](https://hl7.org/fhir/R4/http.html) and [Observation specification](https://hl7.org/fhir/R4/observation.html). Reject unmatched identifiers for review. Preserve conflicting versions. Future openEHR adapter would translate a heart-rate Observation to an OBSERVATION.pulse archetype event with time and a DV_QUANTITY in /min, retaining source ID.

## Access model

Bind an opaque, expiring session to an active account. Resolve site grants on every request, default deny, and apply [PostgreSQL row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) to hospital tables under a non-owner login. Set transaction-local scope only after membership validation. Platform and organization roles can see approved aggregates but have no chart entitlement. Patient context requires a named relationship and permitted purpose. Writes require origin protection. Log actor, purpose, resource ID, site and decision without medical contents. Follow [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Do not permit unscoped background work or file routes. Referrals grant the selected consented snapshot to their destination. Emergency access provides a read-only, session-bound summary for at most ten minutes with a reason and independent review.

## Delivery gates

|Sprint|Goal and exit evidence|
|---|---|
|1 Foundation|See acceptance suite below|
|2 Clinical|Register, schedule, check in, chart, sign, amend and retrieve through R4. Prove subject isolation and collision rejection|
|3 Operations|Complete OPD and inpatient journeys with verified orders, dispensing, ledger, bed races and discharge|
|4 Administration|Procurement through issue, staffing, theatre conflicts, claims, radiology, emergency and financial evidence|
|5 Exchange|Consent-gated referral, validated idempotent imports, retry and reviewed rule execution|
|6 Copilot|Grounded drafts, explicit missing data, source links, injection tests and human signature|
|7 Hardening|Load, restore, access review, operational and release evidence|

## Phase 1 acceptance

- From an empty database run migrations twice and seed reproducibly. Verify all requested counts and referential integrity.
- Authenticate role-specific demo identities. Reject invalid, logged out, expired and revoked sessions. Check platform, site and organizational separation in API and SQL, including another organization.
- Switch authorized hospitals and filter departments and time windows. Reconcile displayed metrics and exported values with stored data. Drill down through searchable paginated views. Record access and denials.
- Demonstrate reusable navigation, keyboard access, loading, empty, validation and error states on desktop and phone.
- Run type check, build, automated integration and browser smoke checks against a live local service. Record limitations before considering the next gate.

## Backlog ownership

Clinical UX owns role navigation and review actions against versioned contracts. Backend owns schema, transactions and operational metrics. Interoperability owns mapping and replay after identity keys stabilize. AI, security and QA own policy tests and clinical risk review across all three streams. Each sprint requires a reproducible demo, failing-path tests and an updated delivery record.
