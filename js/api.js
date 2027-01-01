/**
 * GreenConnect Bengaluru — Data & Storage API Layer
 * Every write/read hits live Supabase Postgres, Storage, and RPCs.
 * Never simulates saving, login, or permissions when unconfigured.
 */

import { PHOTO_BUCKET } from "./constants.js";
import {
  isBackendConfigured,
  getConfig,
  getResidentClient,
  getRoleClient,
  getReadClient,
} from "./supabaseClient.js";
import { stripImageMetadataAndReencode } from "./security.js";

function requireBackend() {
  if (!isBackendConfigured()) {
    throw new Error("Backend is not connected yet. Configure Supabase in config.js first.");
  }
}

export function getPhotoPublicUrl(storagePath) {
  if (!storagePath) return "";
  const { url } = getConfig();
  if (!url) return "";
  return `${url}/storage/v1/object/public/${PHOTO_BUCKET}/${storagePath}`;
}

/**
 * Load all non-deleted public reports with active acceptance & thumbnail photo.
 */
export async function fetchPublicReports() {
  requireBackend();
  const client = getReadClient();

  const [reportsRes, acceptRes, photosRes, updatesRes] = await Promise.all([
    client
      .from("public_reports")
      .select("*")
      .order("submitted_at", { ascending: false }),
    client
      .from("acceptances")
      .select("id, report_id, volunteer_username, accepted_at, active")
      .eq("active", true),
    client
      .from("photo_records")
      .select("report_id, progress_update_id, storage_path")
      .is("progress_update_id", null)
      .eq("is_deleted", false),
    client
      .from("progress_updates")
      .select("report_id, created_at")
      .eq("is_deleted", false)
      .order("created_at", { ascending: false }),
  ]);

  if (reportsRes.error) throw new Error(reportsRes.error.message);

  const acceptMap = new Map();
  for (const a of acceptRes.data || []) {
    acceptMap.set(a.report_id, a);
  }

  const thumbMap = new Map();
  for (const p of photosRes.data || []) {
    thumbMap.set(p.report_id, getPhotoPublicUrl(p.storage_path));
  }

  const lastUpdateMap = new Map();
  for (const u of updatesRes.data || []) {
    if (!lastUpdateMap.has(u.report_id)) {
      lastUpdateMap.set(u.report_id, u.created_at);
    }
  }

  return (reportsRes.data || []).map((r) => ({
    ...r,
    acceptance: acceptMap.get(r.id) || null,
    thumbnailUrl: thumbMap.get(r.id) || "",
    lastProgressAt: lastUpdateMap.get(r.id) || null,
  }));
}

/**
 * Fetch full details for one report (supports UUID or report_code).
 */
