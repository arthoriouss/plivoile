# Installed Windows hybrid benchmark

## Scope and reproduction

Use a verified Windows x64 install and the matching checkout. Prepare Node and Cargo dependencies, build the frontend and compile release tests before disconnecting. Obtain the expected engine manifest SHA-256 from the trusted release build. Computing the digest from the installation alone checks consistency without proving origin. Keep the workstation offline for the acceptance run.

From PowerShell in a clean checkout, run `.\scripts\benchmark-installed.ps1 -ManifestSha256 $trustedDigest`. Pass `-Engine` for a non-default installation. Record the OS, hardware, concurrent workload, build, model, number of passes and connectivity controls. Repeat on clean Windows and an 8 GB workstation with Office, mail and accounting software open.

The explicitly ignored Windows test uses the release-mode Rust worker host, manifest verification, restricted environment, packaged interpreter and installed model. It only reads the checked-in fictional corpus. Two identical warm-up requests per process leave 126 requests in the worker budget. The TypeScript comparison applies the desktop rules and candidate merge on the same holdout in both modes. It checks the corpus digest, reply count and candidate boundaries. The script removes its temporary synthetic response metadata after the run. Only aggregates belong in reports.

## Development workstation, December 21, 2026

Windows 10 Home x64, Core i9-11900K, 64 GB nominal RAM, eight engine threads. Installed 0.4.10 with GLiNER ONNX FP16 and French business rules. Graph SHA-256 `090bb416d8f99cf60ec89ea2bfd8905d0471739692e7fec47b086482cee8582b`. The local manifest was checked for consistency. No independent release attestation or network isolation was established. Other development tasks ran concurrently.

All three runs used the same checkout and holdouts. The second added a corpus digest check. The third ran the PowerShell wrapper end to end. All gave identical aggregate detection results. The 248 cases include 217 positives and 31 negatives. Variants remain in the holdout and are not independent documents.

| Metric                          |           Rules | Installed hybrid |
| ------------------------------- | --------------: | ---------------: |
| Covered occurrences             | 392/503 (77.9%) |  454/503 (90.3%) |
| Exact boundaries                |         390/503 |          443/503 |
| Exact boundaries and category   |         387/503 |          435/503 |
| Complete positive cases         |         141/217 |          181/217 |
| Non-overlapping false positives |               8 |                8 |
| Person coverage                 |          49/115 |           98/115 |
| Address coverage                |           30/39 |            31/39 |
| NIR coverage                    |             8/8 |              8/8 |
| Employee ID coverage            |           22/22 |            22/22 |
| Reference coverage              |           88/88 |            88/88 |

Reference coverage stayed level while exact boundaries fell from 88 to 86. Inspect those boundaries before changing recognizers. Detection alone still missed at least one annotation in 36 positive cases. Suggestions, human decisions, visual inspection and saved copies are outside this comparison.

| Run | Cold worker ms | Warm request ms | Short mean ms (216) | Long mean ms (32) | Max worker working set MiB |
| --- | -------------- | --------------- | ------------------: | ----------------: | -------------------------: |
| 1   | 19679 / 5531   | 102.5 / 101.1   |               137.4 |            3061.9 |                       1181 |
| 2   | 5617 / 4776    | 187.6 / 116.7   |               138.2 |            2766.5 |                       1181 |
| 3   | 4477 / 4894    | 101.2 / 97.9    |               126.7 |            2656.6 |                       1181 |

Cold time includes manifest verification, a fresh process, model load and first analysis. The OS file cache was not cleared. Warm time repeats the same request immediately. Long means the long-context suite. Request timings include host IPC and response validation, excluding the TypeScript merge and UI. Windows reports each worker's lifetime peak working set via `K32GetProcessMemoryInfo`. This excludes WebView, other application processes and unrelated software.

## Decision and remaining checks

Retain the hybrid path for fictional-data trials on this workstation. Investigate the 19.7 s first start. Do not waive the 8 GB or clean-machine gate based on this run. Record whether memory pressure, cold startup or cancellation blocks normal work there. Escalate resource work before broader rollout if it does.

Rust tests exercise missing or invalid engine folders and cancellation. Playwright simulates cancellation, partial analysis and an absent engine. Repeat those checks in the installed UI on both target machines, confirming that incomplete results require explicit review and that no stale worker survives cancellation. Keep [#135](https://github.com/arthoriouss/plivoile/issues/135) open for that evidence.

## Lot 6 follow-up, December 21, 2026

The previous command combined Vitest's `--dir src` with a project include rooted at `src`. That combination found no tests. The wrapper now runs the target from the project root and includes the optional readback suite when available. Run with the same verified release digest as above.

One completed pass on the same 64 GB development workstation used installed 0.4.10 with the manifest digest checked against the installed executable. This local consistency check is not independent release attestation. The desktop rules and merge logic were from commit `1b34a65`. Other development checks ran concurrently. Cargo operated offline, without measured OS-level network isolation.

| Requests     | Count | Mean ms | Median ms | p95 ms |
| ------------ | ----: | ------: | --------: | -----: |
| Short        |   216 |   130.1 |     119.5 |  185.3 |
| Long context |    32 |  2759.4 |    2742.0 | 3155.8 |

The median averages the two central observations for even counts. The p95 uses nearest rank. Cold starts took 5329 and 4839 ms, warm requests took 160.0 and 99.6 ms. Peak worker working set was 1,238,401,024 bytes (about 1181 MiB). These figures exclude the UI and document rendering. Long-context cases are synthetic text requests, not a timing guarantee for long Office documents or scans.

Coverage remained 392/503 for rules and 454/503 for live hybrid. Exact boundaries were 390 and 443, correct boundaries and categories 387 and 435, complete positive cases 141/217 and 181/217. Both had eight non-overlapping false positives. Person coverage rose from 49/115 to 98/115 and address coverage from 30/39 to 31/39. Both covered all eight NIRs, 22 employee IDs and 88 references. Two hybrid reference boundaries remained inexact.

Do not infer readiness on a clean or memory-constrained workstation. Repeat the same measurement on target hardware under normal office load and verify cancellation and recovery before deciding whether startup or memory blocks rollout.

## Reusing the verification buffer

On the same Windows machine (64 GB RAM), the release-mode staged engine test
ran three times per revision, baseline first. It used the local 0.4.10
installation with its manifest digest checked against the installed executable.
Each run checks the inventory, then measures a first analysis including worker
startup and its own verification, then a second request. Do not add the first
two columns. Times are milliseconds.

| Revision      | Inventory verification | First analysis   | Second analysis |
| ------------- | ---------------------- | ---------------- | --------------- |
| Baseline      | 1121, 1252, 1306       | 4710, 4825, 4680 | 93, 97, 97      |
| Shared buffer | 933, 778, 733          | 4501, 4211, 4137 | 84, 107, 83     |

Median inventory time fell from 1252 to 778 ms and median first analysis
from 4710 to 4211 ms. The latter still exceeds three seconds. Filesystem
caching and run order were uncontrolled. These small samples cannot establish
a general speedup or validate the 8 GB target. The change retains all checks
and reuses a single 1 MiB allocation within each verification.
