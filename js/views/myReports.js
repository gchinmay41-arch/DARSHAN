/**
 * My Reports View (Resident Google Sign-In Required — Read Only)
 */
import { statusCssClass, formatDate, formatVolunteerPublic } from "../constants.js";
import { escapeHtml } from "../security.js";
import { fetchMyReports } from "../api.js";
import { getAuthState } from "../auth.js";
import { isBackendConfigured } from "../supabaseClient.js";

export async function renderMyReports(container, ctx) {
  const auth = getAuthState();

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>My Reports</h1>
        <p class="muted">Track your submitted reports, assigned volunteers, and progress updates (read only).</p>
      </div>
      <a href="#/report" class="btn btn-primary">New Report</a>
    </div>
    <div id="my-reports-body"></div>
  `;

  const body = container.querySelector("#my-reports-body");

  if (!isBackendConfigured()) {
    body.innerHTML = `<div class="empty-state"><h3>Backend not connected</h3><p>Connect Supabase in <code>config.js</code> to sign in and view your reports.</p></div>`;
    return;
  }

  if (auth.role !== "resident" || !auth.userId) {
    body.innerHTML = `
      <div class="empty-state">
        <h3>Google sign-in required</h3>
        <p>Sign in with Google as a resident to see the reports you have submitted.</p>
        <button type="button" class="btn btn-primary" id="mr-login-btn">Sign in with Google</button>
      </div>
    `;
    body.querySelector("#mr-login-btn")?.addEventListener("click", () => ctx.openLoginModal("resident"));
    return;
  }

  body.innerHTML = `<div class="loading-state">Loading your reports...</div>`;

  let reports = [];
  try {
    reports = await fetchMyReports(auth.userId);
  } catch (err) {
    body.innerHTML = `<div class="alert alert-error">Could not load your reports: ${escapeHtml(err.message)}</div>`;
    return;
  }

  if (reports.length === 0) {
    body.innerHTML = `
      <div class="empty-state">
        <h3>You haven't submitted any reports yet</h3>
        <p>Reports you submit with your Google account will appear here.</p>
        <a href="#/report" class="btn btn-primary">Report an Issue</a>
      </div>
    `;
    return;
  }

  body.innerHTML = reports
    .map((r) => `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:0.5rem;">
          <div>
            <span class="report-code">${escapeHtml(r.report_code)}</span>
            ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}
            ${r.is_deleted ? `<span class="badge badge-danger">Removed by admin</span>` : ""}
            <h3 style="margin-top:0.25rem;">${escapeHtml(r.title)}</h3>
            <p class="muted small">${escapeHtml(r.category)} · ${escapeHtml(r.location_text)} · Submitted ${escapeHtml(formatDate(r.submitted_at))}</p>
          </div>
          <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
            <span class="badge ${statusCssClass(r.status)}">${escapeHtml(r.status)}</span>
            <span class="badge ${r.acceptance ? "badge-accepted" : "badge-open"}">${r.acceptance ? "Accepted" : "Open"}</span>
          </div>
        </div>

        <p class="small" style="margin-bottom:0.5rem;">
          <strong>Volunteer:</strong>
          ${r.acceptance ? `${escapeHtml(formatVolunteerPublic(r.acceptance.volunteer_username))} (accepted ${escapeHtml(formatDate(r.acceptance.accepted_at))})` : "Not accepted yet (Open)"}
        </p>

        ${r.updates.length > 0 ? `
          <div class="small">
            <strong>Latest progress (${r.updates.length} update${r.updates.length === 1 ? "" : "s"}):</strong>
            <div class="update-card">
              <div class="muted">${escapeHtml(formatVolunteerPublic(r.updates[0].volunteer_username))} · ${escapeHtml(formatDate(r.updates[0].created_at))}</div>
              <div>${escapeHtml(r.updates[0].notes)}</div>
            </div>
          </div>
        ` : `<p class="muted small">No volunteer progress updates yet.</p>`}

        ${!r.is_deleted ? `<div style="margin-top:0.75rem;"><a href="#/reports/${encodeURIComponent(r.report_code)}" class="btn btn-secondary btn-sm">Open report details</a></div>` : ""}
      </div>
    `)
    .join("");
}

