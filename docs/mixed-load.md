# Mixed read test

2026-12-24T05:53:30.800Z. Four separate authenticated sessions for the synthetic organization administrator, one per hospital plus the network. Each client completed 40 sequential HTTP reads while the others ran. The report changes date ranges on every request. Its site scope was checked on every response. Includes transfer, JSON decoding and server audit writes.

|Route|Completed|Median ms|p95 ms|Maximum ms|
|---|---:|---:|---:|---:|
|me|40|32.8|49.6|78.3|
|staff|40|29.0|50.4|66.2|
|report|40|140.3|321.8|711.2|
|beds|40|37.9|53.1|92.7|

0 failed requests. The timed portion took 4.03 seconds. No WAN traffic, concurrent clinical writes, sustained throughput or availability target is represented. A four-session exercise cannot establish hospital capacity.
