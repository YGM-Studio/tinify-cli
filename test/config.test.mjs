import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp } from "node:fs/promises";
import {
  maskSecret,
  readConfig,
  resolveApiKey,
  writeConfig
} from "../src/config.mjs";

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
