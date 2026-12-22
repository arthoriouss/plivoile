# Project import queue

Select or drop 2–20 files (up to 100 MB combined). The existing per-format limits still apply when each item is opened. File references and progress live in memory. Parsing starts only for the current item. Cancelling invalidates pending results, though an in-flight parser may finish locally. Closing the queue does not remove saved copies.

Review each item separately. Check names against the original before confirming identities. If identical names could refer to different people, skip the document and use a separate project. Only saved mappings are reused. The vault is saved before the native destination prompt so a written copy can always be restored. Cancelling that prompt may retain reviewed mappings but never marks a file as exported. There is no batch destination or automatic MCP transfer.

## Scripted timing

Local Chromium run with three small synthetic TXT documents containing the same fictional email address. Start before setting the first file input. For each item open the review, export, confirm the download and return. Compare separate input selections with one multiple selection. Run in A/B/B/A order, reloading the application between runs.

| Path                | Times (ms) | Mean (ms) |
| ------------------- | ---------- | --------- |
| Separate selections | 735, 951   | 843       |
| Queue               | 1003, 935  | 969       |

This small sample measured 126 ms of extra scripted interaction on average. It excluded human reading, operating system file selection and native destination dialogs. It does not establish a human time saving. The queue reduces input selections from three to one while preserving three separate export decisions.
