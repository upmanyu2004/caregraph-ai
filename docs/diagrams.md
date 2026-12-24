# CareGraph AI diagrams

These diagrams describe the synthetic application and its service boundaries. Consult [status](../STATUS.md) for verification and limitations.

## Product mind map

```mermaid
flowchart TD
 N0["CareGraph AI"]
 N0 --> N1["Interoperability"]
 N0 --> N2["Clinical workflow"]
 N0 --> N3["Data platform"]
 N0 --> N4["Clinical intelligence"]
 N0 --> N5["AI engine"]
 N0 --> N6["Security"]
 N0 --> N7["Engineering"]
 N0 --> N8["Pod leadership and delivery"]
```

- **Interoperability** — R4 clinical resources and queued HAPI delivery.
- **Clinical workflow** — Registration, consultation and clinician review.
- **Data platform** — Relational operations and append-only clinical revisions.
- **Clinical intelligence** — Versioned rule simulations and reviewer queues.
- **AI engine** — Bounded Qwen category ordering, cited evidence and clinician-approved drafts.
- **Security** — Session permissions, site policies and care relationships.
- **Engineering** — Automated checks, Compose and repeatable fixtures.
- **Pod leadership and delivery** — Acceptance checks, risk ownership and release evidence.

## Organization

```mermaid
flowchart TD
 N0["Platform"]
 N0 --> N1["Organization"]
 N1 --> N2["Hospital"]
 N2 --> N3["Department"]
 N3 --> N4["Ward"]
 N4 --> N5["Room"]
 N5 --> N6["Bed"]
```

- **Organization** — Delegated hospital membership.
- **Hospital** — Tenant boundary for services and departments.
- **Department** — Clinical assignment and reporting unit.
- **Ward** — General nursing unit or ICU.
- **Room** — Physical grouping within one ward.
- **Bed** — Individual capacity and state.

## System context

```mermaid
flowchart LR
 N0["Care team"]
 N0 --> N1["Browser"]
 N1 --> N2["CareGraph API"]
 N2 --> N3["PostgreSQL"]
 N3 --> N4["Publisher"]
 N4 --> N5["Private HAPI"]
```

- **Browser** — Role-specific web workspace.
- **CareGraph API** — One origin with audited access.
- **PostgreSQL** — Authoritative operational rows and FHIR documents.
- **Publisher** — Site-scoped, retryable publication.
- **Private HAPI** — Derived R4 repository with no host port.

## Application

```mermaid
flowchart TD
 N0["Application"]
 N0 --> N1["Web"]
 N0 --> N2["Identity"]
 N0 --> N3["Reporting"]
 N0 --> N4["Clinical"]
 N0 --> N5["FHIR"]
 N0 --> N6["Worker"]
```

- **Web** — React, local Inter font and Recharts.
- **Identity** — Server sessions, roles and grant checks.
- **Reporting** — Grouped facility and service measures.
- **Clinical** — Booking, encounter and document transactions.
- **FHIR** — R4 transformations and quantity checks.
- **Worker** — Transaction Bundle, acknowledgement and read-back.

## Database

```mermaid
flowchart TD
 N0["Hospital key"]
 N0 --> N1["Directory"]
 N0 --> N2["Registration"]
 N0 --> N3["Visits"]
 N0 --> N4["Resource"]
 N0 --> N5["Finance"]
 N0 --> N6["Audit"]
```

- **Directory** — Composite keys link staff, departments and facilities.
- **Registration** — Local patient number and assigned clinician.
- **Visits** — The appointment identifies at most one encounter.
- **Resource** — Patient, encounter, local resource ID and revision.
- **Finance** — Charge and payment amounts use minor units.
- **Audit** — Actor, action, site, decision and event time.

## Interoperability workflow

```mermaid
flowchart TD
 N0["External hospital"]
 N0 --> N1["Connector"]
 N1 --> N2["Validation"]
 N2 --> N3["Transformation"]
 N3 --> N4["Identity matching"]
 N4 --> N5["FHIR repository"]
 N5 --> N6["Clinical applications"]
```

- **Connector** — Validated FHIR, ORU, CSV and JSON input.
- **Validation** — Supported observation shapes and units only. Other profiles require validation.
- **Transformation** — Map local fields to R4 resources.
- **Identity matching** — Site-scoped duplicate review and external identity queue.
- **FHIR repository** — Versioned resources and publication queue.
- **Clinical applications** — Timeline and authorized record access.

## Patient journey

```mermaid
flowchart LR
 N0["Reception"]
 N0 --> N1["Registration"]
 N1 --> N2["Check-in"]
 N2 --> N3["Consultation"]
 N3 --> N4["Signature"]
 N4 --> N5["Follow-up"]
```

