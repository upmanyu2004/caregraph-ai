# Installed workspace checks

CareGraph 0.10.0 · 24 December 2026 at 05:57 UTC

All 32 accounts passed across 21 distinct roles. Chromium opened 115 workspace pages across these sessions. The check uses a fresh context, signs in through Dex, compares the returned account and role to the fixture, visits every workspace navigation entry or the patient portal, waits for loading, checks errors, signs out and confirms that the session is rejected.

The original sweep encountered errors during an API rate limit window. The test runner now checks the remaining request allowance before each fresh browser. Rows marked Repeat passed in a targeted repeat of the affected identities. No server limit was changed. For a new sweep run `npm run private:workspaces`. These checks cover page access and session behavior. See [workflow results](test-results.md) for the separate transaction checks.

|Account|Role|Pages opened|Result|
|---|---|---:|---|
|auditor|auditor|2|Pass|
|billing|billing|2|Pass|
|communitydesk|reception|4|Pass|
|coordinator|coordinator|1|Pass|
|director|director|8|Pass|
|doctor|doctor|6|Pass|
|emergency|emergency|1|Pass|
|engineer|engineer|4|Pass · Repeat|
|family|patient|1|Pass|
|heart|specialist|6|Pass|
|heartdesk|reception|4|Pass|
|heartstore|inventory|1|Pass|
|hospital|hospital|11|Pass · Repeat|
|hr|hr|2|Pass|
|insurance|insurance|1|Pass|
|inventory|inventory|1|Pass|
|laboratory|laboratory|1|Pass|
|manager|hospital|11|Pass|
|navigator|coordinator|1|Pass|
|nurse|nurse|1|Pass|
|organization|organization|10|Pass · Repeat|
|outreach|patient|1|Pass|
|patient|patient|1|Pass|
|pharmacy|pharmacy|1|Pass|
|platform|platform|8|Pass|
|primary|doctor|6|Pass|
|radiology|radiology|1|Pass|
|reception|reception|4|Pass|
|relief|nurse|1|Pass|
|secondlab|laboratory|1|Pass|
|specialist|specialist|6|Pass|
|surgeon|surgeon|6|Pass|
