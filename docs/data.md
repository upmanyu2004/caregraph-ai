# Data contract and reporting dictionary

## Authority and consistency

- PostgreSQL is authoritative. Hospital, staff, patient, appointment, encounter, bed, order, invoice, payment, admission and stock facts are normalized. The clinical resource table is the versioned R4 document repository. An order's operational state takes precedence over the R4 request snapshot at authorization. A signed document is not overwritten by amendment.
- FHIR representations use subject IDs of the form Patient/central-1. For retrieval through this API pass the local integer and X-Hospital separately. Ledger values are integer paise. All dates in reporting use Asia/Kolkata. Date bounds are inclusive.
- One database transaction binds a session, scopes the site, applies changes, and writes audit evidence. A failed action rolls back to a savepoint and records a denial. Login failures and pre-session rejections are not captured in the hospital audit. Audit rows have no API update or delete grants.
- R4 mappings implemented for Patient and Encounter are projections. The repository stores Observation, DocumentReference, Condition, AllergyIntolerance, Immunization, FamilyMemberHistory, CarePlan, ServiceRequest, DiagnosticReport, MedicationRequest MedicationDispense, MedicationAdministration, Procedure and Provenance. Observation coding uses the LOINC system and UCUM units defined in packages/fhir/index.ts. Pressure components are separate measurements. These are demonstration mappings without national or specialty profile certification.
- The [R4 DocumentReference](https://hl7.org/fhir/R4/documentreference.html) payload carries a base64 JSON attachment. Only final and amended documents appear in the FHIR search subset. An assigned clinician may review their own preliminary versions in the chart. Sign-off records review, actor, time and revision. It is an application attestation without a digital signing certificate.
- An after-insert trigger queues new observations and released documents atomically. The publisher uses a dedicated login and obtains one job at a time with a row lock. It sends an R4 transaction to the [HAPI JPA starter](https://github.com/hapifhir/hapi-fhir-jpaserver-starter) using stable PUT paths for Patient, Encounter and the resource. It checks all three statuses and retrieves the resource to check its ID and subject. Failed jobs retry with increasing delays and stop after five attempts. An unsent earlier revision blocks later revisions. The queue never sends fixture history or drafts.
- The private HAPI profile stores its R4 projection on a Docker volume. The lightweight HAPI overlay loses the in-memory projection on restart. Acknowledged records are not automatically replayed. The gateway reads the durable local resources. The publication worker trusts a single internal endpoint and cannot accept a user-supplied URL. Larger deployments need durable HAPI storage, mutually authenticated channels, partitioning, replay controls, queue leasing, ordering across all related resources and reconciliation.
- The public API is documented in [OpenAPI](openapi.json). The search routes implement a limited resource subset. They do not implement a complete FHIR REST server. Use the private HAPI service for engine validation in the isolated deployment only.

## Indicators

|Indicator|Calculation|
|---|---|
|Active patients|Distinct local patient IDs with an encounter start in the period per department. Each fixture patient belongs to one department. Counts across sites are local registrations, without network identity resolution.|
|Encounters|Count of starts grouped by OPD, IPD and ED. Visits may be in progress.|
|Previous period|Same number of dates directly preceding the selected start. Percentage change uses that period as denominator. Zero baselines are shown without a percentage.|
|Admissions and discharges|IPD starts and IPD ends respectively, grouped by the corresponding date.|
|Wait|Mean stored minutes from arrival to start among included encounters with recorded wait.|
|Stay|Mean elapsed days for completed inpatient encounters starting in the period.|
|Capacity|Current bed states. Occupancy is occupied divided by all beds, including non-serviceable beds. ICU is filtered by the ward flag. A historical date does not rewind bed state.|
|Staff|Current staff row count. Doctors are the subset marked Doctor. These counts exclude login-only personas.|
|Collections|Receipts less refunds by paid date, excluding non-cash discounts. Charges are not cash. One L denotes 100,000 INR and one Cr denotes 10,000,000 INR.|
|Outstanding|Amounts billed in the interval less payments applied through the present.|
|Claims|Current claim states on invoices issued in the interval. No insurer connection.|
|Laboratory turnaround|Mean minutes between order and publication among completed lab orders linked to encounters that started in the period.|
|Stock alerts|Current lots at or below their reorder threshold across selected hospitals. Department filters do not change the notification center.|
|Audit events|Hospital audit rows created in the interval before this read, including one row per authorized site for a network action.|
|Publication status|Count of jobs by hospital and delivery state. Last delivery is the maximum successful send time.|

Tariffs are fixed demo amounts in the current release. Consultation fees are stored per hospital. A new admission charge is twelve consultation units. Laboratory publication charges ₹450 and pharmacy dispensing charges ₹120 per demo pack. Additional discounts, taxes, real payments and legal invoice requirements are outside this release.

## Additional transaction boundaries

|Area|Durable facts and release rule|
|---|---|
|Identity and delegation|Account and membership link users to an organization and site. A single-use invitation establishes a non-clinical operational membership. Identity reviews link prior records without rewriting the original MRN. Consent events drive sharing and withdrawal.|
|Clinical care|Appointments and encounters bind visits to a patient and clinician. New chart entries retain encounter, site, actor, resource ID and revision. Assigned admissions determine nurse access. Dispensed lots and administration events constrain the single-pack synthetic MAR.|
|Finance and stores|Invoice, payment and adjustment history is retained. Approvals are separate from the requester. Procurement, receipt, issue, transfer and acceptance use locked state transitions. The destination cannot receive a shipment twice.|
|Administration|Staff contracts and attendance are distinct from credentials used for sign-in. Theatre and imaging slots reserve shared resources in quarter-hour intervals. Emergency registrations reference a local MRN.|
|Exchange|A selected referral snapshot is scoped to its consent event. Coordinator reminders convey the workflow reference only. Each incoming message has a source, envelope key and retry state. Resource provenance records its origin.|
|Review|Workflow versions retain simulation and approval evidence. Copilot reviews retain source references, mode, actor and eventual document link. The emergency ticket carries a reason, bounded viewing window and an independent review.|

## Network report refresh

The dashboard computes department rollups with grouped queries. It keeps up to 64 recent aggregate responses in the API process for reuse for at most 15 seconds. Every read goes through the authenticated handler, checks site and reporting permission, runs a database query and writes an audit event. The application key includes organization, actor, role, site, dates and department. The database separately checks the current principal, capability, selected site set, dates, filter, time zone and visible revision markers. Only a complete match can reuse an aggregate. The current count of audit events is always read directly. No chart text or clinical record is cached here.

Statement triggers on the report source tables create one marker per writing transaction. Each writer prunes older visible markers using SKIP LOCKED. Concurrent commits can leave several markers. Comparing the whole set allows the API to detect a transaction that started earlier but committed later. Ordinary PostgreSQL rollback removes the transaction's changes. Add a corresponding trigger whenever a report dependency changes. Restart API processes after restoring a database or replacing the reporting functions. Keep triggers enabled and check additional write overhead under the site's mixed workload.