export async function fetchReportDetail(idOrCode) {
  requireBackend();
  const client = getReadClient();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);

  const roleClient = getRoleClient();
  const queryClient = roleClient ? client : getResidentClient();

  let q = queryClient.from("public_reports").select("*");
  q = isUuid ? q.eq("id", idOrCode) : q.eq("report_code", idOrCode);
  let { data: report, error } = await q.maybeSingle();

  // If admin is viewing a soft-deleted report, fall back to full reports table
  if (!report && !error && roleClient) {
    let aq = roleClient.from("reports").select(
      "id, report_code, title, category, description, location_text, latitude, longitude, is_approximate, date_noticed, submitted_at, status, admin_note, public_photo_consent, no_faces_consent, is_deleted, deleted_at, deleted_by, is_demo"
    );
    aq = isUuid ? aq.eq("id", idOrCode) : aq.eq("report_code", idOrCode);
    const adminRes = await aq.maybeSingle();
    report = adminRes.data;
    error = adminRes.error;
  }

  if (error) throw new Error(error.message);
  if (!report) return null;

  const [acceptRes, updatesRes, historyRes, photosRes] = await Promise.all([
    queryClient
      .from("acceptances")
      .select("*")
      .eq("report_id", report.id)
      .order("accepted_at", { ascending: false }),
    queryClient
      .from("progress_updates")
      .select("*")
      .eq("report_id", report.id)
      .eq("is_deleted", false)
      .order("created_at", { ascending: false }),
    queryClient
      .from("status_history")
      .select("*")
      .eq("report_id", report.id)
      .order("changed_at", { ascending: false }),
    queryClient
      .from("photo_records")
      .select("*")
      .eq("report_id", report.id)
      .eq("is_deleted", false)
      .order("uploaded_at", { ascending: true }),
  ]);

  const photos = (photosRes.data || []).map((p) => ({
    ...p,
    url: getPhotoPublicUrl(p.storage_path),
  }));

  const reportPhoto = photos.find((p) => !p.progress_update_id) || null;
  const updatePhotosMap = new Map();
  for (const p of photos) {
    if (p.progress_update_id) {
      if (!updatePhotosMap.has(p.progress_update_id)) {
        updatePhotosMap.set(p.progress_update_id, []);
      }
      updatePhotosMap.get(p.progress_update_id).push(p);
    }
  }

  const updates = (updatesRes.data || []).map((u) => ({
    ...u,
    photos: updatePhotosMap.get(u.id) || [],
  }));

  const activeAcceptance = (acceptRes.data || []).find((a) => a.active) || null;

  return {
    report,
    activeAcceptance,
    acceptanceHistory: acceptRes.data || [],
    updates,
    statusHistory: historyRes.data || [],
    reportPhoto,
  };
}

/**
 * Resident: fetch their own reports (read-only).
 */
export async function fetchMyReports(userId) {
  requireBackend();
  const client = getResidentClient();
  const { data: reports, error } = await client
    .from("reports")
    .select("id, report_code, title, category, location_text, submitted_at, status, is_deleted, is_demo")
    .eq("reported_by_user_id", userId)
    .order("submitted_at", { ascending: false });

  if (error) throw new Error(error.message);
  if (!reports || reports.length === 0) return [];

  const ids = reports.map((r) => r.id);
  const [acceptRes, updatesRes] = await Promise.all([
    client.from("acceptances").select("report_id, volunteer_username, accepted_at, active").in("report_id", ids).eq("active", true),
    client.from("progress_updates").select("report_id, volunteer_username, notes, created_at").in("report_id", ids).eq("is_deleted", false).order("created_at", { ascending: false }),
  ]);

  const accMap = new Map();
  for (const a of acceptRes.data || []) accMap.set(a.report_id, a);

  const updMap = new Map();
  for (const u of updatesRes.data || []) {
    if (!updMap.has(u.report_id)) updMap.set(u.report_id, []);
    updMap.get(u.report_id).push(u);
  }

  return reports.map((r) => ({
    ...r,
    acceptance: accMap.get(r.id) || null,
    updates: updMap.get(r.id) || [],
  }));
}

/**
 * Resident: submit a new report (+ optional EXIF-stripped photo upload).
 */
