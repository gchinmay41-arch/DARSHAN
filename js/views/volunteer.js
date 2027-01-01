/**
 * Volunteer Section View (Volunteer or Admin only)
 * - "Open reports" to accept
 * - "My accepted reports" with progress forms (up to 4 photos, visit tick) & Withdraw button
 */
import {
  statusCssClass,
  formatDate,
  formatVolunteerPublic,
  MAX_VOLUNTEER_ACTIVE_REPORTS,
  MAX_UPDATE_PHOTOS,
} from "../constants.js";
import { escapeHtml, validateProgressInput, validatePhotoFile } from "../security.js";
import {
  fetchPublicReports,
  volunteerAcceptReport,
  volunteerWithdrawReport,
  volunteerPostProgress,
} from "../api.js";
import { getAuthState } from "../auth.js";
import { isBackendConfigured } from "../supabaseClient.js";

export async function renderVolunteer(container, ctx) {
  const auth = getAuthState();

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Volunteer Section</h1>
        <p class="muted">
          Accept open reports (max ${MAX_VOLUNTEER_ACTIVE_REPORTS} held at once), post site-visit updates, or withdraw.
        </p>
      </div>
    </div>
    <div id="vol-body"></div>
  `;

  const body = container.querySelector("#vol-body");

  if (!isBackendConfigured()) {
    body.innerHTML = `<div class="empty-state"><h3>Backend not connected</h3><p>Connect Supabase in <code>config.js</code> to use the volunteer section.</p></div>`;
    return;
  }

  if (auth.role !== "volunteer" && auth.role !== "admin") {
    body.innerHTML = `
      <div class="empty-state">
        <h3>Volunteer or Admin login required</h3>
        <p>Log in with a volunteer username and the volunteer password to accept reports and post progress.</p>
        <button type="button" class="btn btn-primary" id="vol-login-btn">Volunteer Login</button>
      </div>
    `;
    body.querySelector("#vol-login-btn")?.addEventListener("click", () => ctx.openLoginModal("volunteer"));
    return;
  }

  body.innerHTML = `<div class="loading-state">Loading reports...</div>`;

  let reports = [];
  try {
    reports = await fetchPublicReports();
  } catch (err) {
    body.innerHTML = `<div class="alert alert-error">Could not load reports: ${escapeHtml(err.message)}</div>`;
    return;
  }

  const isVolunteer = auth.role === "volunteer";
  const myKey = (auth.username || "").trim().toLowerCase();

  const openReports = reports.filter((r) => !r.acceptance);
  const myAccepted = isVolunteer
    ? reports.filter(
        (r) => r.acceptance && r.acceptance.volunteer_username.trim().toLowerCase() === myKey
      )
    : reports.filter((r) => Boolean(r.acceptance));

  body.innerHTML = `
    ${isVolunteer ? `
      <div class="alert alert-info">
        Signed in as <strong>${escapeHtml(formatVolunteerPublic(auth.username))}</strong>.
        Currently holding <strong>${myAccepted.length} / ${MAX_VOLUNTEER_ACTIVE_REPORTS}</strong> accepted report(s).
      </div>
    ` : `
      <div class="alert alert-info">
        Viewing as <strong>Admin: ${escapeHtml(auth.username)}</strong>. To accept or post as a volunteer, use the Volunteer login or assign reports from the <a href="#/admin">Admin Dashboard</a>.
      </div>
    `}

    <div id="vol-feedback"></div>

    <div class="tab-bar" role="tablist">
      <button type="button" class="tab-btn active" data-vol-tab="open">Open reports (${openReports.length})</button>
      <button type="button" class="tab-btn" data-vol-tab="mine">${isVolunteer ? "My accepted reports" : "All accepted reports"} (${myAccepted.length})</button>
    </div>

    <div id="vol-panel-open">
      ${openReports.length === 0
        ? `<div class="empty-state"><p>No open reports right now.</p></div>`
        : `<div class="reports-grid">
            ${openReports.map((r) => `
              <div class="card" style="margin:0; display:flex; flex-direction:column; gap:0.5rem;">
                <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
                  <span class="report-code">${escapeHtml(r.report_code)}</span>
                  <span class="badge ${statusCssClass(r.status)}">${escapeHtml(r.status)}</span>
                  <span class="badge badge-open">Open</span>
                  ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}
                </div>
                <h3 style="margin:0;">${escapeHtml(r.title)}</h3>
                <p class="muted small" style="margin:0;">${escapeHtml(r.category)} · ${escapeHtml(r.location_text)} · ${escapeHtml(formatDate(r.submitted_at))}</p>
                <div style="display:flex; gap:0.5rem; margin-top:auto; padding-top:0.5rem; flex-wrap:wrap;">
                  ${isVolunteer ? `<button type="button" class="btn btn-teal btn-sm" data-accept-id="${escapeHtml(r.id)}" ${myAccepted.length >= MAX_VOLUNTEER_ACTIVE_REPORTS ? "disabled" : ""}>Accept this report</button>` : ""}
                  <a href="#/reports/${encodeURIComponent(r.report_code)}" class="btn btn-secondary btn-sm">Details</a>
                </div>
              </div>
            `).join("")}
          </div>`}
    </div>

    <div id="vol-panel-mine" class="hidden">
      ${myAccepted.length === 0
        ? `<div class="empty-state"><p>${isVolunteer ? "You haven't accepted any reports yet." : "No reports are currently accepted."}</p></div>`
        : myAccepted.map((r) => `
            <div class="card">
              <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:0.5rem;">
                <div>
                  <span class="report-code">${escapeHtml(r.report_code)}</span>
                  <span class="badge ${statusCssClass(r.status)}">${escapeHtml(r.status)}</span>
                  <span class="badge badge-accepted">Accepted</span>
                  ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}
                  <h3 style="margin-top:0.3rem;">${escapeHtml(r.title)}</h3>
                  <p class="muted small">${escapeHtml(r.category)} · ${escapeHtml(r.location_text)} · Accepted ${escapeHtml(formatDate(r.acceptance.accepted_at))}</p>
                </div>
                <div style="display:flex; gap:0.4rem; align-items:flex-start; flex-wrap:wrap;">
                  <a href="#/reports/${encodeURIComponent(r.report_code)}" class="btn btn-secondary btn-sm">View details</a>
                  ${isVolunteer ? `<button type="button" class="btn btn-outline-danger btn-sm" data-withdraw-id="${escapeHtml(r.id)}">Withdraw</button>` : ""}
                </div>
              </div>

              ${isVolunteer ? `
                <form class="vol-progress-form" data-report-id="${escapeHtml(r.id)}" style="margin-top:0.75rem; border-top:1px solid var(--border); padding-top:0.75rem;" novalidate>
                  <label class="field">
                    <span>Progress notes or instructions *</span>
                    <textarea name="notes" maxlength="2000" required placeholder="Describe your site visit and actions taken..."></textarea>
                  </label>
                  <label class="field">
                    <span>Photos (optional, up to ${MAX_UPDATE_PHOTOS} — JPG, PNG, WebP, max 5 MB each)</span>
                    <input type="file" name="photos" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" />
                  </label>
                  <label class="checkbox-field">
                    <input type="checkbox" name="visited" required />
                    <span>I visited this location *</span>
                  </label>
                  <button type="submit" class="btn btn-teal btn-sm">Post Progress Update</button>
                </form>
              ` : `<p class="muted small" style="margin:0;">Held by ${escapeHtml(formatVolunteerPublic(r.acceptance.volunteer_username))}</p>`}
            </div>
          `).join("")}
    </div>
  `;

  const fb = body.querySelector("#vol-feedback");
  const openPanel = body.querySelector("#vol-panel-open");
  const minePanel = body.querySelector("#vol-panel-mine");

  body.querySelectorAll("[data-vol-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      body.querySelectorAll("[data-vol-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.volTab;
      openPanel.classList.toggle("hidden", tab !== "open");
      minePanel.classList.toggle("hidden", tab !== "mine");
    });
  });

  body.querySelectorAll("[data-accept-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      fb.innerHTML = "";
      btn.disabled = true;
      btn.textContent = "Accepting...";
      try {
        await volunteerAcceptReport(btn.dataset.acceptId, auth.username);
        ctx.toast("Report accepted!", "success");
        renderVolunteer(container, ctx);
      } catch (err) {
        fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        btn.disabled = false;
        btn.textContent = "Accept this report";
      }
    });
  });

  body.querySelectorAll("[data-withdraw-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ctx.openConfirmModal(
        "Withdraw from this report?",
        "The report becomes Open again and earlier progress updates stay visible.",
        async () => {
          try {
            await volunteerWithdrawReport(btn.dataset.withdrawId);
            ctx.toast("Withdrawn from report.", "success");
            renderVolunteer(container, ctx);
          } catch (err) {
            fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
          }
        }
      );
    });
  });

  body.querySelectorAll(".vol-progress-form").forEach((form) => {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      fb.innerHTML = "";
      const notes = form.notes.value;
      const visited = form.visited.checked;
      const files = Array.from(form.photos.files || []);
      const errors = validateProgressInput({ notes, visited, fileCount: files.length });
      for (const f of files) {
        const fErr = validatePhotoFile(f);
        if (fErr) errors.push(fErr);
      }
      if (errors.length > 0) {
        fb.innerHTML = `<div class="alert alert-error">${errors.map((x) => escapeHtml(x)).join("<br/>")}</div>`;
        return;
      }

      const submitBtn = form.querySelector("button[type='submit']");
      submitBtn.disabled = true;
      submitBtn.textContent = "Posting...";

      try {
        await volunteerPostProgress({
          reportId: form.dataset.reportId,
          username: auth.username,
          notes,
          visited,
          files,
        });
        ctx.toast("Progress update posted!", "success");
        renderVolunteer(container, ctx);
      } catch (err) {
        fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Post Progress Update";
      }
    });
  });
}

