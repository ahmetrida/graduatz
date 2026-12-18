export const formats = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/webp": "WebP",
  "application/pdf": "PDF",
} as const;

export type SupportedType = keyof typeof formats;

function matchesSignature(type: SupportedType, bytes: Uint8Array) {
  const startsWith = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  const header = String.fromCharCode(...bytes);
  switch (type) {
    case "image/png": return startsWith([137, 80, 78, 71, 13, 10, 26, 10]);
    case "image/jpeg": return startsWith([255, 216, 255]);
    case "image/webp": return header.startsWith("RIFF") && header.slice(8, 12) === "WEBP";
    case "application/pdf": return header.startsWith("%PDF-");
  }
}

export async function validateFile(file: File) {
  if (file.size > 5_000_000) return "Choose a file of 5 MB or less.";
  if (!Object.hasOwn(formats, file.type)) return "Choose a PNG, JPEG, WebP or PDF file.";
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return matchesSignature(file.type as SupportedType, bytes) ? "" : "The file contents do not match its type.";
}
