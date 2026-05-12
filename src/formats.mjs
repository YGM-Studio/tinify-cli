export const SUPPORTED_FORMATS = new Set(["same", "webp", "avif", "jpeg", "png", "smallest"]);

export const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  ".avif",
  ".jpeg",
  ".jpg",
  ".png",
  ".webp"
]);

export const FORMAT_TO_MIME = new Map([
  ["webp", "image/webp"],
  ["avif", "image/avif"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["smallest", "*/*"]
]);

export const MIME_TO_EXTENSION = new Map([
  ["image/avif", ".avif"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);

export const FORMAT_TO_EXTENSION = new Map([
  ["avif", ".avif"],
  ["jpeg", ".jpg"],
  ["png", ".png"],
  ["webp", ".webp"]
]);

export function normalizeContentType(contentType) {
  return String(contentType || "").split(";")[0].trim().toLowerCase();
}
