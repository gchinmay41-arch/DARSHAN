/**
 * GreenConnect Bengaluru — Security, Escaping, Validation, CSV & Image Hygiene
 */

import { ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES, CATEGORIES } from "./constants.js";

/**
 * Strictly escape untrusted text before inserting into HTML.
 */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Validate image URLs before rendering in <img src="...">.
 */
export function safeUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "blob:") {
      return parsed.href;
    }
    return "";
  } catch {
    return "";
  }
}

/**
 * Validate report submission fields client-side (also enforced in Postgres).
 */
export function validateReportInput(data) {
  const errors = [];
  const title = String(data.title || "").trim();
  const category = String(data.category || "").trim();
  const description = String(data.description || "").trim();
  const locationText = String(data.location_text || "").trim();

  if (title.length < 4 || title.length > 120) {
    errors.push("Title must be between 4 and 120 characters.");
  }
  if (!CATEGORIES.includes(category)) {
    errors.push("Please select a valid category.");
  }
  if (description.length < 10 || description.length > 2000) {
    errors.push("Description must be between 10 and 2000 characters.");
  }
  if (locationText.length < 3 || locationText.length > 200) {
    errors.push("Location or area name must be between 3 and 200 characters.");
  }
  if (!data.public_photo_consent) {
    errors.push('You must agree to: "I agree this photo and location description may be shown publicly".');
  }
  if (!data.no_faces_consent) {
    errors.push('You must confirm: "No faces or private property in the photo."');
  }

  const hasLat = data.latitude !== null && data.latitude !== undefined && data.latitude !== "";
  const hasLng = data.longitude !== null && data.longitude !== undefined && data.longitude !== "";
  if (hasLat !== hasLng) {
    errors.push("Provide both latitude and longitude, or leave both blank.");
  } else if (hasLat && hasLng) {
    const lat = Number(data.latitude);
    const lng = Number(data.longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      errors.push("Latitude must be between -90 and 90.");
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      errors.push("Longitude must be between -180 and 180.");
    }
  }

  return errors;
}

/**
 * Validate volunteer progress update input.
 */
export function validateProgressInput({ notes, visited, fileCount }) {
  const errors = [];
  const trimmed = String(notes || "").trim();
  if (trimmed.length < 5 || trimmed.length > 2000) {
    errors.push("Notes or instructions must be between 5 and 2000 characters.");
  }
  if (!visited) {
    errors.push('You must tick "I visited this location" for each update.');
  }
  if (fileCount > 4) {
    errors.push("You can attach at most 4 photos per progress update.");
  }
  return errors;
}

/**
 * Validate a photo file before stripping metadata & uploading.
 */
export function validatePhotoFile(file) {
  if (!file) return "No file selected.";
  const ext = (file.name || "").split(".").pop()?.toLowerCase() || "";
  const allowedExts = ["jpg", "jpeg", "png", "webp"];
  if (!ALLOWED_PHOTO_TYPES.includes(file.type) || !allowedExts.includes(ext)) {
    return `Unsupported file type (${file.name}). Only JPG, PNG, or WebP images are allowed.`;
  }
  if (file.size <= 0) {
    return `File is empty (${file.name}).`;
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return `File is too large (${file.name}). Maximum size is 5 MB.`;
  }
  return null;
}

/**
 * Re-encode an image in the browser via <canvas> to completely strip EXIF, IPTC,
 * XMP, and GPS location metadata before upload.
 */
export async function stripImageMetadataAndReencode(file, maxDimension = 1600, quality = 0.86) {
  const validationError = validatePhotoFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const outputType = file.type === "image/png" ? "image/png" : file.type === "image/webp" ? "image/webp" : "image/jpeg";
  const outputExt = outputType === "image/png" ? "png" : outputType === "image/webp" ? "webp" : "jpg";

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode image: ${file.name}`));
      el.src = bitmapUrl;
    });

    let { naturalWidth: w, naturalHeight: h } = img;
    if (w > maxDimension || h > maxDimension) {
      const scale = maxDimension / Math.max(w, h);
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Browser canvas is unavailable for stripping image metadata.");
    }
    ctx.drawImage(img, 0, 0, w, h);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Failed to re-encode image."))),
        outputType,
        outputType === "image/png" ? undefined : quality
      );
    });

    if (blob.size > MAX_PHOTO_BYTES) {
      // Fallback second compression pass for very dense images
      const smallerBlob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Failed to compress image below 5 MB."))),
          "image/jpeg",
          0.72
        );
      });
      if (smallerBlob.size > MAX_PHOTO_BYTES) {
        throw new Error("Image exceeds 5 MB even after re-encoding.");
      }
      return {
        blob: smallerBlob,
        mimeType: "image/jpeg",
        ext: "jpg",
        size: smallerBlob.size,
      };
    }

    return {
      blob,
      mimeType: outputType,
      ext: outputExt,
      size: blob.size,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

/**
 * Neutralize spreadsheet formula injection when exporting CSV.
 */
export function csvCell(value) {
  let str = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Build a CSV string from header columns and row arrays.
 */
export function buildCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(","));
  }
  return lines.join("\r\n");
}

/**
 * Trigger a browser download for CSV content.
 */
export function downloadCsv(filename, csvText) {
  const blob = new Blob(["\uFEFF" + csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

