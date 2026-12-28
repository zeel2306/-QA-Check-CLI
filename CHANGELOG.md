# Changelog

## 2.1.0 — Prepared, unreleased

### Added

- Explicit opt-in SaaS report upload via `qa-check . --upload` and standalone
  `qa-check upload <report.json>` command.
- `--allow-local-http` flag permitting loopback HTTP (`localhost`, `127.0.0.1`,
  `[::1]`) uploads for local development only; HTTPS remains required elsewhere.
- Scan Upload Contract v1 report projection (`src/saas/contract.ts`) with strict
  field allowlisting, credential/source redaction, all nine scanner statuses,
  2 MiB UTF-8 payload cap, and no silent truncation.
- Atomic frozen retry sidecar metadata (`.report.json.qa-check-upload.json`)
  with exclusive locking, SHA-256 digests, and bounded retries (up to 3 attempts)
  for transient network/rate-limit/5xx errors without retrying quota or ordinary 4xx errors.
- Optional Windows Credential Manager runtime profile support
  (`.qa-check-upload-runtime.json`) keeping the existing
  `QA-Check/Stage5C/CLI/Project/<projectId>` target format, returning credentials
  in memory only, rejecting non-Windows platforms and invalid payloads, and
  failing closed without falling back to `process.env`.
- Project-directory resolution for `.qa-check-upload-runtime.json` during scan
  uploads (`finishScanUpload` passes `report.projectPath`; standalone
  `qa-check upload` resolves from the current working directory).
- Static source scanner exclusions for `*.qa-check-upload.json*`,
  `.qa-check-runtime.json`, and `.qa-check-upload-runtime.json`.
- Expanded CLI unit and subprocess tests for runtime profile validation,
  mocked Windows Credential Manager execution, invalid upload arguments/flags,
  `--help`, `--allow-local-http`, and project-directory resolution.

### Compatibility

- Uploading is always opt-in; tokens or configuration alone never trigger upload.
- `--upload` preserves existing scan results and exit codes (including CI failure
  codes and interrupted scans) and skips when `--no-json` is set.
- `qa-check upload <report.json>` performs no scan and exits with code `1` on
  configuration, validation, transport, authentication, or service errors.
- Node.js `>=22.19` remains required.

## 2.0.0 — Published on npm

### Breaking

- Require Node.js >=22.19. Node 20 and earlier Node 22 releases are unsupported.
- Move from Lighthouse 12.8.2 to 13.5.0. Upstream scoring and audit identifiers can
  differ; review baselines before accepting comparisons across engine versions.

### Security

- Replace fast-glob/micromatch/braces with tinyglobby while preserving source
  discovery behavior and surfacing filesystem permission failures.
- Remove the vulnerable extract-zip/basic-ftp/proxy dependency cohort through the
  Lighthouse browser-management upgrade and update its telemetry dependency tree.
- Preserve independent production audits of the source lockfile and the installed
  tarball consumer. High/critical findings or incomplete audit evidence block release.

### Compatibility and reliability

- Reject unsupported Node runtimes before loading the application, including
  `--version` and `--help`; print an actionable compatibility message.
- Preserve server-response TTFB semantics with Lighthouse 13 insight extraction
  and legacy fallback. Add separate navigationTTFB, metric provenance and engine
  version evidence; missing metrics remain unavailable.
- Retain owned Chrome/worker cleanup, route-specific diagnostics, incomplete-audit
  failures, full scanner coverage and regression gates.
- Validate installed tarballs on Windows, Ubuntu and macOS using supported Node
  versions, with explicit negative Node 20 tests.
- Validate Lab 13 deterministic fixture scores separately from variable Lighthouse
  performance contributions, while retaining performance budgets and real reports.

### Release preparation

- Set the proposed package and root lockfile versions to 2.0.0.
- Generate Node 22.19.0 workflows with `qa-check init`, preserving existing files.
- Build with `prepack` to prevent missing or stale compiled output in normal packs.
- Include the MIT license text and document the Node 20 migration.

Verified published on npm (`latest`: `2.0.0`) prior to preparing `2.1.0`. Historical lab
documents retain the versions and audit results measured at their original dates.
