import { mkdir, readFile, rm, writeFile, chmod } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { CliError } from "./errors.js";
import type { CliOptions } from "./args.js";

export interface TinifyConfig {
  apiKey?: string;
  lastCompressionCount?: number;
  lastCompressionCountAt?: string;
}

export function defaultConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const configRoot = env.XDG_CONFIG_HOME || resolve(homedir(), ".config");
  return resolve(configRoot, "tinify-cli", "config.json");
}

export async function readConfig(configPath: string): Promise<TinifyConfig> {
  try {
    const raw = await readFile(configPath, "utf8");
    return JSON.parse(raw) as TinifyConfig;
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return {};
    }
    if (error instanceof SyntaxError) {
      throw new CliError(`Invalid config JSON at ${configPath}.`);
    }
    throw error;
  }
}

export async function writeConfig(configPath: string, config: TinifyConfig): Promise<void> {
  await mkdir(dirname(configPath), { recursive: true });
  const data = `${JSON.stringify(config, null, 2)}\n`;
  await writeFile(configPath, data, { mode: 0o600 });
  await chmod(configPath, 0o600).catch(() => {});
}

export async function removeConfig(configPath: string): Promise<void> {
  await rm(configPath, { force: true });
}

export function resolveConfigPath(options: Pick<CliOptions, "configPath">, env: NodeJS.ProcessEnv = process.env): string {
  return resolve(options.configPath || defaultConfigPath(env));
}

export async function resolveApiKey({
  options,
  env,
  config
}: {
  options: Pick<CliOptions, "key">;
  env: NodeJS.ProcessEnv;
  config: TinifyConfig;
}): Promise<string | null> {
  return options.key || env.TINIFY_API_KEY || config.apiKey || null;
}

export function maskSecret(secret?: string): string {
  if (!secret) {
    return "(not set)";
  }
  if (secret.length <= 8) {
    return `${secret.slice(0, 1)}***${secret.slice(-1)}`;
  }
  return `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

export async function updateLastCompressionCount(
  configPath: string,
  config: TinifyConfig,
  count: number | null | undefined
): Promise<void> {
  if (count === null || count === undefined || Number.isNaN(Number(count))) {
    return;
  }
  await writeConfig(configPath, {
    ...config,
    lastCompressionCount: Number(count),
    lastCompressionCountAt: new Date().toISOString()
  });
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
