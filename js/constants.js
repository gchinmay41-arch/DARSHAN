/**
 * GreenConnect Bengaluru — Shared Constants & Formatting Helpers
 */

export const CATEGORIES = [
  "Damaged or fallen tree",
  "Dry or unhealthy plant",
  "Damaged or neglected planter",
  "Litter near a green space",
  "Blocked or damaged tree pit",
  "Watering or maintenance concern",
  "Other urban greening issue",
];

export const CATEGORY_ICONS = {
  "Damaged or fallen tree": "🌳",
  "Dry or unhealthy plant": "🥀",
  "Damaged or neglected planter": "🪴",
  "Litter near a green space": "🗑️",
  "Blocked or damaged tree pit": "🚧",
  "Watering or maintenance concern": "💧",
  "Other urban greening issue": "🌿",
};

export const STATUSES = [
  "Submitted",
  "Under Review",
  "Verified",
  "Action Planned",
  "Resolved",
  "Closed",
];

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_UPDATE_PHOTOS = 4;
export const MAX_VOLUNTEER_ACTIVE_REPORTS = 5;
export const MAX_RESIDENT_REPORTS_PER_DAY = 5;
export const STALE_ACCEPTANCE_DAYS = 14;
export const PHOTO_BUCKET = "greenconnect-photos";

export function statusCssClass(status) {
  return "status-" + String(status || "Submitted").replace(/\s+/g, "-");
}

export function formatDate(isoString) {
  if (!isoString) return "—";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return String(isoString);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(isoString) {
  if (!isoString) return "—";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return String(isoString);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatVolunteerPublic(username) {
  return `Volunteer: ${username} (name not verified)`;
}

export function formatAdminPublic(username) {
  return `Admin: ${username}`;
}

export function daysSince(isoString) {
  if (!isoString) return 0;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

