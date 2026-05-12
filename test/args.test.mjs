import test from "node:test";
import assert from "node:assert/strict";
import { parseArgs } from "../src/args.mjs";
import { CliError } from "../src/errors.mjs";

test("parses process flags and inputs", () => {
  const options = parseArgs([
    "images",
    "--recursive",
    "--format",
    "webp",
    "--out-dir=dist",
    "--suffix",
    ""
  ]);

  assert.equal(options.command, "process");
  assert.deepEqual(options.inputs, ["images"]);
  assert.equal(options.recursive, true);
  assert.equal(options.format, "webp");
  assert.equal(options.outDir, "dist");
  assert.equal(options.suffix, "");
});

test("supports npm delimiter", () => {
  const options = parseArgs(["--", "image.png", "--dry-run"]);
  assert.deepEqual(options.inputs, ["image.png"]);
  assert.equal(options.dryRun, true);
});

test("rejects overwrite with format conversion", () => {
  assert.throws(
    () => parseArgs(["image.png", "--overwrite", "--format", "webp"]),
    CliError
  );
});

test("rejects invalid background", () => {
  assert.throws(
    () => parseArgs(["image.png", "--background", "transparent"]),
    /#rrggbb/
  );
});
