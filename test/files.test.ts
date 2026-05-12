import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  assertWritableOutputs,
  collectInputFiles,
  outputPathForFile,
  possibleOutputPathsForFile
} from "../src/files.js";

test("collects supported images recursively", async () => {
  const root = await mkdtemp(join(tmpdir(), "tinify-cli-"));
  try {
    await mkdir(join(root, "nested"));
    await writeFile(join(root, "a.png"), "");
    await writeFile(join(root, "a.txt"), "");
    await writeFile(join(root, "nested", "b.webp"), "");

    const shallow = await collectInputFiles([root], { cwd: root, recursive: false });
    assert.equal(shallow.files.length, 1);
    assert.equal(shallow.files.at(0)?.relativePath, "a.png");

    const recursive = await collectInputFiles([root], { cwd: root, recursive: true });
    assert.deepEqual(recursive.files.map((file) => file.relativePath), ["a.png", "nested/b.webp"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("builds conservative default output path", () => {
  const file = {
    sourcePath: "/repo/images/photo.png",
    relativePath: "photo.png",
    sourceRoot: "/repo/images"
  };

  const output = outputPathForFile(file, {
    format: "same",
    suffix: undefined,
    overwrite: false,
    outDir: null
  });

  assert.equal(output, "/repo/images/photo-tinified.png");
});

test("builds converted path under output directory", () => {
  const file = {
    sourcePath: "/repo/images/nested/photo.png",
    relativePath: "nested/photo.png",
    sourceRoot: "/repo/images"
  };

  const output = outputPathForFile(file, {
    format: "webp",
    suffix: "",
    overwrite: false,
    outDir: "/repo/dist"
  });

  assert.equal(output, "/repo/dist/nested/photo.webp");
});

test("writes nested files next to source without output directory", () => {
  const file = {
    sourcePath: "/repo/images/nested/photo.png",
    relativePath: "nested/photo.png",
    sourceRoot: "/repo/images"
  };

  const output = outputPathForFile(file, {
    format: "same",
    suffix: undefined,
    overwrite: false,
    outDir: null
  });

  assert.equal(output, "/repo/images/nested/photo-tinified.png");
});

test("uses returned content type for smallest output extension", () => {
  const file = {
    sourcePath: "/repo/photo.png",
    relativePath: "photo.png",
    sourceRoot: "/repo"
  };

  const output = outputPathForFile(
    file,
    {
      format: "smallest",
      suffix: "-tiny",
      overwrite: false,
      outDir: null
    },
    { contentType: "image/avif" }
  );

  assert.equal(output, "/repo/photo-tiny.avif");
});

test("checks all possible smallest-format collisions", async () => {
  const root = await mkdtemp(join(tmpdir(), "tinify-cli-"));
  try {
    const source = join(root, "photo.png");
    const existing = join(root, "photo-tinified.webp");
    await writeFile(source, "");
    await writeFile(existing, "");

    await assert.rejects(
      () => assertWritableOutputs([
        {
          sourcePath: source,
          relativePath: "photo.png",
          sourceRoot: root
        }
      ], {
        format: "smallest",
        suffix: undefined,
        overwrite: false,
        outDir: null
      }),
      /already exists/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("returns possible output paths for smallest", () => {
  const paths = possibleOutputPathsForFile({
    sourcePath: "/repo/photo.png",
    relativePath: "photo.png",
    sourceRoot: "/repo"
  }, {
    format: "smallest",
    suffix: "-tiny",
    overwrite: false,
    outDir: null
  });

  assert.deepEqual(paths.sort(), [
    "/repo/photo-tiny.avif",
    "/repo/photo-tiny.jpg",
    "/repo/photo-tiny.png",
    "/repo/photo-tiny.webp"
  ]);
});
