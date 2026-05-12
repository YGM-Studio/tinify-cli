import { CliError } from "./errors.mjs";
import { SUPPORTED_FORMATS } from "./formats.mjs";

const COMMANDS = new Set(["login", "logout", "config", "help"]);
const VALUE_FLAGS = new Map([
  ["--background", "background"],
  ["--config", "configPath"],
  ["--format", "format"],
  ["--key", "key"],
  ["--out-dir", "outDir"],
  ["--suffix", "suffix"],
  ["-o", "outDir"]
]);

const BOOLEAN_FLAGS = new Map([
  ["--dry-run", "dryRun"],
  ["--help", "help"],
  ["--overwrite", "overwrite"],
  ["--quiet", "quiet"],
  ["--recursive", "recursive"],
  ["--version", "version"],
  ["-h", "help"],
  ["-q", "quiet"],
  ["-r", "recursive"]
]);

export function parseArgs(argv) {
  const tokens = normalizeNpmDelimiter(argv);
  const options = {
    command: "process",
    inputs: [],
    recursive: false,
    outDir: null,
    format: "same",
    suffix: undefined,
    overwrite: false,
    background: null,
    key: null,
    configPath: null,
    dryRun: false,
    quiet: false,
    help: false,
    version: false
  };

  let index = 0;
  if (tokens[0] && !tokens[0].startsWith("-") && COMMANDS.has(tokens[0])) {
    options.command = tokens[0];
    index = 1;
  }

  while (index < tokens.length) {
    const token = tokens[index];

    if (token === "--") {
      options.inputs.push(...tokens.slice(index + 1));
      break;
    }

    const equalSign = token.startsWith("--") ? token.indexOf("=") : -1;
    if (equalSign > 2) {
      const flag = token.slice(0, equalSign);
      const value = token.slice(equalSign + 1);
      setValueFlag(options, flag, value);
      index += 1;
      continue;
    }

    if (VALUE_FLAGS.has(token)) {
      const next = tokens[index + 1];
      if (next === undefined) {
        throw new CliError(`Missing value for ${token}.`);
      }
      setValueFlag(options, token, next);
      index += 2;
      continue;
    }

    if (BOOLEAN_FLAGS.has(token)) {
      options[BOOLEAN_FLAGS.get(token)] = true;
      index += 1;
      continue;
    }

    if (token.startsWith("-")) {
      throw new CliError(`Unknown option: ${token}`);
    }

    options.inputs.push(token);
    index += 1;
  }

  if (options.version) {
    options.command = "version";
  } else if (options.help) {
    options.command = "help";
  }

  validateOptions(options);
  return options;
}

function normalizeNpmDelimiter(argv) {
  if (argv[0] === "--") {
    return argv.slice(1);
  }
  return [...argv];
}

function setValueFlag(options, flag, value) {
  const key = VALUE_FLAGS.get(flag);
  if (!key) {
    throw new CliError(`Unknown option: ${flag}`);
  }
  options[key] = value;
}

function validateOptions(options) {
  if (!SUPPORTED_FORMATS.has(options.format)) {
    throw new CliError(`Unsupported format: ${options.format}. Use same, webp, avif, jpeg, png, or smallest.`);
  }

  if (options.overwrite) {
    if (options.format !== "same") {
      throw new CliError("--overwrite can only be used with --format same.");
    }
    if (options.outDir) {
      throw new CliError("--overwrite cannot be combined with --out-dir.");
    }
    if (options.suffix !== undefined && options.suffix !== "") {
      throw new CliError("--overwrite cannot be combined with --suffix.");
    }
  }

  if (options.background && !isValidBackground(options.background)) {
    throw new CliError("--background must be white, black, or a #rrggbb hex color.");
  }
}

function isValidBackground(value) {
  return value === "white" || value === "black" || /^#[0-9a-fA-F]{6}$/.test(value);
}
