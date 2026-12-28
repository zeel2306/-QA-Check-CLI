# Optional CLI report upload (Stage 4)

Local and CI scans continue to work without a SaaS account or configuration.
Upload is enabled **only** by `--upload` on a scan or the explicit `upload` command.
Use Node 22.19+ (supported by the CLI), or a supported newer Node release.

Set these environment variables in your shell or trusted CI secret manager:

- `QA_CHECK_API_URL`: the configured SaaS HTTPS origin, `/api/v1`, or `/api/v1/runs` URL.
- `QA_CHECK_PROJECT_ID`: an existing authorized project's UUID.
- `QA_CHECK_TOKEN`: a project-scoped token generated in that project's authenticated workspace.

No interactive CLI login is implemented. The CLI does not load `.env` files.
Never put a token in a URL, command argument, report, committed file or log.
Configuration alone never triggers upload. Server authorization derives the organization
and credential owner from the token; the CLI does not send user/organization ownership.

```sh
qa-check . --upload
qa-check upload reports/report.json
```

For explicit loopback development only, set the API URL to your local application's
HTTP origin and add `--allow-local-http` to either command. Only `localhost`,
`127.0.0.1` and `[::1]` are accepted for HTTP; HTTPS remains required elsewhere.
The flag alone does not enable upload. TLS verification is never disabled.
Redirects are refused, including redirects to another HTTPS URL.

## Local behavior and outcomes

- `--upload` runs after normal report generation and preserves scan results and exit status,
  including CI quality-gate failures. Upload failures are nonfatal to scanning.
- `--no-json` skips scan upload with a warning. It never forces JSON generation or sends
  a stale report. An interrupted scan is not uploaded.
- `qa-check upload <report.json>` performs no scan and returns exit status 1 on upload failure.
- HTTP 202 means **accepted and queued**, not processed. HTTP 200 means the identical
  upload already exists; the response's processing status is reported without polling.
- Authentication, authorization, missing project, validation, size, quota, conflict and
  service failures have distinct messages. Untrusted response text is never printed.
- Network/service failures and rate limiting receive at most three attempts (15-second
  request timeout each, 1- then 2-second delays). Quota and ordinary 4xx failures are not retried.

## Contract, privacy and limits

The uploader projects a version-2 `AuditReport` into
[Scan Upload Contract v1](../apps/web/contracts/scan-upload-v1.md), with explicit
`uploadContractVersion: 1`. It retains all nine scanner statuses, nullable/omitted scores,
coverage, quality-gate, score-evidence and completeness fields. It never fabricates
scores or converts incomplete scans into passed scans. The API independently validates
evidence relationships and may reject an inconsistent report with 422.

Only allowlisted fields are included. Runtime data, environment values, source/raw data,
stacks, local project root, ownership fields and rich suggestion patches are excluded.
Recognizable credentials, environment assignments and diagnostic source snippets are
redacted/omitted. Diagnostic URLs lose origin, query and fragment; issue files within
the project become repository-relative, and unsafe/outside-project file paths are omitted.
Unsafe structured routes and invalid field limits cause rejection rather than invented values.
Pattern redaction cannot guarantee detection of arbitrary unlabeled secrets: review reports
before sharing them. The uploader does not modify the original local report.

The full serialized UTF-8 envelope must be at most 2 MiB. Findings are never silently
truncated. Structural field/array limits also apply. Local input files are capped at 64 MiB.
HTML/PDF/screenshots are not uploaded.

## Retry identity and frozen metadata

Beside `report.json`, the CLI writes `.report.json.qa-check-upload.json` atomically
before sending. It contains a fresh UUID, the sanitized frozen envelope, endpoint/project,
and SHA-256 integrity digests, **never** the project token. Preserve it alongside the
original report in private CI artifacts if retries may happen in a later job.
Do not publish either file; sanitized findings can still contain private product details.

An explicit retry of unchanged report bytes to the same project/endpoint reuses the UUID
and exact payload, even after token rotation or a CLI version change. Each new `--upload`
scan gets a fresh UUID. Changed report bytes or a changed destination/project start a new
upload identity. The stored CLI version stays frozen on retry. Do not edit or delete retry
metadata to bypass a 409: investigate the conflict first. Keep retry artifacts for as long
as retries are required; deleting the sidecar loses its identity and can create a new run.

Preparation uses an exclusive `.lock`, restrictive POSIX file permissions and atomic
replacement; unsafe or corrupt sidecars fail closed. A crashed preparation may leave a
lock: inspect it and confirm no uploader is active before manually removing it. On Windows,
privacy also depends on the folder's existing ACLs. Sidecar checksums detect accidental
changes; they are not signatures against an attacker who can modify local files.

Exclude `*.qa-check-upload.json`, `*.qa-check-upload.json.lock` and
`*.qa-check-upload.json.*.tmp` from version control in projects using the uploader.
The CLI's static scanners ignore these generated artifacts, including custom output folders,
as well as `.qa-check-runtime.json` and `.qa-check-upload-runtime.json`.
Server canonical hashing remains unchanged: sorted object keys, ordered arrays, preserved
null/absence, SHA-256 with the v1 prefix. CLI body digests are only local integrity checks;
database idempotency, quota and ownership guarantees must be verified with real services.

## Optional Windows Credential Manager runtime profile

Instead of setting environment variables, Windows users may opt into a local, non-secret
`.qa-check-upload-runtime.json` profile paired with a Windows Credential Manager entry.
Keep this file out of version control and never place tokens inside it:

```json
{
  "provider": "windows-credential-manager",
  "apiUrl": "https://qa.example.test",
  "projectId": "00000000-0000-4000-8000-000000000000"
}
```

The matching Generic Credential target must follow the existing format
`QA-Check/Stage5C/CLI/Project/<projectId>` and store a JSON payload containing only
`apiOrigin`, `projectId`, and `token`:

```json
{
  "apiOrigin": "https://qa.example.test",
  "projectId": "00000000-0000-4000-8000-000000000000",
  "token": "qac_<43-char-project-token>"
}
```

Behavior and resolution:

- During `qa-check <project-path> --upload`, `.qa-check-upload-runtime.json` is resolved
  from the scanned project directory (`report.projectPath`).
- During standalone `qa-check upload <report.json>`, `.qa-check-upload-runtime.json` is
  resolved from the current working directory.
- When `.qa-check-upload-runtime.json` does not exist, the CLI falls back to
  `QA_CHECK_API_URL`, `QA_CHECK_PROJECT_ID`, and `QA_CHECK_TOKEN` environment variables.
- When `.qa-check-upload-runtime.json` exists, credentials are read in memory only
  (`process.env` is never modified). Malformed profiles, symlinks, hardlinks, files over
  4096 bytes, non-Windows platforms, missing credentials, or mismatched origin/project/token
  payloads fail closed with a safe `CONFIGURATION` error and **never** fall back to
  environment variables.

## Verification boundary

Stage 4 uses mocked HTTP and subprocess command tests plus compatibility tests against
the production parser. No live SaaS, database, private storage or worker was exercised.
A real authorized scan traversing API, PostgreSQL, storage, worker and dashboard remains
the later acceptance test. Queued upload acknowledgement never establishes completion.
