import { mkdir, readFile, rm, writeFile, chmod } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { CliError } from "./errors.mjs";

export function defaultConfigPath(env = process.env) {
  const configRoot = env.XDG_CONFIG_HOME || resolve(homedir(), ".config");
  return resolve(configRoot, "tinify-cli", "config.json");
}

export async function readConfig(configPath) {
  try {
    const raw = await readFile(configPath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return {};
    }
    if (error instanceof SyntaxError) {
      throw new CliError(`Invalid config JSON at ${configPath}.`);
    }
    throw error;
  }
}

export async function writeConfig(configPath, config) {
  await mkdir(dirname(configPath), { recursive: true });
  const data = `${JSON.stringify(config, null, 2)}\n`;
  await writeFile(configPath, data, { mode: 0o600 });
  await chmod(configPath, 0o600).catch(() => {});
}

export async function removeConfig(configPath) {
  await rm(configPath, { force: true });
}

export function resolveConfigPath(options, env = process.env) {
  return resolve(options.configPath || defaultConfigPath(env));
}

export async function resolveApiKey({ options, env, config }) {
  return options.key || env.TINIFY_API_KEY || config.apiKey || null;
}

export function maskSecret(secret) {
  if (!secret) {
    return "(not set)";
  }
  if (secret.length <= 8) {
    return `${secret.slice(0, 1)}***${secret.slice(-1)}`;
  }
  return `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

export async function updateLastCompressionCount(configPath, config, count) {
  if (count === null || count === undefined || Number.isNaN(Number(count))) {
    return;
  }
  await writeConfig(configPath, {
    ...config,
    lastCompressionCount: Number(count),
    lastCompressionCountAt: new Date().toISOString()
  });
}
