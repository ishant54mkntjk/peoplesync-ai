// Direct browser-to-Blob upload (used when the server runs on Vercel with private Blob storage).
// The file never passes through the API function, so Vercel's 4.5 MB request limit doesn't apply.
// The API only issues a short-lived, single-file upload token, and only to signed-in HR users.
import { upload } from "@vercel/blob/client";

const TYPES = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

export async function uploadPresentation(file, onProgress) {
  const ext = file.name.split(".").pop().toLowerCase();
  const base =
    file.name
      .slice(0, -(ext.length + 1))
      .normalize("NFKD")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/\.{2,}/g, ".")
      .replace(/^[^A-Za-z0-9]+/, "")
      .slice(0, 80) || "presentation";
  try {
    return await upload(`presentations/${base}.${ext}`, file, {
      access: "private",
      handleUploadUrl: "/api/uploads/blob",
      contentType: TYPES[ext],
      onUploadProgress: ({ percentage }) => onProgress?.(Math.round(percentage)),
    });
  } catch (e) {
    const msg = String(e?.message || e).replace(/^Vercel Blob: /, "");
    throw new Error(/client token/i.test(msg) ? "The server did not authorize this upload. Sign in as HR and check the Blob storage settings." : `Upload to file storage failed: ${msg}`);
  }
}
