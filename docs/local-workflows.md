# CareGraph 0.10.0 · Local workflow guide

Use [individual training accounts](private-services.md#local-access). The installation uses fictional data. A successful workflow records a training event. No external patient, payment or device has been connected.

## Provision a hospital

The provisioning tool uses the owner connection to the local evaluation database. It creates a hospital record, currency and tariff, numbered departments and an audit event in one transaction. The site identifier must be unique across the installation. Existing organization assignments require an enabled administrator in that organization. The tool never creates a password, grants a clinical assignment or copies patient data. A newly created organization starts without logins.

```sh
node infrastructure/onboard.ts infrastructure/example-site.json --check
```

The example creates a second network and rolls it back. On a separate evaluation deployment use an edited JSON file and replace `--check` with `--apply` to persist it. To join an existing network, omit `newOrganization`, set `organization` to the network identifier and specify `administrator`. Review that person's grants before applying. Configure staff, grants, tariffs, wards, inventory and service destinations separately. The default test scripts assume the original three-hospital fixture.

## Chart attachments and mapping

1. Open an assigned consultation as Doctor. Under **Documents & consent**, use **Add reference image**. The browser accepts a PNG or JPEG up to 4 MB and stores only the reduced RGB preview. The database enforces an upper bound of 30,000 pixels and 400 pixels on either axis. Reopen the entry from the chart. The file container, original resolution and metadata are discarded. Use a synthetic color swatch for testing.
2. **Add text file** accepts a UTF-8 text or JSON file up to 48,000 bytes. Under **Copilot → Extract document**, select the file and review the returned evidence against the source. For structured data use the form below. Values are strings. Unknown fields, invalid units or unsupported labels cause the structured extraction to return no readings. Plain text extraction accepts one supported measurement per line.
3. Select a final measurement under clinical history and choose **Map measurement**. This stages a version-specific mapping in PostgreSQL and downloads JSON with the FHIR source, revision, actor and timestamp. The training template maps the subject, encounter, effective time, measurement name, LOINC code and quantity in UCUM units. Repeating the action returns the first mapping for that revision. This is local staging. It has no validated openEHR operational template or external repository connection.

```json
{"measurements":[{"label":"Weight","value":"70.5","unit":"kg"}]}
```

The model receives an allowed set of category names. The chart, question, document and measurements remain with the application. The model ranks evidence and never orders treatment. Image previews are excluded.

## Laboratory and ward

1. Order a fictional HbA1c test during a consultation. As Laboratory Technician, collect the specimen and mark it as processing. Open **Import reading**. Use a UTF-8 JSON file under 4 KB with the identifiers from the actual synthetic order. The sample below illustrates the shape.
2. Only the current specimen, patient, mapped test code and expected unit can be recorded. A repeated device and message pair is rejected. The assigned clinician must still verify and publish the result. Blood glucose uses `2339-0` and `mg/dL`. HbA1c uses `4548-4` and `%`. This is operator-mediated import without a connected analyzer.
3. With an active inpatient admission, the chart offers **Wristband**. After pharmacy review and issue, the pharmacy worklist offers **Pack label**. Print the Code 128 labels. A keyboard-mode scanner can enter their values into **Record administration**. The installed service checks the admission, patient, order, dispensed lot, assigned nurse and prior administration or return. Label text can also be typed. The system cannot attest to a physical bedside scan.
4. The catalogue contains one demonstration exclusion between Demo medication A and B. It is checked during ordering, verification and issue for open encounters. No dose or clinical interaction is inferred. Do not use this catalogue for real medicines.

```json
{"device":"training-1","message":"sample-01","sample":"CG-CENTRAL-5001","patient":1001,"code":"4548-4","unit":"%","value":5}
```

## Imaging

Schedule a CT as Radiologist. **Import DICOM** accepts a limited Part 10 training file up to 90,000 bytes. The accepted subset uses explicit VR little endian, one uncompressed 16-bit MONOCHROME2 frame and supported simple attributes. The patient, accession, modality and identifiers are checked before upload to Orthanc. An external archive write cannot be rolled back with a PostgreSQL transaction. If the network fails, check the archive before repeating the operation.

Use **View images** after selecting a study UID. The API verifies the worklist assignment, study, matching series and instance tags on each preview. The screen pages through Orthanc-rendered PNG previews, one per matching instance. The order report still needs a UID and independent human review before release. The [blank training instance](../tests/fixtures/blank-ct.dcm) is for the isolated first Central CT case in the provider suite. Other cases need their own matching identifiers. The viewer has no diagnostic calibration, measurements or interpretation.

## Claims and payroll

- **Insurance** shows whether a policy is in date. Add coverage, request an invoice-bound amount, record preauthorization and submit. When the exchange shows delivery, **Run training payer** checks the HAPI Claim and its contained patient and coverage against local identifiers, insurer, expiry, INR amount and invoice balance. It writes a synthetic full ClaimResponse to the private server. It is disabled for managed environments. Approve and settle only after read-back. **Reconcile** compares the response ID and receipt with the recorded remittance and invoice payment. Mismatched entries remain for review. Validity dates do not establish payer eligibility. No money is transferred.
- **Staffing** allows HR to set current contract values. Use **Prepare month** once for a given site and month. The training deduction is specified in basis points and rounded per contract to paise. A hospital administrator can inspect the export and approve the snapshot once. Later contract changes do not rewrite the saved lines. This demonstration does not compute statutory deductions, attendance adjustments, tax, payslips or transfers.

## Rules and identity

The Integration Engineer can select all, missing or complete inputs and filter a referral workflow by stage. The engine filters the bounded source list before evaluating the time window. Simulate the saved version and have a Medical Director review and activate it. Review tasks remain human decisions.

The local Dex service uses individual passwords. The separate managed callback rejects a signed identity token without an explicit MFA method indicator. Issuer approval, actual enrollment, staff identity proofing and privileged access certification remain deployment responsibilities.

## Repeatable checks

Run the commands sequentially from the installed project, with Chrome or Playwright Chromium available. The account sweep uses a new browser context for each sign-in. It checks the remaining request allowance and waits for reset when fewer than 100 requests remain. Leave enough memory for the entire private stack. Each local browser login and API check generates audit events. Service tests can leave fictional mail, studies and FHIR resources.

|Command|Scope|
|---|---|
|`npm run private:verify -- --all`|Build, isolated tests, local service checks, sign-in, browser workflows and database restores|
|`npm run private:workspaces`|All 32 private identities, role navigation and session removal|
|`npm run bench:writes`|Four readers and one writer on a disposable database|
|`npm run failover`|Streaming replication and promotion on two temporary databases with an isolated app process|
|`npm run bench` and `node tests/capacity.ts`|Two-client and four-session read benchmarks on loopback|

See [operations and retention](resilience.md) for the separate backup and restart rehearsals that require a maintenance window.