- **Registration** — Assigned doctor and department.
- **Check-in** — Walk-in or booked appointment.
- **Consultation** — Assigned clinician enters structured data.
- **Signature** — Human-reviewed SOAP note closes visit.
- **Follow-up** — Reserve the next available slot.

## Appointments

```mermaid
flowchart LR
 N0["Reservation"]
 N0 --> N1["Booked"]
 N1 --> N2["Checked in"]
 N2 --> N3["Consultation"]
 N3 --> N4["Completed"]
```

- **Booked** — Unique active clinician and patient slots.
- **Checked in** — Arrival recorded by staff.
- **Consultation** — Only one visit per appointment.
- **Completed** — Signed note and tariff charge.

## Admission workflow

```mermaid
flowchart LR
 N0["Request"]
 N0 --> N1["Allocate"]
 N1 --> N2["Nursing"]
 N2 --> N3["Discharge planning"]
 N3 --> N4["Discharge"]
```

- **Allocate** — Select ward and reserve a free bed.
- **Nursing** — Assign responsibility and record observations.
- **Discharge planning** — Review documentation and follow-up.
- **Discharge** — Complete summary and release bed to cleaning.

## Referral workflow

```mermaid
flowchart LR
 N0["Origin"]
 N0 --> N1["Consent"]
 N1 --> N2["Referral"]
 N2 --> N3["Acceptance"]
 N3 --> N4["Visit"]
 N4 --> N5["Feedback"]
```

- **Consent** — Select authorized clinical information.
- **Referral** — Send minimum necessary context.
- **Acceptance** — Assign a receiving specialist.
- **Visit** — Schedule and document specialist evaluation.
- **Feedback** — Complete referral and report back.

## Laboratory workflow

```mermaid
flowchart LR
 N0["Ordered"]
 N0 --> N1["Collected"]
 N1 --> N2["Processing"]
 N2 --> N3["Pending verification"]
 N3 --> N4["Verified"]
 N4 --> N5["Published"]
```

- **Collected** — Identify the sample.
- **Processing** — Record analytical work.
- **Pending verification** — Technician enters result.
- **Verified** — Authorized person verifies the result.
- **Published** — Release report to the chart.

## AI workflow

```mermaid
flowchart LR
 N0["Patient context"]
 N0 --> N1["Authorization"]
 N1 --> N2["Evidence"]
 N2 --> N3["Draft"]
 N3 --> N4["Checks"]
 N4 --> N5["Clinician review"]
```

- **Authorization** — Enforce hospital and care relationship.
- **Evidence** — Select records with stable references.
- **Draft** — Generated text must distinguish facts from gaps.
- **Checks** — Validate schema and grounding.
- **Clinician review** — No autonomous signature or treatment.

## Security boundaries

```mermaid
flowchart LR
 N0["Request"]
 N0 --> N1["Session"]
 N1 --> N2["Capability"]
 N2 --> N3["Site"]
 N3 --> N4["Relationship"]
 N4 --> N5["Audit"]
```

- **Session** — Check opaque token, account status and expiry.
- **Capability** — Match server-side action with role.
- **Site** — Select an active grant within the organization.
- **Relationship** — Restrict patient context to permitted assignments.
- **Audit** — Record decisions and resource references.

## Deployment

```mermaid
flowchart LR
 N0["Loopback"]
 N0 --> N1["Web and API"]
 N1 --> N2["PostgreSQL"]
 N2 --> N3["Worker"]
 N3 --> N4["HAPI R4"]
```

- **Web and API** — Port 4430 serves one application origin.
- **PostgreSQL** — Compose volume on the database service.
- **Worker** — Separate login with access to delivery routines.
- **HAPI R4** — Isolated internal network with synthetic records.

## Private installation

```mermaid
flowchart LR
  Browser -->|Loopback| API[CareGraph API]
  Browser -->|Sign-in| Dex
  API -->|Code exchange and public keys| Dex
  API -->|Task and permitted headings| Model[llama.cpp with Qwen]
  API -->|Study check| Orthanc
  API -->|ClaimResponse lookup| HAPI
  API -->|Restricted role| PG[(PostgreSQL)]
  Prometheus -->|Authenticated scrape| API
  Worker -->|Publication and notification queues| PG
  Worker -->|R4 transaction and claim read-back| HAPI
  Worker -->|SMTP| Mailpit
  Backup -->|Consistent dump| PG
  Backup -->|Encrypted archive| Volume[(Local backup volume)]
```

Only the issuer and application use browser-facing endpoints. The database also has a workstation-only administrative port. The managed deployment uses different services and trust settings as described in [external connections](external.md).
