import { readFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "./args.mjs";
import { CliError, TinifyApiError } from "./errors.mjs";
import { helpText } from "./help.mjs";
import {
  defaultConfigPath,
  maskSecret,
  readConfig,
  removeConfig,
  resolveApiKey,
  resolveConfigPath,
  updateLastCompressionCount,
  writeConfig
} from "./config.mjs";
import {
  assertWritableOutputs,
  collectInputFiles,
  formatBytes,
  outputPathForFile,
  possibleOutputPathsForFile,
  savedPercent,
  writeOutputFile
} from "./files.mjs";
import { optimizeImage } from "./tinify-api.mjs";

export async function runCli(argv, io = {}) {
  const runtime = {
    cwd: io.cwd || process.cwd(),
    env: io.env || process.env,
    stdin: io.stdin || process.stdin,
    stdout: io.stdout || process.stdout,
    stderr: io.stderr || process.stderr,
    fetchImpl: io.fetchImpl || globalThis.fetch
  };

  try {
    const options = parseArgs(argv);

    if (options.command === "help") {
      writeLine(runtime.stdout, helpText);
      return 0;
    }

    if (options.command === "version") {
      writeLine(runtime.stdout, await readVersion());
      return 0;
    }

    if (options.command === "login") {
      return await login(options, runtime);
    }

    if (options.command === "logout") {
      return await logout(options, runtime);
    }

    if (options.command === "config") {
      return await showConfig(options, runtime);
    }

    return await processImages(options, runtime);
  } catch (error) {
    writeLine(runtime.stderr, formatError(error));
    return error.exitCode || 1;
  }
}

async function login(options, runtime) {
  const configPath = resolveConfigPath(options, runtime.env);
  const apiKey = options.key || runtime.env.TINIFY_API_KEY || await readStdinKey(runtime.stdin);
  if (!apiKey) {
    throw new CliError("Provide an API key with --key, TINIFY_API_KEY, or stdin.");
  }

  const current = await readConfig(configPath);
  await writeConfig(configPath, {
    ...current,
    apiKey: apiKey.trim()
  });

  if (!options.quiet) {
    writeLine(runtime.stdout, `Stored Tinify API key at ${configPath}.`);
  }
  return 0;
}

async function logout(options, runtime) {
  const configPath = resolveConfigPath(options, runtime.env);
  await removeConfig(configPath);
  if (!options.quiet) {
    writeLine(runtime.stdout, `Removed config at ${configPath}.`);
  }
  return 0;
}

async function showConfig(options, runtime) {
  const configPath = resolveConfigPath(options, runtime.env);
  const config = await readConfig(configPath);
  const envKey = runtime.env.TINIFY_API_KEY;

  writeLine(runtime.stdout, `Config path: ${configPath}`);
  writeLine(runtime.stdout, `Stored API key: ${maskSecret(config.apiKey)}`);
  writeLine(runtime.stdout, `TINIFY_API_KEY: ${maskSecret(envKey)}`);
  if (config.lastCompressionCount !== undefined) {
    writeLine(runtime.stdout, `Last compression count: ${config.lastCompressionCount}`);
    writeLine(runtime.stdout, `Last observed at: ${config.lastCompressionCountAt || "(unknown)"}`);
  }
  return 0;
}

async function processImages(options, runtime) {
  if (options.inputs.length === 0) {
    throw new CliError("Provide at least one image file or directory.");
  }

  const configPath = resolveConfigPath(options, runtime.env);
  const config = await readConfig(configPath);
  const { files, skipped } = await collectInputFiles(options.inputs, {
    cwd: runtime.cwd,
    recursive: options.recursive
  });

  for (const skippedFile of skipped) {
    if (!options.quiet) {
      writeLine(runtime.stderr, `Skipped ${formatPath(skippedFile.path, runtime.cwd)} (${skippedFile.reason}).`);
    }
  }

  if (files.length === 0) {
    throw new CliError("No supported images found. Supported formats: AVIF, WebP, JPEG, PNG.");
  }

  await assertWritableOutputs(files, {
    ...options,
    outDir: options.outDir ? resolve(runtime.cwd, options.outDir) : null
  });

  const normalizedOptions = {
    ...options,
    outDir: options.outDir ? resolve(runtime.cwd, options.outDir) : null
  };

  if (options.dryRun) {
    for (const file of files) {
      if (options.format === "smallest") {
        const outputPaths = possibleOutputPathsForFile(file, normalizedOptions)
          .map((outputPath) => formatPath(outputPath, runtime.cwd))
          .join(" | ");
        writeLine(runtime.stdout, `${formatPath(file.sourcePath, runtime.cwd)} -> ${outputPaths}`);
      } else {
        const outputPath = outputPathForFile(file, normalizedOptions);
        writeLine(runtime.stdout, `${formatPath(file.sourcePath, runtime.cwd)} -> ${formatPath(outputPath, runtime.cwd)}`);
      }
    }
    return 0;
  }

  const apiKey = await resolveApiKey({ options, env: runtime.env, config });
  if (!apiKey) {
    throw new CliError("No Tinify API key found. Run `tinify login --key YOUR_API_KEY` or set TINIFY_API_KEY.");
  }

  let failures = 0;
  let latestCompressionCount = null;
  let totalInputBytes = 0;
  let totalOutputBytes = 0;

  for (const file of files) {
    try {
      const result = await optimizeImage({
        sourcePath: file.sourcePath,
        apiKey,
        format: options.format,
        background: options.background,
        fetchImpl: runtime.fetchImpl
      });

      const outputPath = outputPathForFile(file, normalizedOptions, {
        contentType: result.contentType
      });
      await writeOutputFile(outputPath, result.buffer, {
        overwrite: options.overwrite
      });

      latestCompressionCount = result.compressionCount ?? latestCompressionCount;
      totalInputBytes += result.inputBytes;
      totalOutputBytes += result.outputBytes;

      if (!options.quiet) {
        const countText = result.compressionCount === null ? "" : `, count ${result.compressionCount}`;
        writeLine(
          runtime.stdout,
          `Done ${formatPath(file.sourcePath, runtime.cwd)} -> ${formatPath(outputPath, runtime.cwd)} ` +
            `${formatBytes(result.inputBytes)} -> ${formatBytes(result.outputBytes)} ` +
            `(${savedPercent(result.inputBytes, result.outputBytes)}% saved${countText})`
        );
      }
    } catch (error) {
      failures += 1;
      writeLine(runtime.stderr, `${formatPath(file.sourcePath, runtime.cwd)}: ${formatError(error)}`);
      if (error instanceof TinifyApiError && (error.status === 401 || error.status === 429)) {
        break;
      }
    }
  }

  if (latestCompressionCount !== null) {
    await updateLastCompressionCount(configPath, config, latestCompressionCount);
  }

  if (!options.quiet && totalInputBytes > 0) {
    writeLine(
      runtime.stdout,
      `Summary: ${files.length - failures}/${files.length} image(s), ` +
        `${formatBytes(totalInputBytes)} -> ${formatBytes(totalOutputBytes)} ` +
        `(${savedPercent(totalInputBytes, totalOutputBytes)}% saved).`
    );
  }

  return failures === 0 ? 0 : 1;
}

async function readStdinKey(stdin) {
  if (!stdin || stdin.isTTY) {
    return null;
  }

  const chunks = [];
  for await (const chunk of stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8").trim() || null;
}

async function readVersion() {
  const currentFile = fileURLToPath(import.meta.url);
  const packagePath = resolve(dirname(currentFile), "..", "package.json");
  const pkg = JSON.parse(await readFile(packagePath, "utf8"));
  return pkg.version;
}

function formatError(error) {
  if (error instanceof CliError || error instanceof TinifyApiError) {
    return `Error: ${error.message}`;
  }
  return error?.stack || String(error);
}

function formatPath(filePath, cwd) {
  const relativePath = relative(cwd, filePath);
  return relativePath && !relativePath.startsWith("..") ? relativePath : filePath;
}

function writeLine(stream, line) {
  stream.write(`${line}\n`);
}
