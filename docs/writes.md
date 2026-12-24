# Concurrent reads and chart writes

2026-12-24T05:57:42.446Z · Fresh synthetic database on Docker PostgreSQL, local API running in Node on the host. Five authenticated sessions, four reading and one writing, each scheduled once per second for 60 rounds. Timed duration 59.11 seconds. Includes HTTP transfer, JSON decoding and database audit writes.

|Route|Count|Median ms|p95 ms|Maximum ms|
|---|---:|---:|---:|---:|
|me|60|34.4|59.7|72.9|
|staff|60|33.1|53.5|68.0|
|report|60|86.1|179.5|213.8|
|beds|60|35.4|64.4|69.4|
|observation|60|39.8|52.5|68.6|

All 300 timed operations completed. The hospital filter was checked on each report. All 60 distinct measurements were read back from the assigned chart. The disposable database is removed on exit. This run excludes a wide-area network, federation time, exchange and model load. It is a one-minute functional exercise at a modest request rate. It does not establish clinical capacity.
