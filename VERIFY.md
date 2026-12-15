# Verify an FV2 report

Every daily run writes a full private report (positions, orders, controls). Its file list and the SHA-256 hash of each file are
copied here, byte for byte, as `reports/<date>/REPORT_MANIFEST.json`. The public manifest of the day, `reports/<date>/MANIFEST.json`,
lists the hash of every public file published that day, including that copy, and `MANIFEST.json.ots` anchors it in a Bitcoin block
through OpenTimestamps.

1. Given a private report file, compute `sha256sum <file>` and find the value in `REPORT_MANIFEST.json`.
2. Compute `sha256sum reports/<date>/REPORT_MANIFEST.json` and find it in `reports/<date>/MANIFEST.json`.
3. Run `pip install opentimestamps-client` then `ots verify reports/<date>/MANIFEST.json.ots`, or drop both files on opentimestamps.org.

The proven time is the time of the Bitcoin block. `STAMPS.csv` lists the status of every proof; `late=True` marks a proof made after
the day it covers. Git history alone can be rewritten; the Bitcoin anchor cannot.