export async function submitResidentReport(formData, photoFile) {
  requireBackend();
  const client = getResidentClient();
  const { data: sessionData } = await client.auth.getSession();
  const user = sessionData?.session?.user;
  if (!user) throw new Error("Please sign in with Google to submit a report.");

  // Pre-validate & re-encode photo BEFORE inserting report so bad files don't leave orphan records
  let cleanPhoto = null;
  if (photoFile) {
    cleanPhoto = await stripImageMetadataAndReencode(photoFile);
  }

  const insertPayload = {
    title: formData.title.trim(),
    category: formData.category,
    description: formData.description.trim(),
    location_text: formData.location_text.trim(),
    latitude: formData.latitude !== "" && formData.latitude !== null ? Number(formData.latitude) : null,
    longitude: formData.longitude !== "" && formData.longitude !== null ? Number(formData.longitude) : null,
    is_approximate: Boolean(formData.is_approximate),
    date_noticed: formData.date_noticed || null,
    public_photo_consent: Boolean(formData.public_photo_consent),
    no_faces_consent: Boolean(formData.no_faces_consent),
    reported_by_user_id: user.id,
  };

  const { data: created, error } = await client
    .from("reports")
    .insert(insertPayload)
    .select("id, report_code")
    .single();

  if (error) throw new Error(error.message);

  if (cleanPhoto) {
    const fileName = `${crypto.randomUUID()}.${cleanPhoto.ext}`;
    const storagePath = `reports/${created.id}/${fileName}`;
    const uploadRes = await client.storage
      .from(PHOTO_BUCKET)
      .upload(storagePath, cleanPhoto.blob, {
        contentType: cleanPhoto.mimeType,
        upsert: false,
      });

    if (uploadRes.error) {
      throw new Error(`Report ${created.report_code} saved, but photo upload failed: ${uploadRes.error.message}`);
    }

    const photoInsert = await client.from("photo_records").insert({
      report_id: created.id,
      progress_update_id: null,
      storage_path: storagePath,
      mime_type: cleanPhoto.mimeType,
      file_size_bytes: cleanPhoto.size,
      uploaded_by_role: "resident",
    });

    if (photoInsert.error) {
      throw new Error(`Report ${created.report_code} saved, but photo record failed: ${photoInsert.error.message}`);
    }
  }

  return created;
}

/**
 * Volunteer: accept an open report.
 */
export async function volunteerAcceptReport(reportId, username) {
  requireBackend();
  const client = getRoleClient();
  if (!client) throw new Error("Volunteer login required.");

  const { error } = await client.from("acceptances").insert({
    report_id: reportId,
    volunteer_username: username,
    active: true,
  });
  if (error) throw new Error(error.message);
}

/**
 * Volunteer: withdraw from an accepted report.
 */
export async function volunteerWithdrawReport(reportId) {
  requireBackend();
  const client = getRoleClient();
  if (!client) throw new Error("Volunteer login required.");

  const { error } = await client.rpc("volunteer_withdraw", { p_report_id: reportId });
  if (error) throw new Error(error.message);
}

/**
 * Volunteer: post a progress update with up to 4 EXIF-stripped photos.
 */
export async function volunteerPostProgress({ reportId, username, notes, visited, files }) {
  requireBackend();
  const client = getRoleClient();
  if (!client) throw new Error("Volunteer login required.");

  // Strip EXIF/GPS from all selected photos before insert
  const cleanPhotos = [];
  for (const file of files || []) {
    cleanPhotos.push(await stripImageMetadataAndReencode(file));
  }

  const { data: updateRow, error } = await client
    .from("progress_updates")
    .insert({
      report_id: reportId,
      volunteer_username: username,
      notes: notes.trim(),
      visited_location: Boolean(visited),
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);

  for (const p of cleanPhotos) {
    const fileName = `${crypto.randomUUID()}.${p.ext}`;
    const storagePath = `updates/${reportId}/${fileName}`;
    const uploadRes = await client.storage
      .from(PHOTO_BUCKET)
      .upload(storagePath, p.blob, {
        contentType: p.mimeType,
        upsert: false,
      });

    if (uploadRes.error) {
      throw new Error(`Progress saved, but a photo upload failed: ${uploadRes.error.message}`);
    }

    const recRes = await client.from("photo_records").insert({
      report_id: reportId,
      progress_update_id: updateRow.id,
      storage_path: storagePath,
      mime_type: p.mimeType,
      file_size_bytes: p.size,
      uploaded_by_role: "volunteer",
    });

    if (recRes.error) {
      throw new Error(`Progress saved, but photo record failed: ${recRes.error.message}`);
    }
  }

  return updateRow;
}

// ============================================================================
// ADMIN API (all enforced by Postgres RLS & SECURITY DEFINER checks)
// ============================================================================

export async function adminFetchAllData() {
  requireBackend();
  const client = getRoleClient();
  if (!client) throw new Error("Admin login required.");

  const [reportsRes, acceptRes, updatesRes, historyRes, logsRes, usersRes, volsRes] = await Promise.all([
    client.from("reports").select("id, report_code, title, category, description, location_text, latitude, longitude, is_approximate, date_noticed, submitted_at, status, admin_note, is_deleted, deleted_at, deleted_by, is_demo").order("submitted_at", { ascending: false }),
    client.from("acceptances").select("*").order("accepted_at", { ascending: false }),
    client.from("progress_updates").select("*").order("created_at", { ascending: false }),
    client.from("status_history").select("*").order("changed_at", { ascending: false }),
    client.from("activity_log").select("*").order("created_at", { ascending: false }).limit(300),
    client.rpc("admin_list_users"),
    client.rpc("admin_list_volunteers"),
  ]);

  if (reportsRes.error) throw new Error(reportsRes.error.message);
  if (logsRes.error) throw new Error(logsRes.error.message);
  if (usersRes.error) throw new Error(usersRes.error.message);
  if (volsRes.error) throw new Error(volsRes.error.message);

  return {
    reports: reportsRes.data || [],
    acceptances: acceptRes.data || [],
    updates: updatesRes.data || [],
    statusHistory: historyRes.data || [],
    activityLog: logsRes.data || [],
    users: usersRes.data || [],
    volunteers: volsRes.data || [],
  };
}

export async function adminChangeStatus(reportId, newStatus, note) {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_change_status", {
    p_report_id: reportId,
    p_new_status: newStatus,
    p_note: note || null,
  });
  if (error) throw new Error(error.message);
}

