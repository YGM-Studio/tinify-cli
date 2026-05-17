import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough, Writable } from "node:stream";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runCli } from "../src/cli.js";

interface CapturedWritable extends Writable {
  output(): string;
}

test("dry-run does not call fetch", async () => {
  const root = await mkdtemp(join(tmpdir(), "tinify-cli-"));
  try {
    await writeFile(join(root, "photo.png"), "");
    let fetchCalls = 0;
    const stdout = captureStream();
    const stderr = captureStream();

    const exitCode = await runCli(["photo.png", "--dry-run", "--format", "webp"], {
      cwd: root,
      env: {},
      stdout,
      stderr,
      fetchImpl: async () => {
        fetchCalls += 1;
        return new Response();
      }
    });

    assert.equal(exitCode, 0);
    assert.equal(fetchCalls, 0);
    assert.match(stdout.output(), /photo\.png -> photo-tinified\.webp/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("login stores API key from stdin", async () => {
  const root = await mkdtemp(join(tmpdir(), "tinify-cli-"));
  try {
    const stdin = new PassThrough();
    stdin.end("stdin-key\n");
    const configPath = join(root, "config.json");
    const stdout = captureStream();
    const exitCode = await runCli(["login", "--config", configPath], {
      cwd: root,
      env: {},
      stdin,
      stdout,
      stderr: captureStream()
    });

    assert.equal(exitCode, 0);
    assert.deepEqual(JSON.parse(await readFile(configPath, "utf8")), { apiKey: "stdin-key" });
    assert.match(stdout.output(), /Stored Tinify API key/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("processes image with mocked Tinify API", async () => {
  const root = await mkdtemp(join(tmpdir(), "tinify-cli-"));
  try {
    await mkdir(join(root, "out"));
    await writeFile(join(root, "photo.png"), Buffer.from("input-image"));
    const calls: Array<{ url: Parameters<typeof fetch>[0]; init: Parameters<typeof fetch>[1] }> = [];

    const exitCode = await runCli([
      "photo.png",
      "--format",
      "webp",
      "--out-dir",
      "out",
      "--key",
      "test-key"
    ], {
      cwd: root,
      env: {},
      stdout: captureStream(),
      stderr: captureStream(),
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        if (url === "https://api.tinify.com/shrink") {
          return new Response(JSON.stringify({ output: { url: "https://example.test/result" } }), {
            status: 201,
            headers: {
              location: "https://example.test/result",
              "compression-count": "7",
              "content-type": "application/json"
            }
          });
        }

        return new Response(Buffer.from("webp-image"), {
          status: 200,
          headers: {
            "content-type": "image/webp",
            "compression-count": "8"
          }
        });
      }
    });

    assert.equal(exitCode, 0);
    assert.equal(calls.length, 2);
    assert.equal(calls.at(1)?.init?.method, "POST");
    assert.equal(await readFile(join(root, "out", "photo-tinified.webp"), "utf8"), "webp-image");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("stores and displays cached monthly Tinify usage", async () => {
  const root = await mkdtemp(join(tmpdir(), "tinify-cli-"));
  try {
    await writeFile(join(root, "photo.png"), Buffer.from("input-image"));
    const configPath = join(root, "config.json");
    const stdout = captureStream();
    const stderr = captureStream();

    const exitCode = await runCli([
      "photo.png",
      "--config",
      configPath,
      "--key",
      "test-key"
    ], {
      cwd: root,
      env: {},
      stdout,
      stderr,
      fetchImpl: async (url) => {
        if (url === "https://api.tinify.com/shrink") {
          return new Response(null, {
            status: 201,
            headers: {
              location: "https://example.test/result",
              "compression-count": "498"
            }
          });
        }

        return new Response(Buffer.from("optimized"), {
          status: 200,
          headers: {
            "content-type": "image/png",
            "compression-count": "499"
          }
        });
      }
    });

    assert.equal(exitCode, 0);
    assert.match(stdout.output(), /Monthly usage: 499\/500, 1 free compression\(s\) remaining/);
    assert.match(stderr.output(), /Tinify free quota is almost used/);

    const config = JSON.parse(await readFile(configPath, "utf8"));
    assert.equal(config.lastCompressionCount, 499);
    assert.match(config.lastCompressionCountAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(config.lastCompressionCountKey, "t***y");
    assert.match(config.lastCompressionCountMonth, /^\d{4}-\d{2}$/);

    const usageStdout = captureStream();
    const usageExitCode = await runCli(["usage", "--config", configPath], {
      cwd: root,
      env: {},
      stdout: usageStdout,
      stderr: captureStream()
    });

    assert.equal(usageExitCode, 0);
    assert.match(usageStdout.output(), /Monthly usage: 499\/500/);
    assert.match(usageStdout.output(), /Last observed API key: t\*\*\*y/);
    assert.match(usageStdout.output(), /cached from the last successful Tinify API response/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

function captureStream(): CapturedWritable {
  let data = "";
  const stream = new Writable({
    write(chunk: Buffer | string, _encoding: BufferEncoding, callback: (error?: Error | null) => void) {
      data += chunk.toString();
      callback();
    }
  }) as CapturedWritable;
  stream.output = () => data;
  return stream;
}
