/** Next truncates larger bodies once a proxy is in front of the route. */
export const MAX_COVER_BYTES = 9 * 1024 * 1024;

const SIGNATURES: [string, number[]][] = [
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47]],
  ["image/webp", [0x52, 0x49, 0x46, 0x46]],
];

/** The raster type the bytes actually are, or null. A declared MIME type is not to be trusted. */
export function imageType(data: Uint8Array): string | null {
  const match = SIGNATURES.find(([, bytes]) => bytes.every((b, i) => data[i] === b));
  if (!match) return null;
  // RIFF also holds audio and video
  if (match[0] === "image/webp" && String.fromCharCode(...data.subarray(8, 12)) !== "WEBP") return null;
  return match[0];
}
