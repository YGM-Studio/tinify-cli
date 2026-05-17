import { mkdir, readFile, rm, writeFile, chmod } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { homedir } from "node:os";
import { CliError } from "./errors.js";
import type { CliOptions } from "./args.js";

export interface TinifyConfig {
  apiKey?: string;
  lastCompressionCount?: number;
  lastCompressionCountAt?: string;
  lastCompressionCountKey?: string;
  lastCompressionCountMonth?: string;
}

export const DEFAULT_FREE_MONTHLY_LIMIT = 500;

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
  count: number | null | undefined,
  apiKey?: string
): Promise<void> {
  if (count === null || count === undefined || Number.isNaN(Number(count))) {
    return;
  }
  const nextConfig: TinifyConfig = {
    ...config,
    lastCompressionCount: Number(count),
    lastCompressionCountAt: new Date().toISOString(),
    lastCompressionCountMonth: currentUsageMonth()
  };
  const observedKey = apiKey ? maskSecret(apiKey) : config.lastCompressionCountKey;
  if (observedKey) {
    nextConfig.lastCompressionCountKey = observedKey;
  }
  await writeConfig(configPath, nextConfig);
}

export function currentUsageMonth(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

export function formatMonthlyUsage(
  count: number | null | undefined,
  {
    limit = DEFAULT_FREE_MONTHLY_LIMIT,
    observedAt,
    observedMonth
  }: {
    limit?: number;
    observedAt?: string | undefined;
    observedMonth?: string | undefined;
  } = {}
): string {
  if (count === null || count === undefined || Number.isNaN(Number(count))) {
    return "Monthly usage: (unknown)";
  }

  const normalizedCount = Number(count);
  const remaining = Math.max(limit - normalizedCount, 0);
  const overage = Math.max(normalizedCount - limit, 0);
  const pieces = [`Monthly usage: ${normalizedCount}/${limit}`];

  if (overage > 0) {
    pieces.push(`${overage} over free quota`);
  } else {
    pieces.push(`${remaining} free compression(s) remaining`);
  }

  const month = observedMonth || monthFromIsoDate(observedAt);
  if (month) {
    pieces.push(`month ${month}`);
  }

  return pieces.join(", ");
}

export function usageWarning(
  count: number | null | undefined,
  limit = DEFAULT_FREE_MONTHLY_LIMIT
): string | null {
  if (count === null || count === undefined || Number.isNaN(Number(count))) {
    return null;
  }

  const normalizedCount = Number(count);
  if (normalizedCount >= limit) {
    return `Tinify free quota reached: ${normalizedCount}/${limit} compression(s) this month.`;
  }

  const remaining = limit - normalizedCount;
  if (remaining <= 25) {
    return `Tinify free quota is almost used: ${remaining}/${limit} free compression(s) remaining this month.`;
  }

  return null;
}

function monthFromIsoDate(value: string | undefined): string | undefined {
  if (!value || !/^\d{4}-\d{2}/.test(value)) {
    return undefined;
  }
  return value.slice(0, 7);
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
