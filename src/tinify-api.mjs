import { readFile, stat } from "node:fs/promises";
import { FORMAT_TO_MIME, normalizeContentType } from "./formats.mjs";
import { TinifyApiError } from "./errors.mjs";

const API_ENDPOINT = "https://api.tinify.com/shrink";

export async function optimizeImage({ sourcePath, apiKey, format, background, fetchImpl = fetch }) {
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

async function downloadOptimized(outputLocation, { apiKey, fetchImpl }) {
  return fetchImpl(outputLocation, {
    method: "GET",
    headers: {
      Authorization: authHeader(apiKey)
    }
  });
}

async function convertOptimized(outputLocation, { apiKey, format, background, fetchImpl }) {
  const payload = {
    convert: {
      type: FORMAT_TO_MIME.get(format)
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

function authHeader(apiKey) {
  return `Basic ${Buffer.from(`api:${apiKey}`).toString("base64")}`;
}

async function assertTinifyOk(response) {
  if (response.ok) {
    return;
  }

  const parsed = await parseErrorResponse(response);
  const detail = parsed.message || response.statusText || "Tinify API request failed.";
  const code = parsed.error;
  const prefix = code ? `${code}: ` : "";
  throw new TinifyApiError(`${prefix}${detail}`, {
    status: response.status,
    code
  });
}

async function parseErrorResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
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
