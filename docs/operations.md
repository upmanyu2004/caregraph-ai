# Operations runbook

Use the [private profile instructions](private-services.md) for the installed deployment. The examples below describe the smaller development profile. Use the full overlay list for the private profile so Docker retains the service settings. See [managed deployment](external.md) for the separate provider template.

For scheduled and coordinated backups, restoration, readiness, local alert rules and shutdown tests use [Private operations and recovery](resilience.md).

## Local deployment
Refer to the root README for installation. The Compose project is caregraph. The db service is stateful. The init service runs migrations with the owner role and seeds once. The API receives the restricted app password and the worker has a dedicated database identity. Never add an exposed port to HAPI. Its private network has no required external dependencies.

The workstation can reuse the built dependency image with a local-source overlay. It mounts the checked-out API, worker, packages, SQL scripts and built web files read-only. Run npm run build first when changing the web app. The following form uses the cached image. Build the base image first if absent.

```sh
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml -f infrastructure/local-sources.yaml up -d --no-build
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml ps
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml logs --tail 30 worker
```

After changing TypeScript in a mounted service, restart it. For a source-only release build fresh images using the README. The optional test helper for Chrome is only used by local development. Set CHECK_DELIVERY=true before the clinical browser test when the publisher and HAPI are running.

To stop the minimal deployment without deleting the database volume use the following command. For the installed deployment use the complete [private service list](private-services.md).

```sh
docker compose -f compose.yaml -f infrastructure/app.yaml -f infrastructure/fhir.yaml down
```

Do not use the volume-deletion option on a database you need to keep. Only the minimal HAPI overlay loses its in-memory projection on restart. The private overlay uses a named volume. Never treat this cache as a backup.

## Migration, backup and restore
1. Confirm database owner, release digest and migration checksums. Read the SQL in order. Never edit an applied file. Changes are forward migrations in a transaction protected by an advisory lock. The first install creates cluster-level roles and assumes a dedicated cluster.
2. Before an upgrade quiesce all writers. Create a restricted archive in the database container, then copy it to an encrypted backup location. Do not commit the archive. For this example run from a private backup directory and replace the destination with the approved location.

```sh
docker exec caregraph-db-1 pg_dump -U caregraph_owner -Fc -d caregraph -f /tmp/caregraph.dump
docker cp caregraph-db-1:/tmp/caregraph.dump ./caregraph.dump
docker exec caregraph-db-1 pg_restore -l /tmp/caregraph.dump
```

3. Restore first into an isolated empty database with pre-created caregraph_owner, caregraph_app and caregraph_worker roles. Use a fresh name and never overwrite the live database. An example within the existing synthetic cluster follows.

```sh
docker exec caregraph-db-1 createdb -U caregraph_owner cg_restore_review
docker exec caregraph-db-1 pg_restore -U caregraph_owner --exit-on-error -d cg_restore_review /tmp/caregraph.dump
docker exec caregraph-db-1 psql -U caregraph_owner -d cg_restore_review -c "select count(*) from patient"
```

4. Compare schema history, counts, ledger totals, tenant isolation, document revisions and outbox positions with the source. Revoke restored sessions and rotate secrets before switching. Reconcile any unsent or already published records before enabling the publisher. Retain the original volume until reviewed.
5. On release failure stop writes and retain logs with access controls. Revert the app only if the schema is backward compatible. Otherwise restore the previous backup into a new instance and reconcile post-backup activity with accountable owners. Do not discard payment or clinical history. Repeat smoke and denial checks before reopening.

## Incident response

- If access crosses a boundary, isolate the affected service, disable the account, revoke sessions and preserve audit records. Record scope, time and affected resources without copying medical data into informal channels. Engage the responsible security and privacy leads to assess notification duties.
- For suspected clinical inconsistency, suspend the affected workflow, refer decisions to responsible clinicians, preserve both revisions, trace source IDs and correct via an authorized amendment.
- For a stuck publisher, check private HAPI readiness, worker events, site grants, response status and the publication queue. Resolve mapping or transport errors before replay. A manual dead-letter release requires a reviewed operational change. Never retry blindly against an external endpoint.
- If payments or stock disagree, stop further affected transitions, compare invoice and payment or move rows, and obtain approval for corrective entries. Never edit posted history to hide a discrepancy.
- For performance degradation, first check Docker memory, queue depth, query timings, connection saturation and application health. Separate cold HAPI startup from steady-state API measurement.

## Reproducible restore check

Run `npm run recovery` against the local synthetic deployment. The command starts a PostgreSQL 17 container with a unique name, temporary storage and new credentials. It runs migration and seed twice, then streams a custom-format dump from a consistent read-only snapshot into a different, empty database inside that disposable cluster. It compares table counts, checksums and payment totals, clears restored sessions and checks row visibility without a user. Only the generated temporary container is stopped. The [report](recovery.md) contains no credential or patient records. It uses authenticated encrypted temporary files and assumes the Compose database matches the local environment.

## Monitoring and HTTPS

The health endpoint checks the database. As Integration Engineer, open Service metrics and refresh to inspect per-route latency, traffic, slow requests, denials, errors and database pool use. Only authenticated requests with a selected authorized hospital contribute to this view. Counters reset at process restart. Route templates omit patient identifiers and query strings. Investigate failures with the protected audit trail, inbound queue and FHIR delivery state. Worker logs contain job IDs and outcomes. The private profile runs a separate authenticated Prometheus scrape and scheduled local database snapshots. Centralized alert routing, managed secrets, off-site service backups and site failover remain open.

Local Compose uses loopback HTTP. To enable direct HTTPS on the Node service, set APP_ORIGIN to the exact secure origin, set TLS_CERT_FILE and TLS_KEY_FILE to the certificate chain and matching private key paths outside the repository, then start the host service. Configure the client trust store for the issuer. The service requires both files and an HTTPS origin, sets a TLS 1.2 minimum and sends a secure session cookie. The transport test generates a temporary certificate and verifies trust, cookie policy and HSTS on an isolated HTTP listener over TLS. A reverse proxy deployment must terminate HTTPS, preserve Origin and restrict direct backend access. The standard Compose health probe assumes HTTP inside the container.

Keep the PostgreSQL data volume and archives on separately protected encrypted storage. Host encryption is an infrastructure requirement. This build cannot attest to volume encryption. Restrict host access to the demo before setting up data. Do not put private keys in the build context.
