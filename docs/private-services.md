# Private-service deployment and external connection guide

## Installed profile

This release uses Docker on a trusted workstation for fictional data. The web origin is [CareGraph](http://127.0.0.1:4430). The only other new host endpoint is the local identity issuer on 127.0.0.1:5556. Leave other services on their Compose networks. The example database port remains on loopback. The deployment uses the existing PostgreSQL volume. Model weights, credentials, keys, archives and mutable service data are excluded from the source distribution.

See [local workflow examples](local-workflows.md) for hospital provisioning, reference images, specimen and medication checks, imaging, training payer responses, reconciliation, payroll and mapping.

### Fast restart

For an installed copy use `npm run private:start` in its original folder. The command verifies the local Docker context, deployment folder and release. It starts only the stopped containers and checks for federated access. Use `npm run private:ready` to wait for the live model, exchange, identity, archive and worker. The application can serve core requests while exchange jobs are held. Do a full installation after changing the release or its service settings.

### Start a separate private evaluation
Use Node 24.14+ or Node 26, Docker Compose, Linux containers, npm, OpenSSL 3 and Chromium. Start in the extracted CareGraph directory on a machine with no competing CareGraph Compose project or port assignments. The setup is for a dedicated synthetic environment. The initial installation downloads dependencies, images and a 491,400,032 byte GGUF weight file. Allow several minutes for HAPI and the model on a small machine.

```sh
npm ci
node infrastructure/start-private.mjs
```

The launcher creates local random credentials, verifies the pinned model digest, builds the application, applies database migrations, seeds a new database only if empty and provisions 32 separate Dex identities. It waits for a working model response, R4 search, archive, identity discovery and queue worker before reporting readiness. The default private files are in .runtime. The installed workstation stores them under the directory named by CG_PRIVATE_DIR in the project’s untracked .env. Keep that directory private. Windows Docker Desktop is the verified host. On Linux ensure the non-root container users have read access to their own mounted secrets and no others. Review the permissions after provisioning and before opening services.

For status and maintenance use the entire overlay list. The long-running private services use the Docker restart policy unless-stopped. Docker may start them in any order after a reboot. The database and API can be ready before the model or R4 service. Startup jobs for schema setup and volume preparation run on deployment only. The PostgreSQL, HAPI, Orthanc, monitoring and backup volumes should remain intact when stopping.

```sh
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml -f infrastructure/private.yaml -f infrastructure/backup.yaml ps
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml -f infrastructure/private.yaml -f infrastructure/backup.yaml stop
```

The private readiness check performs synthetic inference and verifies service responses. Read the [resilience guide](resilience.md) for retries, failure behavior, access recertification and recovery. The lighter `npm run demo` path has no private provider configuration. It deliberately retains isolated fixture behavior for development. Do not expose either local profile to untrusted users.

### Local access

The installed API requires federated sessions. It disables direct username and password login, invitation redemption, training SMART routes and the open role selector. An old fixture session cannot open a workspace. Use **Hospital single sign-on**.

|Workspace|Dex login|Password file relative to the private directory|
|---|---|---|
|Organization Admin|`organization@caregraph.invalid`|`identities/organization`|
|Central doctor|`clinician@caregraph.invalid`|`dex-password`|
|Integration Engineer|`engineer@caregraph.invalid`|`identities/engineer`|
|Other training accounts|`<account ID>@caregraph.invalid`|`identities/<account ID>`|

See [account IDs](../README.md). The issuer configuration contains password hashes. Restrict the generated password files to their assigned evaluators. Separate browser contexts are recommended when changing roles. This private training setup uses local loopback HTTP. It does not provide institutional identity proofing, issuer MFA, transport protection across machines or managed secret rotation. The deployment keeps database login files for the API and worker separate from the privileged initializer.

### What to try

1. Choose **Hospital single sign-on** at the CareGraph login. Use the private Dex account `clinician@caregraph.invalid` with the generated password in the dex-password file. Approve the local client. This identity is mapped to the Central doctor. Open an assigned record, then Copilot → Review evidence. An actual response shows the model name. Open a cited entry. A missing or invalid inference leaves the draft unavailable. The app does not switch to deterministic ranking on an inference error. Queries without eligible facts skip inference. Use the profile menu to end the CareGraph session. The issuer may retain its separate browser session.
2. Use `patient@caregraph.invalid` through Dex to enable email in notification preferences, then book an appointment. The inbox shows delivery progress. The private relay is [Mailpit](https://mailpit.axllent.org/docs/install/docker/). It accepts real SMTP for a reserved test address and does not forward anything externally. The message contains a generic prompt to log in. Disabling the channel cancels queued notices on the next attempt. Accepted mail cannot be recalled. A relay acknowledgement does not establish receipt or reading.
3. Order imaging during an assigned consultation. The worklist supplies the archive’s patient and accession identifiers. Before documentation, the archive needs a matching DICOM series. The radiologist can import a compatible training DICOM, select the verified study and view non-diagnostic PNG previews. The isolated test uses a blank eight-by-eight image. The server checks the exact patient, accession, study UID, expected modality and at least one instance through the [Orthanc REST API](https://orthanc.uclouvain.be/book/users/rest.html). It verifies again before release. No diagnostic viewer, device feed or image interpretation is provided.
4. Submit a claim in Insurance. The worker stores a [FHIR R4 Claim](https://hl7.org/fhir/R4/claim.html) using a stable identifier and reads it back. Local HAPI is an R4 exchange endpoint. It never acts as an insurer or bank. After delivery choose **Run training payer**. It checks the submitted claim, policy, expiry and outstanding balance and writes a synthetic [ClaimResponse](https://hl7.org/fhir/R4/claimresponse.html). The response cannot move funds. Approval and settlement check a unique completed response, reference, issuer, patient identifier, payment date, amount, currency and receipt ID. An outstanding claim remains open if the endpoint has no matching response. A settlement writes a local ledger entry. Preauthorization is manually recorded. Actual insurer adjudication, eligibility, remittance reconciliation and money movement require approved partner services.
5. As Integration Engineer, use Service metrics to inspect delivery attempts. Prometheus scrapes the protected counters every 15 seconds. It stores 72 hours of local metrics without route parameters or patient labels. An authenticated scrape requiring a monitoring token is separate from hospital workspaces. Publication jobs use a separate database principal. The scheduling lease prevents two active workers from claiming one outbound job at the same time. Five unconfirmed attempts lead to human review. Duplicate SMTP attempts remain possible after a relay accepts a message but a worker dies before committing its receipt. The private FHIR projection is file-backed. PostgreSQL remains authoritative. An earlier in-memory HAPI projection does not migrate on switching modes.

### Verification

Use the installed synthetic deployment. The checks read passwords directly from private files. The provider suite creates a disposable PostgreSQL database and writes synthetic test messages, a blank DICOM instance, claims and a payment fixture to the private services. The full run also adds temporary records for a clinical workflow, publishes test resources and writes browser screenshots and a restore report. Audit events and test artifacts can remain in local services. Run one check at a time.

- `npm run private:verify` checks the installed release and starts any stopped services. It exercises sign-in, chart access, the live copilot, sign-out and the four private provider tests.
- `npm run private:verify -- --all` also builds the application, runs the isolated regressions with browser screens, checks backup behavior and the managed HTTPS contract, exercises desktop and phone layouts, clinical publication and seven roles, then runs the database and scheduled snapshot restore rehearsal.

The separate [restart and coordinated restore procedures](resilience.md) involve downtime and are excluded from both commands. The private model is configured with 1 GiB RAM and no container swap. Allow headroom for HAPI, PostgreSQL, the other services and Docker. Avoid running simultaneous heavy jobs on an 8 GB workstation. Check HAPI startup if publication is delayed. Running a Docker build with the model loading can exhaust memory and cause bounded integration requests to fail.

## Model boundaries

[Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) runs under [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) on an internal network. The application provides only the task and category names from a fixed vocabulary. It retains the raw question, attachment, measurements, identity and clinical text. The model chooses two headings under a constrained JSON schema. The application rejects unknown headings and creates excerpts from actual authorized values and source versions. No model-generated diagnosis, treatment recommendation or autonomous signing is enabled. Questions use bounded keyword and synonym filtering, file extraction accepts supported text lines and strict measurement JSON and administrative totals are calculated by SQL. An inferred ordering does not establish clinical importance. Evaluate the model and workflow independently before any clinical pilot.

## Encrypted snapshots

The snapshots container writes a compressed PostgreSQL custom archive at startup and every 24 hours after a successful run. If a connection or write fails, the scheduler retries after 1, 2, 4, 8 and then 15 minutes until it succeeds. The one-off command fails immediately. It uses AES-256-GCM via Node’s built-in crypto, a new random nonce and the separate archive-key file. It verifies a decrypt-and-compare round trip before committing the file and its last-success marker. A health check fails after 26 hours without a committed archive. The local archive volume is separate from the key. The rehearsal verifies the latest encrypted file by restoring it into a temporary isolated cluster and testing access. The fresh snapshot comparison separately reconciles database counts and payment totals.

The backup agent holds a privileged database password file. It encrypts the PostgreSQL stream directly, verifies authenticated decryption and a digest before committing, and updates the success marker atomically. The 64 MiB in-memory limit has been removed. The default retention period is 14 days, configurable with CG_RETAIN_DAYS from 7 to 3650 days. A successful backup prunes only matching expired files and preserves at least the seven newest. Disk capacity and process timeouts still apply. Routine backups cover PostgreSQL. The [coordinated recovery set](resilience.md) separately captures imaging, R4, a database copy, configuration and audit records. Monitoring samples and captured email are transient operational data. Preserve the decryption key separately and restrict access to the machine. Implement independent off-site retention, key escrow and validated restoration of every service before a pilot. Store a dated key version before changing the active key. No prior snapshot can be recovered with a replacement key alone.
