import { mkdir, readdir, stat, writeFile, rename, rm } from "node:fs/promises";
import { constants } from "node:fs";
import { access } from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { CliError } from "./errors.mjs";
import {
  FORMAT_TO_EXTENSION,
  MIME_TO_EXTENSION,
  SUPPORTED_IMAGE_EXTENSIONS,
  normalizeContentType
} from "./formats.mjs";

export function isSupportedImage(filePath) {
  return SUPPORTED_IMAGE_EXTENSIONS.has(extname(filePath).toLowerCase());
}

export async function collectInputFiles(inputs, { cwd, recursive }) {
  const files = [];
  const skipped = [];

  for (const input of inputs) {
    const inputPath = resolve(cwd, input);
    let inputStat;
    try {
      inputStat = await stat(inputPath);
    } catch (error) {
      if (error?.code === "ENOENT") {
        throw new CliError(`Input does not exist: ${input}`);
      }
      throw error;
    }

    if (inputStat.isFile()) {
      if (isSupportedImage(inputPath)) {
        files.push({
          sourcePath: inputPath,
          relativePath: basename(inputPath),
          sourceRoot: dirname(inputPath)
        });
      } else {
        skipped.push({ path: inputPath, reason: "unsupported file type" });
      }
      continue;
    }

    if (inputStat.isDirectory()) {
      const found = await collectDirectoryImages(inputPath, { recursive });
      files.push(...found.map((sourcePath) => ({
        sourcePath,
        relativePath: relative(inputPath, sourcePath),
        sourceRoot: inputPath
      })));
      continue;
    }

    skipped.push({ path: inputPath, reason: "not a regular file or directory" });
  }

  files.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath));
  skipped.sort((a, b) => a.path.localeCompare(b.path));
  return { files, skipped };
}

async function collectDirectoryImages(dir, { recursive }) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const entryPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) {
        files.push(...await collectDirectoryImages(entryPath, { recursive }));
      }
      continue;
    }
    if (entry.isFile() && isSupportedImage(entryPath)) {
      files.push(entryPath);
    }
  }

  return files;
}

export function resolveSuffix(options) {
  if (options.overwrite) {
    return "";
  }
  return options.suffix === undefined ? "-tinified" : options.suffix;
}

export function outputPathForFile(file, options, { contentType } = {}) {
  const suffix = resolveSuffix(options);
  const sourceExt = extname(file.relativePath);
  const relativeDir = dirname(file.relativePath);
  const sourceName = basename(file.relativePath, sourceExt);
  const targetExt = extensionForOutput(options.format, sourceExt, contentType);
  const targetName = `${sourceName}${suffix}${targetExt}`;

  if (options.outDir) {
    const relativeTarget = relativeDir === "." ? targetName : join(relativeDir, targetName);
    return resolve(options.outDir, relativeTarget);
  }

  return resolve(dirname(file.sourcePath), targetName);
}

export function possibleOutputPathsForFile(file, options) {
  if (options.format !== "smallest") {
    return [outputPathForFile(file, options)];
  }

  return [".avif", ".webp", ".jpg", ".png"].map((extension) => {
    const contentType = [...MIME_TO_EXTENSION.entries()]
      .find(([, candidate]) => candidate === extension)?.[0];
    return outputPathForFile(file, options, { contentType });
  });
}

export async function assertWritableOutputs(files, options) {
  const seen = new Map();
  for (const file of files) {
    const candidates = possibleOutputPathsForFile(file, options);
    for (const outputPath of candidates) {
      const previous = seen.get(outputPath);
      if (previous && previous !== file.sourcePath) {
        throw new CliError(`Multiple inputs would write the same output: ${outputPath}`);
      }
      seen.set(outputPath, file.sourcePath);

      if (!options.overwrite && outputPath === file.sourcePath) {
        throw new CliError(`Output would overwrite source without --overwrite: ${outputPath}`);
      }

      if (!options.overwrite && await pathExists(outputPath)) {
        throw new CliError(`Output already exists: ${outputPath}`);
      }
    }
  }
}

export async function writeOutputFile(outputPath, buffer, { overwrite }) {
  await mkdir(dirname(outputPath), { recursive: true });
  if (!overwrite) {
    await writeFile(outputPath, buffer, { flag: "wx" });
    return;
  }

  const tempPath = `${outputPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(tempPath, buffer);
    await rename(tempPath, outputPath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

export async function pathExists(filePath) {
  try {
    await access(filePath, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) {
    return "unknown";
  }

  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  if (unitIndex === 0) {
    return `${value} ${units[unitIndex]}`;
  }
  return `${value.toFixed(value >= 10 ? 1 : 2)} ${units[unitIndex]}`;
}

export function savedPercent(inputBytes, outputBytes) {
  if (!inputBytes || !outputBytes || outputBytes >= inputBytes) {
    return "0.0";
  }
  return (((inputBytes - outputBytes) / inputBytes) * 100).toFixed(1);
}

function extensionForOutput(format, sourceExt, contentType) {
  if (format === "same") {
    return sourceExt;
  }
  if (format === "smallest") {
    const normalized = normalizeContentType(contentType);
    const extension = MIME_TO_EXTENSION.get(normalized);
    if (!extension) {
      throw new CliError(`Tinify returned unsupported content type: ${contentType || "(missing)"}`);
    }
    return extension;
  }
  return FORMAT_TO_EXTENSION.get(format);
}
