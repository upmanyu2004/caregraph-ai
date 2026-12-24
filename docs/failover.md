# Local PostgreSQL promotion exercise

2026-12-24T05:39:22.007Z · Two disposable PostgreSQL 17 instances on an internal Docker network. No published ports or live volumes.

A fresh schema with 36 migrations and 1,000 synthetic patients streamed to a read-only standby. A clinician signed in and opened the assigned chart. Access to another hospital was denied. The standby replayed a subsequent audit marker before the primary was stopped.

Stopping the test primary and promoting the replica took 1.1 seconds. The marker, history count and patient count matched. A new application process signed in, read the assigned chart and rejected the same cross-site request within 5.0 seconds of shutdown initiation.

The exercise is a controlled switchover with confirmed replay. It excludes unplanned data loss, automatic routing, retained sessions, a second host, partner services and clinical traffic. The live installation remains single-host.
