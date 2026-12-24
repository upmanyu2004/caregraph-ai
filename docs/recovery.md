# Restore rehearsal

The scheduled service archive caregraph-2026-12-24T05-37-36.751Z.cgd was separately decrypted and restored. Its 36 migration checksums matched the corresponding release history. Hospital and patient fixture checks and a restricted-role denial passed.

Completed 2026-12-24T05:51:41.847Z on a disposable PostgreSQL 17 container in 24 seconds, including clean installation.

Two migration and seed passes succeeded on a new cluster. The first migration used credential files. The fresh network contained 1000 synthetic patients and 3 hospitals.
A consistent snapshot was exported from the local demonstration database. A 1012975 byte custom-format pg_dump archive passed an authenticated encryption round trip, rejected an unrelated key and was restored as a verified stream into a separate database in the temporary cluster. All 72 public table counts, 36 migration checksums and per-site payment totals matched. The restored session table was cleared before checking unscoped access with the restricted application role. Hospital, patient, clinical resource, audit and emergency records returned zero rows.

This rehearsal checks a local restore and access controls. It does not measure high availability, off-site retention, recovery of a running publisher or application-level reconciliation with other systems. Rerun with npm run recovery against a synthetic demo only.
