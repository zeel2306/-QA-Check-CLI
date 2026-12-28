import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readUploadRuntime } from "../saas/runtime.js";
import { windowsCredentialReader } from "../runtime/windows-vault.js";
import { readUploadConfiguration, uploadReportFile } from "../saas/upload.js";
import { finishScanUpload } from "../saas/cli.js";
import { isProjectSourceFile } from "../utils/sourcePolicy.js";
import type { AuditReport } from "../types/result.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const syntheticProjectId = "123e4567-e89b-42d3-a456-426614174000";
const syntheticToken = "qac_" + "a".repeat(43);
const syntheticOrigin = "https://qa.example.test";
const syntheticReport = (projectPath: string): AuditReport => ({
  version: 2,
  projectPath,
  framework: "React",
  pipeline: "React",
  checksExecuted: ["Build"],
  checksSkipped: [],
  startedAt: "2026-11-01T10:00:00.000Z",
  finishedAt: "2026-11-01T10:01:00.000Z",
  duration: 60000,
  overallScore: 90,
  routes: ["/"],
  results: [{ name: "Build", status: "PASS", score: 90, duration: 100, issues: [] }],
});

async function withTempDir(run: (dir: string) => Promise<void>): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "qa-upload-runtime-"));
  try {
    await run(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("readUploadRuntime validates explicit configuration and keeps process.env unchanged", async () => {
  const before = { ...process.env };
  let capturedTarget = "";
  const resolved = await readUploadRuntime({
    platform: "win32",
    read: async () =>
      JSON.stringify({
        provider: "windows-credential-manager",
        apiUrl: `${syntheticOrigin}/api/v1/runs`,
        projectId: syntheticProjectId,
      }),
    readVault: async (target) => {
      capturedTarget = target;
      return {
        apiOrigin: syntheticOrigin,
        projectId: syntheticProjectId,
        token: syntheticToken,
      };
    },
  });

  assert.equal(capturedTarget, `QA-Check/Stage5C/CLI/Project/${syntheticProjectId}`);
  assert.deepEqual(resolved, {
    QA_CHECK_API_URL: `${syntheticOrigin}/api/v1/runs`,
    QA_CHECK_PROJECT_ID: syntheticProjectId,
    QA_CHECK_TOKEN: syntheticToken,
  });
  assert.equal(readUploadConfiguration(resolved!).endpoint, `${syntheticOrigin}/api/v1/runs`);
  assert.deepEqual({ ...process.env }, before);
});

test("readUploadRuntime returns undefined when runtime configuration file is missing", async () => {
  await withTempDir(async (dir) => {
    const resolved = await readUploadRuntime({ projectDir: dir });
    assert.equal(resolved, undefined);
  });
});

test("readUploadRuntime rejects invalid JSON, malformed profiles, and unsafe files", async () => {
  const badProfiles = [
    "{not-json",
    "null",
    "[]",
    JSON.stringify({ provider: "other", apiUrl: syntheticOrigin, projectId: syntheticProjectId }),
    JSON.stringify({ provider: "windows-credential-manager", apiUrl: syntheticOrigin }),
    JSON.stringify({
      provider: "windows-credential-manager",
      apiUrl: syntheticOrigin,
      projectId: syntheticProjectId,
      extra: true,
    }),
    JSON.stringify({
      provider: "windows-credential-manager",
      apiUrl: "http://example.test",
      projectId: syntheticProjectId,
    }),
    JSON.stringify({
      provider: "windows-credential-manager",
      apiUrl: "https://user:pass@qa.example.test",
      projectId: syntheticProjectId,
    }),
    JSON.stringify({
      provider: "windows-credential-manager",
      apiUrl: `${syntheticOrigin}/?q=1`,
      projectId: syntheticProjectId,
    }),
    JSON.stringify({
      provider: "windows-credential-manager",
      apiUrl: `${syntheticOrigin}/unexpected`,
      projectId: syntheticProjectId,
    }),
  ];

  for (const content of badProfiles) {
    await assert.rejects(
      readUploadRuntime({
        platform: "win32",
        read: async () => content,
        readVault: async () => ({
          apiOrigin: syntheticOrigin,
          projectId: syntheticProjectId,
          token: syntheticToken,
        }),
      }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /Secure upload configuration is unavailable/);
        assert.ok(!error.message.includes(syntheticToken));
        return true;
      },
    );
  }

  await withTempDir(async (dir) => {
    const oversized = path.join(dir, ".qa-check-upload-runtime.json");
    await fs.writeFile(oversized, " ".repeat(4097));
    await assert.rejects(
      readUploadRuntime({ projectDir: dir, platform: "win32" }),
      /Secure upload configuration is unavailable/,
    );
  });
});

test("invalid project ID is rejected by readUploadRuntime and readUploadConfiguration", async () => {
  for (const badProjectId of ["", "not-a-uuid", "12345", "123e4567-e89b-02d3-a456-426614174000"]) {
    await assert.rejects(
      readUploadRuntime({
        platform: "win32",
        read: async () =>
          JSON.stringify({
            provider: "windows-credential-manager",
            apiUrl: syntheticOrigin,
            projectId: badProjectId,
          }),
        readVault: async () => ({
          apiOrigin: syntheticOrigin,
          projectId: badProjectId,
          token: syntheticToken,
        }),
      }),
      /Secure upload configuration is unavailable/,
    );

    assert.throws(
      () =>
        readUploadConfiguration({
          QA_CHECK_API_URL: syntheticOrigin,
          QA_CHECK_PROJECT_ID: badProjectId,
          QA_CHECK_TOKEN: syntheticToken,
        }),
      /QA_CHECK_PROJECT_ID/,
    );
  }
});

test("windowsCredentialReader validates credential target strictly before execution", () => {
  const invalidTargets = [
    "",
    "QA-Check/Other/Project/123",
    "QA-Check/Stage5C/bad\";write-host",
    "QA-Check/Stage5C/has space",
    "QA-Check/Stage5C/../../secret",
  ];
  for (const target of invalidTargets) {
    assert.throws(() => windowsCredentialReader(target), /Credential source unavailable/);
  }
});

test("windowsCredentialReader invokes PowerShell safely with mocked executor and parses payload", async () => {
  if (process.platform !== "win32") {
    return;
  }
  const target = `QA-Check/Stage5C/CLI/Project/${syntheticProjectId}`;
  let capturedFile = "";
  let capturedArgs: string[] = [];
  let capturedOptions: Record<string, unknown> = {};

  const reader = windowsCredentialReader(target, (async (
    file: string,
    args: readonly string[],
    options: Record<string, unknown>,
  ) => {
    capturedFile = file;
    capturedArgs = [...args];
    capturedOptions = options;
    return {
      stdout: JSON.stringify({
        apiOrigin: syntheticOrigin,
        projectId: syntheticProjectId,
        token: syntheticToken,
      }),
      stderr: "",
    };
  }) as unknown as Parameters<typeof windowsCredentialReader>[1]);

  const parsed = await reader();
  assert.deepEqual(parsed, {
    apiOrigin: syntheticOrigin,
    projectId: syntheticProjectId,
    token: syntheticToken,
  });
  assert.equal(capturedFile, "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
  assert.equal(capturedArgs[0], "-NoProfile");
  assert.equal(capturedArgs[1], "-NonInteractive");
  assert.equal(capturedArgs[2], "-EncodedCommand");
  assert.equal(capturedOptions.shell, false);
  assert.equal(capturedOptions.windowsHide, true);
  assert.equal(capturedOptions.timeout, 10_000);
  assert.equal(capturedOptions.maxBuffer, 8192);

  const failingReader = windowsCredentialReader(target, (async () => {
    throw new Error(`secret-leak-${syntheticToken}`);
  }) as unknown as Parameters<typeof windowsCredentialReader>[1]);
  await assert.rejects(failingReader(), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal(error.message, "Credential source unavailable.");
    assert.ok(!error.message.includes(syntheticToken));
    assert.ok(!String(error.stack).includes(syntheticToken));
    return true;
  });
});

test("readUploadRuntime rejects missing credentials and invalid credential payloads without leaking secrets", async () => {
  const readProfile = async () =>
    JSON.stringify({
      provider: "windows-credential-manager",
      apiUrl: syntheticOrigin,
      projectId: syntheticProjectId,
    });

  await assert.rejects(
    readUploadRuntime({
      platform: "win32",
      read: readProfile,
      readVault: async () => {
        throw new Error(syntheticToken);
      },
    }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, "Secure upload configuration is unavailable. Check the selected local profile and credential entry.");
      assert.ok(!String(error.stack).includes(syntheticToken));
      return true;
    },
  );

  const invalidPayloads: unknown[] = [
    undefined,
    null,
    [],
    {},
    { apiOrigin: "https://other.example.test", projectId: syntheticProjectId, token: syntheticToken },
    { apiOrigin: syntheticOrigin, projectId: randomUUID(), token: syntheticToken },
    { apiOrigin: syntheticOrigin, projectId: syntheticProjectId, token: syntheticToken, extra: true },
    { apiOrigin: syntheticOrigin, projectId: syntheticProjectId, token: [syntheticToken] },
    { apiOrigin: syntheticOrigin, projectId: syntheticProjectId, token: "bad-token" },
    { apiOrigin: syntheticOrigin, projectId: syntheticProjectId, token: "qac_short" },
  ];

  for (const payload of invalidPayloads) {
    await assert.rejects(
      readUploadRuntime({
        platform: "win32",
        read: readProfile,
        readVault: async () => payload,
      }),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /Secure upload configuration is unavailable/);
        assert.ok(!error.message.includes(syntheticToken));
        return true;
      },
    );
  }
});

