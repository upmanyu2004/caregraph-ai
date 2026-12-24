# Local read benchmark

Measured 2026-12-24T05:53:10.009Z with Node v26.13.1 against a loopback API, Docker PostgreSQL and synthetic fixtures. Two concurrent clients share a session. Five warmups then 40 full HTTP reads per route, including response transfer and audit insert. Percentiles use nearest rank. This small run excludes WAN, TLS, browser rendering, writes under contention and long-term saturation.

|Endpoint|p50 ms|p95 ms|Maximum ms|p95 below 500 ms|
|---|---:|---:|---:|---|
|me|20.5|36.5|49.4|Yes|
|staff?page=1|20.8|31.5|38.1|Yes|
|report?from=2026-11-25&to=2026-12-24|19.4|29.3|50.6|Yes|
|beds|25.8|29.7|31.3|Yes|
