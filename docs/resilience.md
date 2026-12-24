# Private startup, monitoring and recovery

## Normal operation

Start with the [private service guide](private-services.md). Use `node infrastructure/wait-ready.mjs` to check dependencies after starting the stack. This command has a seven-minute deadline and prints only service status and timings.

- [Health](http://127.0.0.1:4430/api/health) checks PostgreSQL connectivity. [Readiness](http://127.0.0.1:4430/api/ready) returns 503 until the configured private dependencies have passed their checks. A successful core health check alone does not establish that integrations are available.
- The deployment job copies the pinned model to a Docker volume after verifying its digest. The model container reads it without swap. On startup and periodically, the API exercises a real structured inference using three fixed labels. It blocks chart requests that require a model while it is unavailable. No patient data is used to warm up the model.
- HAPI uses a persistent private H2 volume. The JVM is tuned for startup on this small host. The check requires an R4 search result. A separate check requests archive metadata with Orthanc credentials. Identity readiness verifies the issuer discovery response.
- The worker checks the SMTP greeting and R4 search independently. It skips unavailable notification channels before acquiring a database lease and waits to publish clinical resources until the exchange is up. On termination it drains its current operation before exiting. A dependency failure between two checks can still cause a real attempt to fail. Confirm ambiguous deliveries before manual replay.
- Use **Integration Engineer → Service metrics** for readiness, initial check timings and delivery outcomes. Prometheus evaluates [four alert rules](../infrastructure/alerts.yaml) internally. Inspect the private rules API with `docker exec caregraph-api-1 node -e "fetch('http://metrics:9090/api/v1/rules').then(r=>r.json()).then(r=>console.log(r.data.groups.flatMap(g=>g.rules.map(x=>[x.name,x.state]))))"`. No paging or message delivery to external recipients is enabled.

## Access recertification

Organization Admin can inspect a current role, hospital assignments and granted capabilities under Access & roles. Confirming the existing access records a reviewer, scope, timestamp and due date. The application uses a 90-day review interval for this private evaluation. The database invalidates the decision on role, account status or membership change. A person cannot certify themselves, a different organization or the platform administrator. A due review does not grant, extend or automatically withdraw access. Unverified users can be disabled or have sessions revoked. A second accountable administrator and platform operations team are still needed to review privileged accounts.

## Database protection

The scheduled backup service uses streaming, authenticated encryption and checks the decrypted contents before advancing its success marker. New files stay compatible with the previous archive format. The service retries transient failures. After success it keeps the latest seven files and all files within the retention period, 14 days by default. The health check fails if a committed snapshot is more than 26 hours old. Monitor volume consumption and protect the database key. A process deadline, available disk and recovery host capacity still limit practical size.

Run `node infrastructure/recovery.mjs --snapshot` only on the local synthetic installation. It creates a fresh disposable cluster. It performs two installations, compares a consistent export with a restored copy, then authenticates and restores a scheduled snapshot in another empty database. It checks restricted role scope and removes only the test cluster. [Latest rehearsal](recovery.md).

## Coordinated backup and isolated restore

Run these commands from the CareGraph directory. The capture requires a maintenance window. It stops the API, worker, HAPI and Orthanc during capture and starts them in a cleanup step. No live database or service volume is replaced during verification.

```sh
node infrastructure/vault.mjs --capture
node infrastructure/wait-ready.mjs
node infrastructure/vault.mjs --verify
```

A coordinated set contains an encrypted PostgreSQL dump, an audit export, private credential and deployment configuration, Orthanc storage, and HAPI files. Verification authenticates each archive, compares all restored imaging and exchange files to a digest of the stopped source, checks credential and configuration structure, then restores PostgreSQL on an isolated network and compares hospital, patient, migration and audit counts. The separate database rehearsal performs deeper table reconciliation. The disposable volume checks are sized for up to 512 MiB each. They verify storage integrity. They do not launch replacement clinical systems.

The default destination is `recovery-sets` inside CG_PRIVATE_DIR. The separate recovery-key file is a sibling of that directory. For a different pre-provisioned local destination set CG_VAULT_DIR and CG_VAULT_KEY_FILE. Protect both with host permissions. The recovery set includes other service credentials, so loss of the recovery key can prevent recovery and disclosure of both key and set exposes those credentials. An independent custodian should store the key separately before a pilot. Do not put it in the source tree or send it through chat.

The operation is on-demand. No scheduled clinical downtime or automatic deletion of coordinated sets is enabled. Monitor growth and preserve the last verified copy. Rebuild the pinned binaries and model from source. Mailpit and Prometheus history are excluded. This host is a single failure domain. Use approved independent storage, external key custody, incident alert routing, a second site and tested application-level failover before clinical operation.

## Local standby exercise

Run `npm run failover` on the installed Docker host. This creates a new internal network, two disposable PostgreSQL 17 containers and temporary application processes from the release image. It never uses the installed patient database. No ports are published. It waits for a confirmed audit marker on a streaming replica before stopping the test primary. After promotion it checks the synthetic patient and migration counts and both an assigned chart and a denied cross-hospital request. See the [exercise results](failover.md). The script does not configure replication or failover for the running installation.

## Repeat the startup and load exercises

`node infrastructure/cold-start.mjs --rehearse` stops and starts all ten local containers, including PostgreSQL. It refuses a nonlocal context or pending publication and delivery jobs. Run only during a maintenance window. The [timings](cold-start.md) cover existing images and volumes. They exclude image downloads, model downloads and host boot.

`npm run bench` measures authenticated warm reads. `node tests/capacity.ts` uses four separate sessions with different scopes and changing date filters. See [warm reads](benchmark.md) and [mixed reads](mixed-load.md). The results describe this specific workstation. No production traffic capacity is inferred.
