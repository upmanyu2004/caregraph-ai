# Exchange and review exercise

## Referral journey C

Use Community patient (outreach) → Privacy & sharing → Referral access. Grant access to heart. In Community doctor (primary), open Patients, find MRN 701 and use Refer patient. Select a bounded set of released records, describe the question and share it. Heart Institute specialist (heart) can inspect the disclosure and accept or reject it. On acceptance the local record belongs to the receiving specialist. Schedule a future half-hour, then check in on that date in Heart Institute reception (heartdesk). Complete and sign the consultation. Return to Referrals to send feedback. The origin clinician receives a follow-up notice. The Community coordinator (navigator) can track the destination and state of this outgoing referral and send a single reminder before completion. This role cannot read the disclosed chart.

The workflow checks the grant at disclosure, reading and transitions. Revocation suppresses the shared snapshot and prevents further receiving-side actions. Re-consenting does not reactivate the old disclosure. Records independently created by the receiving hospital persist. Revocation is not erasure. Source and destination audit events record the journey. This is a bilateral sandbox inside one synthetic organization.

## Integration journey D

In Integration Engineer select a single hospital. Use Integration center → Import message to try the CSV example. The format is a header followed by unquoted numeric measurement rows. In Central, a local MRN of 1 maps to the Doctor fixture. To exercise human matching use JSON without an MRN and with the matching fictional full name and ISO birth date. Reception confirms the local MRN in External matching. Engineering then retries the matched envelope. An unknown MRN, malformed payload, unsupported unit or resource fails closed.

The sources handle one-patient collections of up to 50 final quantitative observations. HL7 supports a narrow [ORU reporting](https://hl7.eu/HL7v2x/v251/std251/ch07.html) subset with one PID, numeric final OBX fields and a timestamp with offset. The FHIR adapter accepts single observations or collection [Bundles](https://hl7.org/fhir/R4/bundle.html) with local Patient/site-mrn references. The External option accepts an exported FHIR payload. There is no arbitrary URL fetch. The private HAPI publisher separately exercises live R4 HTTP. A successful message binds to the latest local encounter and stores a [Provenance](https://hl7.org/fhir/R4/provenance.html) record per observation. This link is synthetic and requires a reviewed encounter mapping for external use.

One envelope key identifies one payload per connector per site. Same-key replays return the original outcome. Changed contents are rejected. Failed records can be retried twice before dead-letter status. Resolve the cause, then submit corrected contents with a new envelope. A failed record set rolls back together. Original bodies are available only in the authorized synthetic inspector.

## Workflow management

Use Integration Engineer with Central selected. Choose Review workflows and configure the trigger, filter on data completeness or referral stage, set a delay and select the missing-data branch and notification. Save a version and simulate it. A different Medical Director account must activate it. Execute manually for six demonstration rules. An active Imported observation rule also executes automatically after successful import. Review outputs contain source references, evidence, times, rule, version and reviewer. The director can close an open task with a decision. The node sequence is bounded and does not execute arbitrary code or issue treatment instructions. Simulations do not create tasks.

## Local launch and hooks

The sandbox implements a session-bound, single-use authorization code tied to a PKCE S256 challenge, a five-minute capability for one authorized Patient and discovery plus a patient-view documentation card. It exercises the local context and permissions of the [SMART launch model](https://hl7.org/fhir/smart-app-launch/app-launch.html) and [CDS Hooks](https://cds-hooks.hl7.org/2.0/). No claim of complete OAuth federation, external SMART certification or conformance testing is made. The [local training adapter](../packages/fhir/composition.ts) stages version-bound measurement mappings in PostgreSQL. A pulse Observation maps to the original timestamp, LOINC code, rate in /min and source provenance. No openEHR repository or validated operational template is provisioned.

## Optional partner connection

The managed profile disables the training SMART routes. A separate standalone client can check the assigned chart against an authorized external Patient identifier. See the [provider contract](external.md). SMART validation includes controlled response tests and the [loopback HTTPS provider fixture](../tests/smart-service.mjs) for discovery, token exchange, a scoped read and denial cases. The private R4 transaction and claim checks used a running HAPI server.
