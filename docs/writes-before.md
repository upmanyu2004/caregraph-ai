# Concurrent reads and chart writes

2026-12-24T05:53:06.291Z · Fresh synthetic database on Docker PostgreSQL, local API running in Node on the host. Five authenticated sessions, four reading and one writing, each scheduled once per second for 60 rounds. Timed duration 59.11 seconds. Includes HTTP transfer, JSON decoding and database audit writes.

|Route|Count|Median ms|p95 ms|Maximum ms|
|---|---:|---:|---:|---:|
|me|60|33.9|166.6|331.8|
|staff|60|29.2|164.7|326.0|
|report|60|1184.3|4040.0|4557.1|
|beds|60|31.9|114.7|181.8|
|observation|60|44.7|152.6|291.5|

All 300 timed operations completed. The hospital filter was checked on each report. All 60 distinct measurements were read back from the assigned chart. The disposable database is removed on exit. This run excludes a wide-area network, federation time, exchange and model load. It is a one-minute functional exercise at a modest request rate. It does not establish clinical capacity.
