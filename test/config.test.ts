import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp } from "node:fs/promises";
import {
  formatMonthlyUsage,
  maskSecret,
  readConfig,
  resolveApiKey,
  usageWarning,
  writeConfig
} from "../src/config.js";

test("writes and reads config", async () => {
  const root = await mkdtemp(join(tmpdir(), "tinify-cli-"));
  const configPath = join(root, "config.json");
  try {
    await writeConfig(configPath, { apiKey: "secret-key" });
    assert.deepEqual(await readConfig(configPath), { apiKey: "secret-key" });
    assert.match(await readFile(configPath, "utf8"), /secret-key/);

    if (process.platform !== "win32") {
      const mode = (await stat(configPath)).mode & 0o777;
      assert.equal(mode, 0o600);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("masks secrets", () => {
  assert.equal(maskSecret(), "(not set)");
  assert.equal(maskSecret("abcd"), "a***d");
  assert.equal(maskSecret("1234567890"), "1234...7890");
});

test("formats monthly usage against free quota", () => {
  assert.equal(formatMonthlyUsage(undefined), "Monthly usage: (unknown)");
  assert.equal(
    formatMonthlyUsage(475, { observedMonth: "2026-05" }),
    "Monthly usage: 475/500, 25 free compression(s) remaining, month 2026-05"
  );
  assert.equal(
    formatMonthlyUsage(503, { observedAt: "2026-05-17T06:00:00.000Z" }),
    "Monthly usage: 503/500, 3 over free quota, month 2026-05"
  );
});

test("warns near and over free quota", () => {
  assert.equal(usageWarning(400), null);
  assert.equal(
    usageWarning(475),
    "Tinify free quota is almost used: 25/500 free compression(s) remaining this month."
  );
  assert.equal(
    usageWarning(500),
    "Tinify free quota reached: 500/500 compression(s) this month."
  );
});

test("resolves API key priority", async () => {
  assert.equal(
    await resolveApiKey({
      options: { key: "flag-key" },
      env: { TINIFY_API_KEY: "env-key" },
      config: { apiKey: "config-key" }
    }),
    "flag-key"
  );

  assert.equal(
    await resolveApiKey({
      options: { key: null },
      env: { TINIFY_API_KEY: "env-key" },
      config: { apiKey: "config-key" }
    }),
    "env-key"
  );
});
