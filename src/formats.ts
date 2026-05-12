export type OutputFormat = "same" | "webp" | "avif" | "jpeg" | "png" | "smallest";

export type ConvertibleFormat = Exclude<OutputFormat, "same">;

export const SUPPORTED_FORMATS: ReadonlySet<string> = new Set([
  "same",
  "webp",
  "avif",
  "jpeg",
  "png",
  "smallest"
]);

export const SUPPORTED_IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  ".avif",
  ".jpeg",
  ".jpg",
  ".png",
  ".webp"
]);

export const FORMAT_TO_MIME: ReadonlyMap<ConvertibleFormat, string> = new Map([
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["smallest", "*/*"]
]);

export const MIME_TO_EXTENSION: ReadonlyMap<string, string> = new Map([
  ["image/avif", ".avif"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);

export const FORMAT_TO_EXTENSION: ReadonlyMap<Exclude<OutputFormat, "same" | "smallest">, string> = new Map([
  ["avif", ".avif"],
  ["jpeg", ".jpg"],
  ["png", ".png"],
  ["webp", ".webp"]
]);

export function normalizeContentType(contentType: string | null | undefined): string {
  return (String(contentType || "").split(";")[0] || "").trim().toLowerCase();
}
