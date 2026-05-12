import { readFile, stat } from "node:fs/promises";
import { FORMAT_TO_MIME, normalizeContentType } from "./formats.js";
import { TinifyApiError } from "./errors.js";
import type { OutputFormat } from "./formats.js";

const API_ENDPOINT = "https://api.tinify.com/shrink";

export interface OptimizeImageOptions {
  sourcePath: string;
  apiKey: string;
  format: OutputFormat;
  background: string | null;
  fetchImpl?: typeof fetch;
}

export interface OptimizeImageResult {
  buffer: Buffer;
  contentType: string;
  inputBytes: number;
  outputBytes: number;
  compressionCount: number | null;
}

interface TinifyErrorResponse {
  error?: string;
  message?: string;
}

export async function optimizeImage({
  sourcePath,
  apiKey,
  format,
  background,
  fetchImpl = fetch
}: OptimizeImageOptions): Promise<OptimizeImageResult> {
  const input = await readFile(sourcePath);
  const inputStat = await stat(sourcePath);
  const shrinkResponse = await fetchImpl(API_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: authHeader(apiKey),
      "Content-Type": "application/octet-stream"
    },
    body: input
  });

  await assertTinifyOk(shrinkResponse);
  const outputLocation = shrinkResponse.headers.get("location");
  if (!outputLocation) {
    throw new TinifyApiError("Tinify response did not include an output location.", {
      status: shrinkResponse.status
    });
  }

  const finalResponse = format === "same"
    ? await downloadOptimized(outputLocation, { apiKey, fetchImpl })
    : await convertOptimized(outputLocation, { apiKey, format, background, fetchImpl });

  await assertTinifyOk(finalResponse);

  const outputBuffer = Buffer.from(await finalResponse.arrayBuffer());
  const contentType = normalizeContentType(finalResponse.headers.get("content-type"));
  const count = finalResponse.headers.get("compression-count")
    || shrinkResponse.headers.get("compression-count");

  return {
    buffer: outputBuffer,
    contentType,
    inputBytes: inputStat.size,
    outputBytes: outputBuffer.byteLength,
    compressionCount: count === null ? null : Number(count)
  };
}

async function downloadOptimized(
  outputLocation: string,
  { apiKey, fetchImpl }: { apiKey: string; fetchImpl: typeof fetch }
): Promise<Response> {
  return fetchImpl(outputLocation, {
    method: "GET",
    headers: {
      Authorization: authHeader(apiKey)
    }
  });
}

async function convertOptimized(
  outputLocation: string,
  {
    apiKey,
    format,
    background,
    fetchImpl
  }: {
    apiKey: string;
    format: Exclude<OutputFormat, "same">;
    background: string | null;
    fetchImpl: typeof fetch;
  }
): Promise<Response> {
  const convertType = FORMAT_TO_MIME.get(format);
  if (!convertType) {
    throw new TinifyApiError(`Unsupported conversion format: ${format}`);
  }

  const payload: {
    convert: { type: string };
    transform?: { background: string };
  } = {
    convert: {
      type: convertType
    }
  };

  if (background) {
    payload.transform = { background };
  }

  return fetchImpl(outputLocation, {
    method: "POST",
    headers: {
      Authorization: authHeader(apiKey),
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
}

function authHeader(apiKey: string): string {
  return `Basic ${Buffer.from(`api:${apiKey}`).toString("base64")}`;
}

async function assertTinifyOk(response: Response): Promise<void> {
  if (response.ok) {
    return;
  }

  const parsed = await parseErrorResponse(response);
  const detail = parsed.message || response.statusText || "Tinify API request failed.";
  const code = parsed.error;
  const prefix = code ? `${code}: ` : "";
  const errorOptions: { status: number; code?: string } = { status: response.status };
  if (code) {
    errorOptions.code = code;
  }
  throw new TinifyApiError(`${prefix}${detail}`, errorOptions);
}

async function parseErrorResponse(response: Response): Promise<TinifyErrorResponse> {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json() as TinifyErrorResponse;
    } catch {
      return {};
    }
  }

  try {
    const text = await response.text();
    return text ? { message: text } : {};
  } catch {
    return {};
  }
}
