# Demonstration script

In the installed profile, use **Hospital single sign-on** with the [assigned Dex credentials](private-services.md). The demonstration selector and invitation exercises apply only to the separate developer server.

Use separate browser profiles for simultaneously signed-in roles. Tabs in the same profile share the same session. The hospital selector sets site scope. Sign out from the upper right profile menu before changing roles. Refresh a queue after another role acts.

See the [local workflow guide](local-workflows.md) for example files, training payer and payroll decisions, printed labels and mapping steps.

## 1 · The network
1. Sign in as Organization Admin. The first view covers three hospitals. Select a date range and one department. Download CSV and reconcile the hospital rows with department totals.
2. Open the Heart Institute row and inspect ward capacity. Return to All hospitals. Search the workforce with Ctrl+K. Open the audit trail to see access evidence.
3. Review a single-site account under Access & roles. Confirm current access only after verifying each displayed site and capability. A decision is due again in 90 days or after an assignment change. Administrators cannot approve their own account. Disabling it invalidates its existing sessions. Re-enable it after demonstrating the denial. The current account cannot disable itself.
4. Open Network guide. Select a diagram and a node to inspect its responsibilities. Target diagrams describe later work.

## 2 · Outpatient visit
1. As Receptionist, open Patients and Register patient. Use a fictional name, date of birth and 0000000000. Leave Dr. Aditi Rao assigned for the Doctor account. Record the new MRN.
2. Choose Walk in for immediate arrival. Alternatively book a future half-hour and check in on the booked day. Booking the same clinician at the same time again fails even under simultaneous submissions.
3. As Doctor, search Appointments for the MRN, choose Consult and Start consultation. Record a vital, add a chart item and save a SOAP draft. Previous revisions remain in Clinical history.
4. Use Place order to request the blood glucose demonstration test. Enter fictional collection instructions and acknowledge authorization. Keep the encounter open.
5. As Laboratory Technician, search for the MRN. Collect a sample, process it and enter a synthetic value in mg/dL. This stops at Pending Verification.
6. As Doctor, reopen the chart, verify the result and publish it. Inspect the timeline and the blood glucose graph. Place a separate order for the fictional medication with a synthetic instruction. The app offers no dose suggestions.
7. As Pharmacist, review the prescription and dispense the single demonstration pack. Confirm the lot. The order can be dispensed once. Earlier fixture prescriptions without instructions cannot be verified.
8. As Doctor, check each section, choose Review & sign, and confirm. The appointment completes and creates a charge. Use Follow-up to schedule the next visit. Amendments are available through Clinical history → Encounters → Amend.
9. As Billing Executive, search the MRN. Record a partial sandbox payment and confirm the remaining balance. No funds move.
10. As Integration Engineer, inspect publication counts. New observations and signed documents enter the outbox. As Security Auditor, search for SOAP, Published or Sandbox payment events.

![Consultation and draft review](consultation.png)

## 3 · Inpatient visit
1. Register another synthetic person assigned to Dr. Aditi Rao. As Doctor open Patients → Chart → Request admission. Confirm the request, then allocate an available bed and select Mira Sen for the Nurse demo.
2. As Nurse, open the assigned patient. Record a pulse. The chart records the responsible account. Other patients are excluded.
3. As Doctor, review the observation, place any synthetic demonstration orders needed and complete the four sections of the discharge summary. Confirm discharge. A discharge charge and summary are recorded, and the bed changes to Cleaning.
4. Confirm that the Nurse can no longer open that record after refreshing. Book a follow-up as Doctor. Review the invoice in Billing.

## 4 · Patient privacy
The Patient identity is linked to Central Hospital MRN 1 only. Its separate responsive portal shows appointments, measurements, released documents and invoices for that identity. Booking automatically uses its associated clinician. A staff-created patient is never silently attached to this identity.

## 5 · Specialist referral and return

Follow [exchange C](exchange.md) using Community patient, Community doctor, Community coordinator, Heart Institute specialist and Heart Institute reception. Grant permission before offering the transfer. Check once with consent withdrawn, then re-grant and make a new offer. Only a completed, signed specialist visit supports feedback. For an immediate end-to-end demonstration across different appointment dates use the isolated exchange test. It advances the new fixture appointment into today's queue.

## 6 · Importing and reviewing data

Follow [exchange D](exchange.md). Use Central Hospital to try the example importer. Inspect a successfully mapped measurement on the assigned chart. Send a changed payload using the same envelope ID to check that it is rejected. In Review workflows, save a version and simulate. A separate Medical Director session can activate a simulated version. Read the explanation, disposition and human review queue before running the workflow. Sandbox hooks and launch tokens can be exercised in tests/exchange.test.ts.

## 7 · Procurement and administration

- As Inventory Manager select Supply chain, request a quantity against a specific stock lot and department, and note the request number. The Hospital Admin approves it. Return to inventory to enter the supplier and purchase total, receive, and issue the goods. Check the lot balance and movements. For a transfer, use Heart Institute stock to accept the shipment.
- In Insurance add fictional coverage to a local MRN. Request preauthorization against that patient's outstanding invoice. In the private profile, submit and inspect the read-back status. Approval waits for a verified response from the R4 endpoint. The [private test](private-services.md) provides one synthetic paid response and checks duplicate posting. The lightweight profile uses a simulated decision. The claim test also exercises rejection of an unrelated invoice.
- Use HR to onboard a staff member, record a contract and create a leave request. Hospital Admin reviews the request in Staffing. Check overlap protections and pay summaries. Staffing records do not create login credentials.
- For Scheduled care, start an assigned consultation first. Book an operating room with an unoccupied 15-minute slot, assign the team, complete the preoperative checks, document and verify. Order imaging from a clinical account and switch to Radiology to schedule. The private profile requires a matching Orthanc study before documentation and release. The [archive test](private-services.md) uploads one blank fixture. Conflicts, cancellations and the recovery bed are exercised by enterprise.test.ts.
- Use Emergency arrival with a registered MRN, enter the triage category yourself, and use Coordinate to document the pathway. The ED test takes a simulated case through rapid lab request and admission.

## 8 · Copilot and review

Open an assigned chart. Copilot → Summary → Review evidence shows a generated summary, gaps and numbered record references. Select a source to inspect its original entry. For extraction, upload a synthetic UTF-8 text file with a line such as `Weight: 72 kg`. Verify the extracted line against the source. A question matches category terms and selected synonyms. In the private profile, the local model orders categories and the app renders the authorized facts.

During an open consultation with evidence, choose SOAP draft. Use in consultation adds cited text to Objective and preserves previous edits. Check each source, edit the draft and supply your own remaining sections before Review & sign. Discharge draft follows the same principle for active inpatients. A draft review reference expires after 30 minutes. A fresh review is required after expiration. For aggregate reporting, use Brief on the organization dashboard.

## 9 · Security and recovery

As Doctor in Central, confirm MRN 2 is unavailable in the ordinary chart. In Emergency access request a time-limited summary for this fictional patient and provide a training reason. View the limited summary. In a separate Auditor session choose Central, open Emergency access and record the review. A repeated read must now fail. Inspect the audit trail. Use Integration Engineer → Service metrics for authenticated site counters. Run the [restore rehearsal](operations.md) only on synthetic fixtures.