test("readUploadRuntime rejects non-Windows platforms safely", async () => {
  for (const platform of ["linux", "darwin"] as const) {
    let vaultCalled = false;
    await assert.rejects(
      readUploadRuntime({
        platform,
        read: async () =>
          JSON.stringify({
            provider: "windows-credential-manager",
            apiUrl: syntheticOrigin,
            projectId: syntheticProjectId,
          }),
        readVault: async () => {
          vaultCalled = true;
          return { apiOrigin: syntheticOrigin, projectId: syntheticProjectId, token: syntheticToken };
        },
      }),
      /Secure upload configuration is unavailable/,
    );
    assert.equal(vaultCalled, false);
  }
});

test("uploadReportFile does not fall back to process.env when explicit vault profile is invalid", async () => {
  await withTempDir(async (dir) => {
    const reportPath = path.join(dir, "report.json");
    await fs.writeFile(reportPath, JSON.stringify(syntheticReport(dir), null, 2));
    await fs.writeFile(path.join(dir, ".qa-check-upload-runtime.json"), "{invalid");

    const previous = {
      QA_CHECK_API_URL: process.env.QA_CHECK_API_URL,
      QA_CHECK_PROJECT_ID: process.env.QA_CHECK_PROJECT_ID,
      QA_CHECK_TOKEN: process.env.QA_CHECK_TOKEN,
    };
    let fetchCalled = false;
    try {
      process.env.QA_CHECK_API_URL = syntheticOrigin;
      process.env.QA_CHECK_PROJECT_ID = syntheticProjectId;
      process.env.QA_CHECK_TOKEN = syntheticToken;

      const outcome = await uploadReportFile(
        reportPath,
        { projectDir: dir },
        {
          fetch: (async () => {
            fetchCalled = true;
            return new Response("{}", { status: 202 });
          }) as typeof fetch,
        },
      );
      assert.equal(outcome.ok, false);
      assert.equal(outcome.code, "CONFIGURATION");
      assert.equal(fetchCalled, false);
      assert.ok(!outcome.message.includes(syntheticToken));
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});

test("qa-check upload CLI handles --help, invalid arg counts, unknown flags, and --allow-local-http", async () => {
  await withTempDir(async (dir) => {
    const reportPath = path.join(dir, "report.json");
    await fs.writeFile(reportPath, JSON.stringify(syntheticReport(dir), null, 2));

    const preload = path.join(dir, "preload.mjs");
    const capture = path.join(dir, "capture.json");
    await fs.writeFile(
      preload,
      `import fs from 'node:fs/promises';
globalThis.fetch = async (url, init) => {
  await fs.writeFile(${JSON.stringify(capture)}, JSON.stringify({ url, redirect: init.redirect }));
  const runId = ${JSON.stringify(syntheticProjectId)};
  return new Response(JSON.stringify({ runId, processingStatus: 'QUEUED', dashboardUrl: '/dashboard/test-runs/' + runId }), { status: 202 });
};`,
    );

    const run = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
      spawnSync(
        process.execPath,
        ["--import", pathToFileURL(preload).href, path.join(root, "dist/index.js"), ...args],
        {
          cwd: dir,
          encoding: "utf8",
          timeout: 30_000,
          env: {
            ...process.env,
            NODE_OPTIONS: "",
            QA_CHECK_API_URL: "http://127.0.0.1:3000",
            QA_CHECK_PROJECT_ID: syntheticProjectId,
            QA_CHECK_TOKEN: syntheticToken,
            ...extra,
          },
        },
      );

    const help = run(["upload", "--help"]);
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /Usage: qa-check upload <report\.json> \[--allow-local-http\]/);

    const noArgs = run(["upload"]);
    assert.equal(noArgs.status, 1);
    assert.match(noArgs.stderr, /Usage: qa-check upload <report\.json> \[--allow-local-http\]/);

    const twoArgs = run(["upload", reportPath, reportPath]);
    assert.equal(twoArgs.status, 1);
    assert.match(twoArgs.stderr, /Usage: qa-check upload <report\.json> \[--allow-local-http\]/);

    const unknownFlag = run(["upload", reportPath, "--unknown-flag"]);
    assert.equal(unknownFlag.status, 1);
    assert.match(unknownFlag.stderr, /Usage: qa-check upload <report\.json> \[--allow-local-http\]/);

    const httpBlocked = run(["upload", reportPath]);
    assert.equal(httpBlocked.status, 1);
    assert.match(httpBlocked.stderr, /HTTPS is required/);
    await assert.rejects(fs.stat(capture));

    const httpAllowed = run(["upload", reportPath, "--allow-local-http"]);
    assert.equal(httpAllowed.status, 0, httpAllowed.stderr);
    assert.match(httpAllowed.stdout, /accepted and queued/);
    const sent = JSON.parse(await fs.readFile(capture, "utf8"));
    assert.equal(sent.url, "http://127.0.0.1:3000/api/v1/runs");
    assert.equal(sent.redirect, "manual");
    assert.ok(!(httpAllowed.stdout + httpAllowed.stderr).includes(syntheticToken));
  });
});

test("runtime configuration resolves relative to projectDir and is excluded from static source scans", async () => {
  await withTempDir(async (cwdDir) => {
    await withTempDir(async (projectDir) => {
      await fs.writeFile(path.join(cwdDir, ".qa-check-upload-runtime.json"), "{invalid-cwd-profile");
      await fs.writeFile(
        path.join(projectDir, ".qa-check-upload-runtime.json"),
        JSON.stringify({
          provider: "windows-credential-manager",
          apiUrl: syntheticOrigin,
          projectId: syntheticProjectId,
        }),
      );

      const previousCwd = process.cwd();
      try {
        process.chdir(cwdDir);
        const resolved = await readUploadRuntime({
          projectDir,
          platform: "win32",
          readVault: async () => ({
            apiOrigin: syntheticOrigin,
            projectId: syntheticProjectId,
            token: syntheticToken,
          }),
        });
        assert.equal(resolved?.QA_CHECK_PROJECT_ID, syntheticProjectId);
      } finally {
        process.chdir(previousCwd);
      }

      const report = syntheticReport(projectDir);
      let receivedProjectDir: string | undefined;
      await finishScanUpload(
        { enabled: true, report, output: "reports" },
        {
          upload: async (_file, options) => {
            receivedProjectDir = options?.projectDir;
            return { ok: true, code: "QUEUED", message: "queued" };
          },
          log: () => {},
        },
      );
      assert.equal(receivedProjectDir, projectDir);

      assert.equal(isProjectSourceFile(path.join(projectDir, ".qa-check-runtime.json"), projectDir), false);
      assert.equal(isProjectSourceFile(path.join(projectDir, ".qa-check-upload-runtime.json"), projectDir), false);
      assert.equal(isProjectSourceFile(path.join(projectDir, "src/index.ts"), projectDir), true);
    });
  });
});
