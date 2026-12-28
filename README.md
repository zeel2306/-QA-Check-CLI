# 🚀 QA Check CLI

<p align="center">

A powerful **framework-aware Quality Assurance CLI** that automatically audits modern web projects for **code quality, SEO, accessibility, performance, responsiveness, broken links, images, console errors, network issues, and more.**

Detect the framework → Select the correct QA pipeline → Generate a beautiful report.

</p>

---

## 📌 Project Status

QA Check CLI is actively being developed as a framework-aware testing and QA
reporting tool for modern web projects.

**QA Check CLI v2.0.0 is publicly released** and published on
[npm](https://www.npmjs.com/package/qa-check-cli/v/2.0.0). See the
[GitHub Release v2.0.0](https://github.com/zeel2306/-QA-Check-CLI/releases/tag/v2.0.0)
for release notes. Version **2.1.0** is prepared in this repository (unreleased)
with explicit opt-in report upload support.

### Breaking change: Node.js 20 is no longer supported

Version 2.0.0 requires **Node.js >=22.19.0**. Node 20 and Node 22 versions earlier
than 22.19.0 are rejected before application initialization. Node 22.19.0+ and Node
24 have been validated on Windows, Ubuntu and macOS for the Lighthouse migration.

Upgrade your local runtime and CI runners before upgrading QA Check CLI. For
GitHub Actions, use `actions/setup-node` with `node-version: '22.19.0'` or a
validated Node 24 version. `npm install --engine-strict` also rejects an
unsupported runtime at installation time. Users who must retain Node 20 should
not upgrade to v2; the older dependency tree had known security findings, so
remaining on it is not a security remediation.

Version 2.0.0 migrates to **Lighthouse 13.5**, replaces the vulnerable
glob dependency chain with `tinyglobby`, and removes vulnerable browser-management
and telemetry dependency paths through the Lighthouse upgrade. Audit results are
time-specific: consult [the release-readiness record](docs/v2-release-readiness.md)
for historical source and packed-consumer results from release preparation.
No audit findings are suppressed and the release security gate remains strict.

Lighthouse category scores can change across engine versions. Review a new
baseline before adopting it; do not compare changed scoring models as identical.
Existing server-response `TTFB` semantics are preserved; `navigationTTFB`, metric
provenance and Lighthouse version are available as additional report evidence.

Release history: [CHANGELOG.md](CHANGELOG.md).

The reporting workflow includes:

- Professional dark HTML dashboard
- HTML, JSON, Markdown, and PDF report generation
- Screenshot gallery
- Fix suggestions for common issues
- Code quality insights for maintainability, repeated code, debug statements, and component structure
- Baseline comparison
- Historical quality tracking
- Route include / exclude controls
- GitHub Actions support
- Pull request summary comments
- CI profiles for report-only, normal CI, and strict CI modes
- GitHub Sponsors support

If you only want reports and do not want QA checks to block CI, use:

```bash
qa-check . --profile report
```

---

## ✨ Features

- 🔍 Automatic framework detection
- ⚡ Framework-specific QA pipelines
- 🏗 Build validation
- 📝 ESLint validation
- 📘 TypeScript validation
- 🧠 Code quality insights
- 🧩 Component and screen structure signals
- 📱 Responsive design testing
- ♿ Accessibility audit (axe-core)
- 🌐 SEO audit
- 🚀 Lighthouse audit
- 🔗 Broken link detection
- 🖼 Broken image detection
- 🐞 Console error detection
- 🌍 Network request validation
- 📄 Beautiful HTML dashboard report
- 📊 JSON report
- 📝 Markdown summary report
- 🧾 PDF report
- 💡 Practical fix suggestions
- 📈 Baseline comparison
- 🧭 Route include / exclude controls
- 🔎 Search and filtering in the report
- 📊 Dashboard charts and analytics
- 🛠 Project setup with `qa-check init`
- 🧪 CI profiles: report, ci, strict
- ☁ GitHub Actions workflow
- 💬 GitHub Pull Request summary comments
- 🎯 Overall Quality Score
- 📸 Responsive screenshots

---

## ✅ What QA Check CLI Does

QA Check CLI helps developers and teams run practical website quality checks
from the terminal and CI/CD pipelines.

| Area | What it checks |
| --- | --- |
| Code Quality | Build, ESLint, TypeScript, maintainability, repeated code, debug statements |
| Structure | Large files, reusable component signals, screen and route flow signals |
| SEO | Title, description, canonical, Open Graph, Twitter card, structured data |
| Accessibility | axe-core violations, landmarks, contrast, buttons, image alt text |
| Performance | Navigation timing, slow pages, Lighthouse performance signals |
| Responsive UI | Viewport overflow, clipped text, oversized images, screenshots |
| Network | Broken links, broken images, failed requests, slow requests, HTTP errors |
| Console | Browser console errors and JavaScript exceptions |
| Reports | HTML dashboard, JSON, Markdown, PDF, screenshots, history |
| CI/CD | GitHub Actions, PR comments, artifacts, configurable failure rules |

## 🆕 Latest Highlights

- `qa-check init` creates config and GitHub Actions workflow
- `--profile report`, `--profile ci`, and `--profile strict`
- `--route`, `--ignore-route`, and `--max-routes`
- `reports/history/` stores compact historical run snapshots
- `report.md` gives a shareable Markdown summary
- Code Quality Insights reports maintainability and reusable component signals
- Pull requests can receive automatic QA Check summary comments
- Funding metadata and GitHub Sponsors support are included

---

## 💖 Support This Project

QA Check CLI is an open-source project built and maintained in public.

If this CLI saves you time, helps your team catch issues earlier, or improves
your CI/CD workflow, you can support development here:

```text
https://github.com/sponsors/zeel2306
```

Your support helps keep the project active and fund future work like better
framework checks, PR comments, historical reports, and developer tooling.

---

# 📸 Screenshots

## Dashboard


![Dashboard](https://raw.githubusercontent.com/zeel2306/-QA-Check-CLI/refs/heads/main/screenshots/dashboard.png)

---

## Audit Results

![Audit Results](https://raw.githubusercontent.com/zeel2306/-QA-Check-CLI/refs/heads/main/screenshots/cards.png)

---

## Screenshot Gallery

![Gallery](https://raw.githubusercontent.com/zeel2306/-QA-Check-CLI/refs/heads/main/screenshots/details.png)

---

# 📦 Installation

Install globally

```bash
npm install -g qa-check-cli
```

Verify installation

```bash
qa-check --version
```

If `qa-check` is not recognized on Windows, the CLI is not available on your
PATH yet. After the global installation above, check your PATH using the
commands below, or run it through `npx`:

```bash
npx qa-check-cli .
```

When developing this repository locally, build and link it before using the
global command:

```bash
npm run build
npm link
qa-check --version
```

To debug PATH issues on Windows:

```powershell
where qa-check
npm config get prefix
```

---

# 🚀 Usage

Show command help

```bash
qa-check --help
```

When you run a normal local scan, QA Check also prints a short list of useful
next commands, such as report-only mode, CI mode, strict mode, route-only runs,
and project setup.

Create a starter config and GitHub Actions workflow

```bash
qa-check init
```

Audit current project

```bash
qa-check .
```

Audit another project

```bash
qa-check "D:\Projects\Phoenix"
```

Laravel Example

```bash
qa-check "C:\xampp\htdocs\LaravelProject"
```

Compare with a previous report

```bash
qa-check . --baseline "reports\report.json"
```

By default, QA Check compares the current run with the previous
`reports/report.json` when it exists. Disable this with:

```bash
qa-check . --no-baseline
```

Use a QA profile

```bash
qa-check . --profile report
qa-check . --profile ci
qa-check . --profile strict
```

Profiles:

```text
report = generate reports and never fail because of QA results
ci     = fail on FAIL or ERROR checks
strict = fail on WARNING/FAIL/ERROR checks and require 80/100
```

Use `report` when QA Check is used as a testing and documentation tool.
Use `ci` when failed checks should block CI.
Use `strict` when warnings and low score should also block CI.

Control which routes are audited

```bash
qa-check . --route / --route /about
qa-check . --ignore-route /admin --ignore-route /api
qa-check . --max-routes 20
```

`--route` and `--ignore-route` can be repeated or passed as comma-separated
lists. Route controls apply to browser checks, screenshots, and Lighthouse.

Track report history

```bash
qa-check . --history
qa-check . --history-limit 50
qa-check . --no-history
```

History is enabled by default. QA Check stores compact snapshots in
`reports/history/` and shows recent score and issue trends in the HTML report.

### Optional Report Upload (prepared in v2.1.0)

Uploading is **always explicit and opt-in**. Setting tokens or configuration files
alone never triggers an upload.

Upload after a scan (nonfatal — never alters the scan result or exit code):

```bash
qa-check . --upload
```

Upload or retry a previously generated version-2 JSON report without re-scanning:

```bash
qa-check upload reports/report.json
```

Show upload command usage:

```bash
qa-check upload --help
```

Allow loopback HTTP (`localhost`, `127.0.0.1`, `[::1]`) for local development only
(HTTPS is required for all other origins; redirects are always refused):

```bash
qa-check . --upload --allow-local-http
qa-check upload reports/report.json --allow-local-http
```

#### Authentication configuration

Provide these environment variables in your shell or CI secret manager (the CLI
does not load `.env` files):

- `QA_CHECK_API_URL`: HTTPS API origin, `/api/v1`, or `/api/v1/runs` URL (no credentials, queries, or fragments).
- `QA_CHECK_PROJECT_ID`: authorized project UUID.
- `QA_CHECK_TOKEN`: project-scoped token (`qac_` prefix).

#### Optional Windows Credential Manager runtime profile

On Windows, you may alternatively create an ignored, non-secret
`.qa-check-upload-runtime.json` file (no tokens inside it):

```json
{
  "provider": "windows-credential-manager",
  "apiUrl": "https://qa.example.test",
  "projectId": "00000000-0000-4000-8000-000000000000"
}
```

Store the matching Generic Credential in Windows Credential Manager under target
`QA-Check/Stage5C/CLI/Project/<projectId>` with JSON containing `apiOrigin`,
`projectId`, and `token`:

```json
{
  "apiOrigin": "https://qa.example.test",
  "projectId": "00000000-0000-4000-8000-000000000000",
  "token": "qac_<43-char-project-token>"
}
```

Resolution rules:
- `qa-check <project-path> --upload` reads `.qa-check-upload-runtime.json` from the scanned project directory.
- `qa-check upload <report.json>` reads `.qa-check-upload-runtime.json` from the current working directory.
- If the file does not exist, the CLI uses `QA_CHECK_*` environment variables.
- If the file exists on a non-Windows platform, is malformed/unsafe (symlink, hardlink, >4096 bytes), or its vault entry is missing or invalid, upload fails closed without falling back to environment variables and without logging secret values.

#### Upload behavior, errors, and exit codes

- `qa-check . --upload`: runs after report generation, skips with a message when `--no-json` is set or if the scan was interrupted (exit code `130`), and preserves the scan's original exit code even if upload fails.
- `qa-check upload <report.json>`: exits `0` on HTTP `202` (accepted and queued) or HTTP `200` (identical upload already exists), and exits `1` on usage, configuration, transport, redirect, authentication (`401`), authorization (`403`), missing project (`404`), conflict (`409`), size (`413`), validation (`400`/`422`), quota (`429`), rate-limit, response, or network/service errors.
- Transient network, rate-limit, and `5xx` errors retry up to 3 attempts (15s timeout each, 1s then 2s backoff) using the frozen sidecar payload `.report.json.qa-check-upload.json` (which never stores tokens).
- Full details: [docs/saas-upload.md](docs/saas-upload.md).

---

# 📄 Generated Report

After the audit finishes

```
reports/

├── index.html
├── report.json
├── report.md
├── report.pdf
├── history/
└── screenshots/
```

Open

```
reports/index.html
```

to view the complete interactive dashboard.

---

# GitHub Actions

QA Check CLI includes a ready-to-use GitHub Actions workflow at:

```text
.github/workflows/qa-check.yml
```

The workflow runs on push, pull request, and manual workflow dispatch.

It uses Node.js 22.19.0 or newer, installs project dependencies, runs QA Check in CI mode,
generates HTML, JSON, PDF, and screenshot reports, then uploads them as
downloadable workflow artifacts.

On pull requests, the workflow also posts or updates a QA Check summary comment
with the overall score and PASS/WARNING/FAIL/SKIPPED counts.

Default command:

```bash
npx qa-check-cli . --ci --pdf --profile ci --output reports
```

Uploaded artifacts:

```text
reports/index.html
reports/report.json
reports/report.md
reports/report.pdf
reports/screenshots/
```

## CI Failure Rules

Recommended profiles:

```bash
--profile report
```

Use this when QA Check is only for testing and report generation.

```bash
--profile ci
```

Use this for normal CI. It fails on `FAIL` or `ERROR` checks.

```bash
--profile strict
```

Use this for stricter teams. It fails on `WARNING`, `FAIL`, `ERROR`, or score below `80/100`.

Fail only when a check has `FAIL` status:

```bash
--fail-on error
```

Fail when a check has `WARNING` or `FAIL` status:

```bash
--fail-on warning
```

Generate reports but never fail CI because of QA check status:

```bash
--fail-on none
```

Fail only when the overall score is below a minimum threshold:

```bash
--min-score 80
```

## Configuration

The workflow supports manual configuration through workflow dispatch:

- Node version
- QA profile: `report`, `ci`, or `strict`
- Fail threshold: `error`, `warning`, or `none`
- Minimum score
- Report output folder

Default values:

```yaml
node_version: '22.19.0'
profile: ci
fail_on: profile
min_score: profile
report_dir: reports
```

For push and pull request runs, edit the workflow `env` defaults in
`.github/workflows/qa-check.yml`:

```yaml
env:
  NODE_VERSION: '22.19.0'
  QA_PROFILE: ci
  FAIL_ON: profile
  MIN_SCORE: profile
  REPORT_DIR: reports
```

Use `QA_PROFILE: report` when QA Check should only generate reports.
Use `QA_PROFILE: ci` for normal CI failure behavior.
Use `QA_PROFILE: strict` for stricter PR gates.
Use `FAIL_ON: warning` when warnings should block a pull request.
Use `FAIL_ON: error` when only failed checks should block a pull request.
Use `FAIL_ON: none` when QA Check should only generate reports.
Use `MIN_SCORE: 80` when the workflow should fail below `80/100`.

## Project Config File

You can also configure QA Check from `qa-check.config.json`:

```json
{
  "profile": "report",
  "failOn": "none",
  "minScore": 0,
  "output": "reports",
  "markdown": true,
  "pdf": true,
  "baselineComparison": true,
  "history": true,
  "historyLimit": 30,
  "includeRoutes": [],
  "ignoreRoutes": ["/api", "/admin"],
  "maxRoutes": 50
}
```

CLI flags override values from the config file.

## Example 1: Run on Every Push

```yaml
on:
  push:
```

## Example 2: Run Only on Pull Requests

```yaml
on:
  pull_request:
```

## Example 3: Manual Execution

```yaml
on:
  workflow_dispatch:
```

The workflow writes a GitHub job summary with framework, pipeline, overall
score, and PASS/WARNING/FAIL/SKIPPED counts. If QA fails, reports are still
uploaded before the workflow exits with the QA Check CLI exit code.

---

# 📊 Sample Output

Illustrative sample only; this is not a measured v2.0.0 test result. Checks,
page counts, and scores vary by project, configuration, and available tooling.

```text
QA CHECK

Framework : Next.js

Pipeline : Next.js

Pages : 40

✔ Build
✔ ESLint
✔ TypeScript
✔ Responsive
✔ Accessibility
✔ SEO
✔ Lighthouse

Overall Score

92/100
```

---

# 🌍 Supported Frameworks

Framework detection selects the applicable pipeline. Framework-specific checks
depend on available tooling, installed dependencies, project scripts, and
configuration; detection does not guarantee that every listed check can run.
Browser-based checks also require a runnable web application.

### Frontend

- Next.js
- React
- Vue
- Angular
- Nuxt
- Astro
- Svelte
- SvelteKit
- Qwik
- Gatsby
- Remix
- SolidJS
- Vite

### Backend

- Laravel
- PHP
- Express
- NestJS
- Fastify
- Koa
- Hono
- Flask
- Django
- FastAPI
- Spring Boot
- ASP.NET

### CMS

- WordPress
- Drupal
- Joomla
- Magento
- Shopify
- Ghost

### Mobile

- React Native
- Flutter
- Swift
- SwiftUI
- Android
- Kotlin
- Expo

### Desktop

- Electron
- Tauri

---

# 🔍 QA Checks

## Code Quality

- Build Validation
- ESLint
- TypeScript

## UI & UX

- Responsive Design
- Accessibility
- Performance

## SEO

- Page Title
- Meta Description
- Canonical URL
- Open Graph
- Twitter Card
- Structured Data
- Duplicate Metadata

## Network

- Broken Links
- Broken Images
- Console Errors
- Failed Requests

## Lighthouse

- Performance
- Accessibility
- SEO
- Best Practices

---

# 📋 Requirements

- Node.js >=22.19.0 (Node 20 and earlier Node 22 versions are unsupported)
- Google Chrome (for Lighthouse)
- npm

Some framework-specific pipelines require their native tools.

Examples

- PHP / Composer (Laravel)
- Flutter SDK
- Android SDK
- .NET SDK
- Java (Spring Boot)

---

# 🔄 Updating

```bash
npm update -g qa-check-cli
```

---

# 🛣 Roadmap

### Current

- ✅ Framework Detection
- ✅ Framework Pipelines
- ✅ HTML Dashboard
- ✅ JSON Report
- ✅ Markdown Report
- ✅ PDF Report
- ✅ Screenshot Gallery
- ✅ Lighthouse
- ✅ Accessibility
- ✅ SEO
- ✅ Performance
- ✅ Responsive Testing
- ✅ Fix Suggestions
- ✅ Baseline Comparison
- ✅ Historical Reports
- ✅ Charts & Analytics
- ✅ Interactive Search
- ✅ Issue Filtering
- ✅ Dark Theme
- ✅ Route Controls
- ✅ Project Init Command
- ✅ GitHub Actions
- ✅ Pull Request Comments
- ✅ CI/CD Profiles

### Upcoming

- 📑 Excel Export
- 🧪 More framework-specific checks
- 🧠 More intelligent fix suggestions
- 📦 Release automation

---

# 🤝 Contributing

Contributions are welcome.

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Open a Pull Request

---

# 🐞 Report Issues

Found a bug?

Please create a GitHub Issue with:

- Framework
- OS
- Node Version
- Error Log
- Generated Report

---

# 📄 License

MIT License

---

# 👨‍💻 Author

**Zeel Patel**

QA Check CLI is an open-source project focused on making Quality Assurance faster, smarter, and framework-aware.