export async function adminAssignAcceptance(reportId, volunteerUsername) {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_assign_acceptance", {
    p_report_id: reportId,
    p_volunteer_username: volunteerUsername,
  });
  if (error) throw new Error(error.message);
}

export async function adminRevokeAcceptance(reportId) {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_revoke_acceptance", { p_report_id: reportId });
  if (error) throw new Error(error.message);
}

export async function adminSoftDeleteReport(reportId) {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_soft_delete_report", { p_report_id: reportId });
  if (error) throw new Error(error.message);
}

export async function adminRestoreReport(reportId) {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_restore_report", { p_report_id: reportId });
  if (error) throw new Error(error.message);
}

export async function adminPermanentDeleteReport(reportId) {
  requireBackend();
  const client = getRoleClient();
  // Remove the image files first: deleting database rows does not delete Storage objects.
  const photos = await client.from("photo_records").select("storage_path").eq("report_id", reportId);
  if (photos.error) throw new Error(photos.error.message);
  if (photos.data.length) {
    const removed = await client.storage.from(PHOTO_BUCKET).remove(photos.data.map((p) => p.storage_path));
    if (removed.error) throw new Error(removed.error.message);
  }
  const { error } = await client.rpc("admin_permanent_delete_report", { p_report_id: reportId });
  if (error) throw new Error(error.message);
}

export async function adminDeleteProgressUpdate(updateId) {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_delete_progress_update", { p_update_id: updateId });
  if (error) throw new Error(error.message);
}

export async function adminSetVolunteerBlocked(username, blocked, reason = "") {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_set_volunteer_blocked", {
    p_username: username,
    p_blocked: blocked,
    p_reason: reason || null,
  });
  if (error) throw new Error(error.message);
}

export async function adminSetUserBlocked(userId, blocked, reason = "") {
  requireBackend();
  const client = getRoleClient();
  const { error } = await client.rpc("admin_set_user_blocked", {
    p_user_id: userId,
    p_blocked: blocked,
    p_reason: reason || null,
  });
  if (error) throw new Error(error.message);
}

export async function adminLoadDemoData() {
  requireBackend();
  const client = getRoleClient();
  const { data, error } = await client.rpc("admin_load_demo_data");
  if (error) throw new Error(error.message);
  return data;
}

export async function adminDeleteDemoData() {
  requireBackend();
  const client = getRoleClient();
  const { data, error } = await client.rpc("admin_delete_demo_data");
  if (error) throw new Error(error.message);
  return data;
}

