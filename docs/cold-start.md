# Private cold start rehearsal

Measured 2026-12-24T04:57:14.140Z on Docker Desktop. All ten long-running containers stopped before the first start command. Images, database files, the verified model volume and operating system caches were retained. This does not time downloads or a host reboot.

|First successful observation|Seconds from first start command|
|---|---:|
|database|16.22|
|archive|16.22|
|identity|16.22|
|model|19.28|
|exchange|97.70|
|worker|97.70|
|complete|97.70|

Shutdown took 7.8 seconds. The API reported pending dependencies before full readiness. Observations are upper bounds because polling begins after container start commands return. The model check includes inference on fictional headings. Exchange requires a valid R4 search response. The worker checks SMTP and R4 separately.

After readiness the first Dex browser login, scoped chart, real Qwen response, visible citations and logout took 11.5 seconds. Hospital, patient, federation and schema counts matched. The private API rejected direct fixture login, invitation redemption and local training SMART authorization.
