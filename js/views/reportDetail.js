/**
 * Report Details View
 * Always displays THREE clearly separate labelled blocks:
 *   1. Community report
 *   2. Volunteer progress
 *   3. Admin update
 * Never merges them.
 */
import {
  CATEGORY_ICONS,
  statusCssClass,
  formatDate,
  formatDateTime,
  formatVolunteerPublic,
  formatAdminPublic,
  MAX_UPDATE_PHOTOS,
} from "../constants.js";
import { escapeHtml, safeUrl, validateProgressInput, validatePhotoFile } from "../security.js";
import {
  fetchReportDetail,
  volunteerAcceptReport,
  volunteerWithdrawReport,
  volunteerPostProgress,
} from "../api.js";
import { getAuthState } from "../auth.js";
import { isBackendConfigured } from "../supabaseClient.js";

export async function renderReportDetail(container, ctx, idOrCode) {
  container.innerHTML = `<div class="loading-state">Loading report details...</div>`;

  if (!isBackendConfigured()) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Backend not connected</h3>
        <p>Connect Supabase in <code>config.js</code> to load report details.</p>
        <a href="#/reports" class="btn btn-secondary">Back to Reports</a>
      </div>
    `;
    return;
  }

  let detail;
  try {
    detail = await fetchReportDetail(decodeURIComponent(idOrCode));
  } catch (err) {
    container.innerHTML = `<div class="alert alert-error">Could not load report: ${escapeHtml(err.message)}</div>`;
    return;
  }

  if (!detail) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Report not found</h3>
        <p>This report may not exist or may have been removed by an admin.</p>
        <a href="#/reports" class="btn btn-primary">Browse Reports</a>
      </div>
    `;
    return;
  }

  const { report, activeAcceptance, updates, statusHistory, reportPhoto } = detail;
  const auth = getAuthState();
  const isVol = auth.role === "volunteer";
  const isCurrentHolder =
    isVol &&
    activeAcceptance &&
    activeAcceptance.volunteer_username.trim().toLowerCase() === auth.username.trim().toLowerCase();

  const coordsText =
    typeof report.latitude === "number" && typeof report.longitude === "number"
      ? `${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}${report.is_approximate ? " (Approximate)" : ""}`
      : "No coordinates supplied";

  container.innerHTML = `
    <div style="margin-bottom:0.85rem;">
      <a href="#/reports" class="small">&larr; Back to all reports</a>
    </div>

    <div class="page-header" style="margin-bottom:0.75rem;">
      <div>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap; align-items:center; margin-bottom:0.4rem;">
          <span class="report-code">${escapeHtml(report.report_code)}</span>
          <span class="badge ${statusCssClass(report.status)}">${escapeHtml(report.status)}</span>
          <span class="badge ${activeAcceptance ? "badge-accepted" : "badge-open"}">${activeAcceptance ? "Accepted" : "Open"}</span>
          ${report.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}
          ${report.is_deleted ? `<span class="badge badge-danger">Soft-deleted</span>` : ""}
        </div>
        <h1>${escapeHtml(report.title)}</h1>
      </div>
    </div>

    <div id="detail-action-feedback"></div>

    <!-- BLOCK 1: COMMUNITY REPORT -->
    <section class="detail-block detail-block-community" aria-labelledby="blk-community">
      <span class="detail-block-label" id="blk-community">Community report</span>
      <p class="muted small">Reported by a resident · Submitted ${escapeHtml(formatDateTime(report.submitted_at))}</p>

      <div class="kv-grid">
        <div class="kv-item">
          <small>Category</small>
          <strong>${CATEGORY_ICONS[report.category] || "🌿"} ${escapeHtml(report.category)}</strong>
        </div>
        <div class="kv-item">
          <small>Location</small>
          <strong>${escapeHtml(report.location_text)}</strong>
        </div>
        <div class="kv-item">
          <small>Map coordinates</small>
          <strong>${escapeHtml(coordsText)}</strong>
        </div>
        <div class="kv-item">
          <small>Date noticed</small>
          <strong>${report.date_noticed ? escapeHtml(formatDate(report.date_noticed)) : "Not specified"}</strong>
        </div>
      </div>

      <h3>Description</h3>
      <p style="white-space:pre-wrap;">${escapeHtml(report.description)}</p>

      <h3>Photo</h3>
      ${reportPhoto
        ? `<img class="detail-photo" src="${escapeHtml(safeUrl(reportPhoto.url))}" alt="Community report photo for ${escapeHtml(report.title)}" />`
        : `<p class="muted">No photo provided</p>`}
    </section>

    <!-- BLOCK 2: VOLUNTEER PROGRESS -->
    <section class="detail-block detail-block-volunteer" aria-labelledby="blk-volunteer">
      <span class="detail-block-label" id="blk-volunteer">Volunteer progress</span>

      <p>
        <strong>Current status of acceptance:</strong>
        ${activeAcceptance
          ? `Accepted by ${escapeHtml(formatVolunteerPublic(activeAcceptance.volunteer_username))}, ${escapeHtml(formatDate(activeAcceptance.accepted_at))}`
          : "Open — no volunteer has accepted this report yet."}
      </p>

      ${isVol && !activeAcceptance && !report.is_deleted ? `
        <div style="margin:0.85rem 0;">
          <button type="button" id="btn-accept-report" class="btn btn-teal">Accept this report</button>
          <p class="muted small" style="margin-top:0.35rem;">Volunteers can hold at most 5 accepted reports at once. Accepting does not change report status.</p>
        </div>
      ` : ""}

      ${isCurrentHolder && !report.is_deleted ? `
        <div class="card" style="background:#f5faf9; border-color:#b8dcdb; margin:0.9rem 0;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
            <h3 style="margin:0;">Post a progress update</h3>
            <button type="button" id="btn-withdraw-report" class="btn btn-outline-danger btn-sm">Withdraw from report</button>
          </div>
          <form id="detail-progress-form" style="margin-top:0.75rem;" novalidate>
            <label class="field">
              <span>Notes or instructions *</span>
              <textarea id="dp-notes" maxlength="2000" required placeholder="Share what you observed or did during your visit..."></textarea>
            </label>
            <label class="field">
              <span>Photos (optional, up to ${MAX_UPDATE_PHOTOS} — JPG, PNG, WebP, max 5 MB each)</span>
              <input type="file" id="dp-photos" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" />
            </label>
            <p class="field-hint">Photos are re-encoded in your browser before upload to strip GPS and metadata.</p>
            <label class="checkbox-field">
              <input type="checkbox" id="dp-visited" required />
              <span>I visited this location *</span>
            </label>
            <button type="submit" id="dp-submit" class="btn btn-teal">Post Progress Update</button>
          </form>
        </div>
      ` : ""}

      <h3 style="margin-top:1rem;">Updates (${updates.length}, newest first)</h3>
      ${updates.length === 0
        ? `<p class="muted">No volunteer progress updates posted yet.</p>`
        : updates.map((u) => `
          <article class="update-card">
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.4rem;">
              <strong>${escapeHtml(formatVolunteerPublic(u.volunteer_username))}</strong>
              <span class="muted small">${escapeHtml(formatDateTime(u.created_at))}</span>
            </div>
            <p style="white-space:pre-wrap; margin-bottom:0.3rem;">${escapeHtml(u.notes)}</p>
            <p class="muted small" style="margin:0;">Site visit confirmed by volunteer.</p>
            ${u.photos.length > 0 ? `
              <div class="update-photos">
                ${u.photos.map((p) => `<a href="${escapeHtml(safeUrl(p.url))}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(safeUrl(p.url))}" alt="Volunteer progress photo" loading="lazy" /></a>`).join("")}
              </div>
            ` : ""}
          </article>
        `).join("")}
    </section>

    <!-- BLOCK 3: ADMIN UPDATE -->
    <section class="detail-block detail-block-admin" aria-labelledby="blk-admin">
      <span class="detail-block-label" id="blk-admin">Admin update</span>

      <p>
        <strong>Current status:</strong>
        <span class="badge ${statusCssClass(report.status)}">${escapeHtml(report.status)}</span>
      </p>
      <p class="muted small">
        Note: "Verified" means a project Admin reviewed the report — it is not official or government verification.
        Reports are never forwarded to BBMP or any civic authority.
      </p>

      ${report.admin_note ? `
        <div class="card" style="background:#fffdf7; border-color:#eed9ad; margin:0.75rem 0;">
          <small class="muted" style="font-weight:700; text-transform:uppercase;">Latest Admin Note</small>
          <p style="white-space:pre-wrap; margin:0.25rem 0 0;">${escapeHtml(report.admin_note)}</p>
        </div>
      ` : ""}

      <h3 style="margin-top:0.9rem;">Status History</h3>
      ${statusHistory.length === 0
        ? `<p class="muted">No status changes recorded yet (initial status: Submitted).</p>`
        : `<ul class="history-list">
            ${statusHistory.map((h) => `
              <li>
                <strong>${escapeHtml(h.previous_status || "None")} &rarr; ${escapeHtml(h.new_status)}</strong>
                <span class="muted small"> · ${escapeHtml(formatAdminPublic(h.admin_username))} · ${escapeHtml(formatDateTime(h.changed_at))}</span>
                ${h.note ? `<div class="small" style="margin-top:0.2rem;">${escapeHtml(h.note)}</div>` : ""}
              </li>
            `).join("")}
          </ul>`}
    </section>
  `;

  const fb = container.querySelector("#detail-action-feedback");

  container.querySelector("#btn-accept-report")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = "Accepting...";
    try {
      await volunteerAcceptReport(report.id, auth.username);
      ctx.toast("Report accepted!", "success");
      renderReportDetail(container, ctx, report.report_code);
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      btn.disabled = false;
      btn.textContent = "Accept this report";
    }
  });

  container.querySelector("#btn-withdraw-report")?.addEventListener("click", async () => {
    ctx.openConfirmModal(
      "Withdraw from this report?",
      "The report will become Open again. Any progress updates you already posted will remain visible.",
      async () => {
        try {
          await volunteerWithdrawReport(report.id);
          ctx.toast("Withdrawn. Report is Open again.", "success");
          renderReportDetail(container, ctx, report.report_code);
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      }
    );
  });

  container.querySelector("#detail-progress-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    fb.innerHTML = "";
    const notes = container.querySelector("#dp-notes").value;
    const visited = container.querySelector("#dp-visited").checked;
    const files = Array.from(container.querySelector("#dp-photos").files || []);

    const errors = validateProgressInput({ notes, visited, fileCount: files.length });
    for (const f of files) {
      const fErr = validatePhotoFile(f);
      if (fErr) errors.push(fErr);
    }
    if (errors.length > 0) {
      fb.innerHTML = `<div class="alert alert-error">${errors.map((x) => escapeHtml(x)).join("<br/>")}</div>`;
      return;
    }

    const submitBtn = container.querySelector("#dp-submit");
    submitBtn.disabled = true;
    submitBtn.textContent = "Uploading & saving...";

    try {
      await volunteerPostProgress({
        reportId: report.id,
        username: auth.username,
        notes,
        visited,
        files,
      });
      ctx.toast("Progress update posted!", "success");
      renderReportDetail(container, ctx, report.report_code);
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      submitBtn.disabled = false;
      submitBtn.textContent = "Post Progress Update";
    }
  });
}

