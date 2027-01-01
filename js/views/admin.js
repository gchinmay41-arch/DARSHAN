/**
 * Admin Dashboard View (Admin only) — 7 exact tabs:
 *   1. Reports (filters, status change, official note, soft delete, counts by status/category/area, Load/Delete demo data)
 *   2. Acceptances (who holds what, 14-day stale flag ONLY, assign, revoke, reassign)
 *   3. Volunteers (seen usernames, counts, block/unblock, delete any progress update)
 *   4. Users (Google users with report counts, block/unblock, email visible to Admins ONLY)
 *   5. Removed (soft-deleted reports, restore or permanently delete after confirmation)
 *   6. Data (CSV export for reports, progress updates, status history)
 *   7. Activity log (who did what and when — never passwords)
 */
import {
  CATEGORIES,
  STATUSES,
  statusCssClass,
  formatDate,
  formatDateTime,
  formatVolunteerPublic,
  daysSince,
  STALE_ACCEPTANCE_DAYS,
} from "../constants.js";
import { escapeHtml, buildCsv, downloadCsv } from "../security.js";
import {
  adminFetchAllData,
  adminChangeStatus,
  adminAssignAcceptance,
  adminRevokeAcceptance,
  adminSoftDeleteReport,
  adminRestoreReport,
  adminPermanentDeleteReport,
  adminDeleteProgressUpdate,
  adminSetVolunteerBlocked,
  adminSetUserBlocked,
  adminLoadDemoData,
  adminDeleteDemoData,
} from "../api.js";
import { getAuthState } from "../auth.js";
import { isBackendConfigured } from "../supabaseClient.js";

let currentTab = "reports";

export async function renderAdmin(container, ctx) {
  const auth = getAuthState();

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Admin Dashboard</h1>
        <p class="muted">Project review and moderation dashboard. Admins are not government or civic authorities.</p>
      </div>
    </div>
    <div id="admin-body"></div>
  `;

  const body = container.querySelector("#admin-body");

  if (!isBackendConfigured()) {
    body.innerHTML = `<div class="empty-state"><h3>Backend not connected</h3><p>Connect Supabase in <code>config.js</code> to use the Admin dashboard.</p></div>`;
    return;
  }

  if (auth.role !== "admin") {
    body.innerHTML = `
      <div class="empty-state">
        <h3>Admin login required</h3>
        <p>Sign in with an admin username and the admin password to manage GreenConnect data.</p>
        <button type="button" class="btn btn-primary" id="adm-login-btn">Admin Login</button>
      </div>
    `;
    body.querySelector("#adm-login-btn")?.addEventListener("click", () => ctx.openLoginModal("admin"));
    return;
  }

  body.innerHTML = `<div class="loading-state">Loading dashboard data...</div>`;

  let data;
  try {
    data = await adminFetchAllData();
  } catch (err) {
    body.innerHTML = `<div class="alert alert-error">Could not load admin data: ${escapeHtml(err.message)}</div>`;
    return;
  }

  const activeReports = data.reports.filter((r) => !r.is_deleted);
  const removedReports = data.reports.filter((r) => r.is_deleted);
  const hasDemoData = data.reports.some((r) => r.is_demo);
  const reportById = new Map(data.reports.map((r) => [r.id, r]));

  const activeAcceptByReport = new Map();
  for (const a of data.acceptances) {
    if (a.active) activeAcceptByReport.set(a.report_id, a);
  }

  const lastUpdateByReport = new Map();
  for (const u of data.updates) {
    if (!u.is_deleted && !lastUpdateByReport.has(u.report_id)) {
      lastUpdateByReport.set(u.report_id, u.created_at);
    }
  }

  const staleAcceptances = [];
  for (const r of activeReports) {
    const acc = activeAcceptByReport.get(r.id);
    if (acc) {
      const last = lastUpdateByReport.get(r.id);
      // an earlier holder's update must not count against (or for) the current one
      const refDate = last && new Date(last) > new Date(acc.accepted_at) ? last : acc.accepted_at;
      const age = daysSince(refDate);
      if (age >= STALE_ACCEPTANCE_DAYS) {
        staleAcceptances.push({ report: r, acc, age });
      }
    }
  }

  body.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; margin-bottom:0.9rem;">
      <span class="small muted">Signed in as <strong>Admin: ${escapeHtml(auth.username)}</strong></span>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="adm-load-demo" ${hasDemoData ? "disabled" : ""}>Load demo data</button>
        <button type="button" class="btn btn-outline-danger btn-sm" id="adm-del-demo" ${!hasDemoData ? "disabled" : ""}>Delete demo data</button>
      </div>
    </div>

    ${staleAcceptances.length > 0 ? `
      <div class="alert alert-warn">
        <strong>Flag (manual review only):</strong> ${staleAcceptances.length} accepted report(s) have had no progress update in ${STALE_ACCEPTANCE_DAYS}+ days. Nothing changes automatically.
      </div>
    ` : ""}

    <div id="admin-feedback"></div>

    <div class="tab-bar" role="tablist">
      <button type="button" class="tab-btn ${currentTab === "reports" ? "active" : ""}" data-admin-tab="reports">Reports (${activeReports.length})</button>
      <button type="button" class="tab-btn ${currentTab === "acceptances" ? "active" : ""}" data-admin-tab="acceptances">Acceptances (${activeAcceptByReport.size})</button>
      <button type="button" class="tab-btn ${currentTab === "volunteers" ? "active" : ""}" data-admin-tab="volunteers">Volunteers (${data.volunteers.length})</button>
      <button type="button" class="tab-btn ${currentTab === "users" ? "active" : ""}" data-admin-tab="users">Users (${data.users.length})</button>
      <button type="button" class="tab-btn ${currentTab === "removed" ? "active" : ""}" data-admin-tab="removed">Removed (${removedReports.length})</button>
      <button type="button" class="tab-btn ${currentTab === "data" ? "active" : ""}" data-admin-tab="data">Data</button>
      <button type="button" class="tab-btn ${currentTab === "log" ? "active" : ""}" data-admin-tab="log">Activity log</button>
    </div>

    <div id="admin-tab-content"></div>
  `;

  const fb = body.querySelector("#admin-feedback");
  const tabContent = body.querySelector("#admin-tab-content");

  const reload = () => renderAdmin(container, ctx);

  body.querySelector("#adm-load-demo")?.addEventListener("click", async () => {
    try {
      await adminLoadDemoData();
      ctx.toast("Demo data loaded (marked with Demo data badge).", "success");
      reload();
    } catch (err) {
      fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  });

  body.querySelector("#adm-del-demo")?.addEventListener("click", () => {
    ctx.openConfirmModal(
      "Delete all demo data?",
      "This permanently removes all records marked as Demo data.",
      async () => {
        try {
          const count = await adminDeleteDemoData();
          ctx.toast(`Deleted ${count} demo report(s).`, "success");
          reload();
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      }
    );
  });

  body.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentTab = btn.dataset.adminTab;
      body.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      drawTab();
    });
  });

  function drawTab() {
    fb.innerHTML = "";
    if (currentTab === "reports") drawReportsTab();
    else if (currentTab === "acceptances") drawAcceptancesTab();
    else if (currentTab === "volunteers") drawVolunteersTab();
    else if (currentTab === "users") drawUsersTab();
    else if (currentTab === "removed") drawRemovedTab();
    else if (currentTab === "data") drawDataTab();
    else if (currentTab === "log") drawLogTab();
  }

  function countBy(items, fn) {
    const map = new Map();
    for (const item of items) {
      const k = fn(item) || "Unspecified";
      map.set(k, (map.get(k) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }

  // ---- TAB 1: REPORTS ----
  function drawReportsTab() {
    const submittedCount = activeReports.filter((r) => r.status === "Submitted").length;
    const underReviewCount = activeReports.filter((r) => r.status === "Under Review").length;
    const resolvedCount = activeReports.filter((r) => r.status === "Resolved").length;
    const catCounts = countBy(activeReports, (r) => r.category);
    const areaCounts = countBy(activeReports, (r) => r.location_text);

    tabContent.innerHTML = `
      <div class="grid-4" style="margin-bottom:1rem;">
        <div class="stat-card"><div class="stat-value">${activeReports.length}</div><div class="stat-label">Total Active Reports</div></div>
        <div class="stat-card"><div class="stat-value">${submittedCount}</div><div class="stat-label">Submitted</div></div>
        <div class="stat-card"><div class="stat-value">${underReviewCount}</div><div class="stat-label">Under Review</div></div>
        <div class="stat-card"><div class="stat-value">${resolvedCount}</div><div class="stat-label">Resolved</div></div>
      </div>

      <div class="grid-2" style="margin-bottom:1.1rem;">
        <div class="card" style="margin:0;">
          <h3>Counts by category</h3>
          ${catCounts.length === 0 ? `<p class="muted small">No reports yet.</p>` : `
            <ul class="count-list">
              ${catCounts.map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${v}</strong></li>`).join("")}
            </ul>
          `}
        </div>
        <div class="card" style="margin:0;">
          <h3>Counts by area</h3>
          ${areaCounts.length === 0 ? `<p class="muted small">No reports yet.</p>` : `
            <ul class="count-list">
              ${areaCounts.slice(0, 12).map(([k, v]) => `<li><span>${escapeHtml(k)}</span><strong>${v}</strong></li>`).join("")}
            </ul>
          `}
        </div>
      </div>

      <div class="filters-bar">
        <label class="field" style="margin:0;">
          <span>Search</span>
          <input type="search" id="adm-r-search" placeholder="ID, title, area..." />
        </label>
        <label class="field" style="margin:0;">
          <span>Category</span>
          <select id="adm-r-cat">
            <option value="">All categories</option>
            ${CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("")}
          </select>
        </label>
        <label class="field" style="margin:0;">
          <span>Status</span>
          <select id="adm-r-status">
            <option value="">All statuses</option>
            ${STATUSES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}
          </select>
        </label>
      </div>

      <div id="adm-r-table"></div>
    `;

    const sEl = tabContent.querySelector("#adm-r-search");
    const cEl = tabContent.querySelector("#adm-r-cat");
    const stEl = tabContent.querySelector("#adm-r-status");
    const tEl = tabContent.querySelector("#adm-r-table");

    function drawTable() {
      const q = sEl.value.trim().toLowerCase();
      const cat = cEl.value;
      const st = stEl.value;

      const list = activeReports.filter((r) => {
        if (q && !`${r.report_code} ${r.title} ${r.location_text}`.toLowerCase().includes(q)) return false;
        if (cat && r.category !== cat) return false;
        if (st && r.status !== st) return false;
        return true;
      });

      if (list.length === 0) {
        tEl.innerHTML = `<div class="empty-state"><p>No active reports match the selected filters.</p></div>`;
        return;
      }

      tEl.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Report</th>
                <th>Category &amp; Area</th>
                <th>Status</th>
                <th>Update Status &amp; Official Note</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((r) => {
                const acc = activeAcceptByReport.get(r.id);
                const refDate = acc ? (lastUpdateByReport.get(r.id) || acc.accepted_at) : null;
                const isStale = acc && daysSince(refDate) >= STALE_ACCEPTANCE_DAYS;
                return `
                  <tr>
                    <td>
                      <a href="#/reports/${encodeURIComponent(r.report_code)}"><strong>${escapeHtml(r.report_code)}</strong></a>
                      ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}
                      ${isStale ? `<span class="badge badge-warn">14+ days no update</span>` : ""}
                      <div>${escapeHtml(r.title)}</div>
                      <div class="muted small">${escapeHtml(formatDate(r.submitted_at))}</div>
                    </td>
                    <td class="small">
                      <div>${escapeHtml(r.category)}</div>
                      <div class="muted">${escapeHtml(r.location_text)}</div>
                    </td>
                    <td>
                      <span class="badge ${statusCssClass(r.status)}">${escapeHtml(r.status)}</span>
                      <div class="muted small" style="margin-top:0.25rem;">${acc ? escapeHtml(acc.volunteer_username) : "Open"}</div>
                    </td>
                    <td>
                      <form class="adm-status-form" data-report-id="${escapeHtml(r.id)}" style="display:flex; flex-direction:column; gap:0.35rem; min-width:210px;">
                        <select name="status" aria-label="New status" style="min-height:36px; padding:0.25rem 0.5rem;">
                          ${STATUSES.map((s) => `<option value="${escapeHtml(s)}" ${s === r.status ? "selected" : ""}>${escapeHtml(s)}</option>`).join("")}
                        </select>
                        <input type="text" name="note" placeholder="Optional official note" value="${escapeHtml(r.admin_note || "")}" style="min-height:36px; padding:0.25rem 0.5rem;" />
                        <button type="submit" class="btn btn-primary btn-sm">Save status</button>
                      </form>
                    </td>
                    <td>
                      <button type="button" class="btn btn-outline-danger btn-sm" data-soft-delete="${escapeHtml(r.id)}">Remove</button>
                    </td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      `;

      tEl.querySelectorAll(".adm-status-form").forEach((form) => {
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          try {
            await adminChangeStatus(form.dataset.reportId, form.status.value, form.note.value);
            ctx.toast("Status updated & recorded in history.", "success");
            reload();
          } catch (err) {
            fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
          }
        });
      });

      tEl.querySelectorAll("[data-soft-delete]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await adminSoftDeleteReport(btn.dataset.softDelete);
            ctx.toast("Report moved to Removed tab.", "success");
            reload();
          } catch (err) {
            fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
          }
        });
      });
    }

    [sEl, cEl, stEl].forEach((el) => {
      el.addEventListener("input", drawTable);
      el.addEventListener("change", drawTable);
    });
    drawTable();
  }

  // ---- TAB 2: ACCEPTANCES ----
  function drawAcceptancesTab() {
    tabContent.innerHTML = `
      <p class="muted small">Assign an open report, reassign an accepted report, or revoke an acceptance. Reports with no progress update for ${STALE_ACCEPTANCE_DAYS}+ days are flagged visually only.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Report</th>
              <th>Current Volunteer</th>
              <th>Last Progress</th>
              <th>Assign / Reassign / Revoke</th>
            </tr>
          </thead>
          <tbody>
            ${activeReports.length === 0 ? `<tr><td colspan="4" class="muted">No active reports.</td></tr>` : activeReports.map((r) => {
              const acc = activeAcceptByReport.get(r.id);
              const lastUpd = lastUpdateByReport.get(r.id);
              const refDate = acc ? (lastUpd || acc.accepted_at) : null;
              const age = acc ? daysSince(refDate) : 0;
              const isStale = acc && age >= STALE_ACCEPTANCE_DAYS;
              return `
                <tr>
                  <td>
                    <a href="#/reports/${encodeURIComponent(r.report_code)}"><strong>${escapeHtml(r.report_code)}</strong></a>
                    ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}
                    <div class="small">${escapeHtml(r.title)}</div>
                  </td>
                  <td class="small">
                    ${acc
                      ? `${escapeHtml(formatVolunteerPublic(acc.volunteer_username))}<div class="muted">Accepted ${escapeHtml(formatDate(acc.accepted_at))}</div>`
                      : `<span class="badge badge-open">Open</span>`}
                    ${isStale ? `<div style="margin-top:0.25rem;"><span class="badge badge-warn">Flag: ${age}d without update</span></div>` : ""}
                  </td>
                  <td class="small">${lastUpd ? escapeHtml(formatDate(lastUpd)) : "None yet"}</td>
                  <td>
                    <form class="adm-assign-form" data-report-id="${escapeHtml(r.id)}" style="display:flex; gap:0.4rem; flex-wrap:wrap; align-items:center;">
                      <input type="text" name="username" minlength="3" maxlength="30" required placeholder="Volunteer username" style="min-height:36px; width:165px; padding:0.25rem 0.5rem;" />
                      <button type="submit" class="btn btn-teal btn-sm">${acc ? "Reassign" : "Assign"}</button>
                      ${acc ? `<button type="button" class="btn btn-outline-danger btn-sm" data-revoke-id="${escapeHtml(r.id)}">Revoke</button>` : ""}
                    </form>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    tabContent.querySelectorAll(".adm-assign-form").forEach((form) => {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await adminAssignAcceptance(form.dataset.reportId, form.username.value.trim());
          ctx.toast("Volunteer assigned.", "success");
          reload();
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      });
    });

    tabContent.querySelectorAll("[data-revoke-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await adminRevokeAcceptance(btn.dataset.revokeId);
          ctx.toast("Acceptance revoked. Volunteer can no longer post updates.", "success");
          reload();
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      });
    });
  }

  // ---- TAB 3: VOLUNTEERS ----
  function drawVolunteersTab() {
    const visibleUpdates = data.updates.filter((u) => !u.is_deleted);

    tabContent.innerHTML = `
      <div class="table-wrap" style="margin-bottom:1.25rem;">
        <table>
          <thead>
            <tr>
              <th>Volunteer Username</th>
              <th>Active Accepted</th>
              <th>Total Accepted</th>
              <th>Progress Updates</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${data.volunteers.length === 0 ? `<tr><td colspan="6" class="muted">No volunteer usernames seen yet.</td></tr>` : data.volunteers.map((v) => `
              <tr>
                <td><strong>${escapeHtml(v.display_username)}</strong> <span class="muted small">(name not verified)</span></td>
                <td>${v.active_accepted}</td>
                <td>${v.total_accepted}</td>
                <td>${v.update_count}</td>
                <td>${v.is_blocked ? `<span class="badge badge-danger">Blocked</span>` : `<span class="badge badge-open">Active</span>`}</td>
                <td>
                  <button type="button" class="btn ${v.is_blocked ? "btn-secondary" : "btn-outline-danger"} btn-sm" data-block-vol="${escapeHtml(v.display_username)}" data-next-blocked="${v.is_blocked ? "0" : "1"}">
                    ${v.is_blocked ? "Unblock" : "Block"}
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>

      <h3>All Progress Updates (${visibleUpdates.length})</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Report</th>
              <th>Volunteer</th>
              <th>Date</th>
              <th>Notes</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${visibleUpdates.length === 0 ? `<tr><td colspan="5" class="muted">No progress updates posted yet.</td></tr>` : visibleUpdates.map((u) => {
              const rep = reportById.get(u.report_id);
              return `
                <tr>
                  <td>${rep ? escapeHtml(rep.report_code) : escapeHtml(u.report_id)}</td>
                  <td class="small">${escapeHtml(u.volunteer_username)}</td>
                  <td class="small">${escapeHtml(formatDateTime(u.created_at))}</td>
                  <td class="small">${escapeHtml(u.notes)}</td>
                  <td><button type="button" class="btn btn-outline-danger btn-sm" data-del-update="${escapeHtml(u.id)}">Delete</button></td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    tabContent.querySelectorAll("[data-block-vol]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const blocked = btn.dataset.nextBlocked === "1";
        try {
          await adminSetVolunteerBlocked(btn.dataset.blockVol, blocked);
          ctx.toast(blocked ? "Volunteer username blocked." : "Volunteer username unblocked.", "success");
          reload();
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      });
    });

    tabContent.querySelectorAll("[data-del-update]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await adminDeleteProgressUpdate(btn.dataset.delUpdate);
          ctx.toast("Progress update deleted.", "success");
          reload();
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      });
    });
  }

  // ---- TAB 4: USERS (ADMIN-ONLY EMAIL VISIBILITY) ----
  function drawUsersTab() {
    tabContent.innerHTML = `
      <p class="muted small">Resident email addresses are strictly restricted to Admins only and are never exposed on public pages or APIs.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Email (Admin Only)</th>
              <th>Joined</th>
              <th>Reports Submitted</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${data.users.length === 0 ? `<tr><td colspan="5" class="muted">No Google residents have signed in yet.</td></tr>` : data.users.map((u) => `
              <tr>
                <td>${escapeHtml(u.email || "(no email)")}</td>
                <td class="small">${escapeHtml(formatDate(u.created_at))}</td>
                <td>${u.report_count}</td>
                <td>${u.is_blocked ? `<span class="badge badge-danger">Blocked</span>` : `<span class="badge badge-open">Active</span>`}</td>
                <td>
                  <button type="button" class="btn ${u.is_blocked ? "btn-secondary" : "btn-outline-danger"} btn-sm" data-block-user="${escapeHtml(u.user_id)}" data-next-blocked="${u.is_blocked ? "0" : "1"}">
                    ${u.is_blocked ? "Unblock" : "Block"}
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    tabContent.querySelectorAll("[data-block-user]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const blocked = btn.dataset.nextBlocked === "1";
        try {
          await adminSetUserBlocked(btn.dataset.blockUser, blocked);
          ctx.toast(blocked ? "User blocked from reporting." : "User unblocked.", "success");
          reload();
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      });
    });
  }

  // ---- TAB 5: REMOVED ----
  function drawRemovedTab() {
    tabContent.innerHTML = `
      <p class="muted small">Soft-deleted reports are hidden from all public pages. Restore them or permanently delete after confirmation.</p>
      ${removedReports.length === 0 ? `<div class="empty-state"><p>No removed reports.</p></div>` : `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Report</th>
                <th>Category</th>
                <th>Removed By</th>
                <th>Removed At</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${removedReports.map((r) => `
                <tr>
                  <td><strong>${escapeHtml(r.report_code)}</strong> — ${escapeHtml(r.title)} ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}</td>
                  <td class="small">${escapeHtml(r.category)}</td>
                  <td class="small">${escapeHtml(r.deleted_by || "Admin")}</td>
                  <td class="small">${escapeHtml(formatDateTime(r.deleted_at))}</td>
                  <td style="display:flex; gap:0.4rem; flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm" data-restore="${escapeHtml(r.id)}">Restore</button>
                    <button type="button" class="btn btn-danger btn-sm" data-perm-del="${escapeHtml(r.id)}" data-code="${escapeHtml(r.report_code)}">Delete permanently</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    `;

    tabContent.querySelectorAll("[data-restore]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await adminRestoreReport(btn.dataset.restore);
          ctx.toast("Report restored to public pages.", "success");
          reload();
        } catch (err) {
          fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      });
    });

    tabContent.querySelectorAll("[data-perm-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        ctx.openConfirmModal(
          `Permanently delete ${btn.dataset.code}?`,
          "This action cannot be undone. The report, its acceptances, progress updates, and status history will be deleted permanently.",
          async () => {
            try {
              await adminPermanentDeleteReport(btn.dataset.permDel);
              ctx.toast("Report permanently deleted.", "success");
              reload();
            } catch (err) {
              fb.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
            }
          }
        );
      });
    });
  }

  // ---- TAB 6: DATA / CSV EXPORT ----
  function drawDataTab() {
    tabContent.innerHTML = `
      <div class="card">
        <h2>Export Data as CSV</h2>
        <p class="muted">Export reports, progress updates, and status history as spreadsheet-safe CSV files. Resident emails are excluded.</p>
        <div style="display:flex; gap:0.65rem; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" id="csv-combined">Export Combined CSV</button>
          <button type="button" class="btn btn-secondary" id="csv-reports">Export Reports CSV</button>
          <button type="button" class="btn btn-secondary" id="csv-updates">Export Progress Updates CSV</button>
          <button type="button" class="btn btn-secondary" id="csv-history">Export Status History CSV</button>
        </div>
      </div>
    `;

    tabContent.querySelector("#csv-reports").addEventListener("click", () => {
      const headers = ["report_code", "title", "category", "description", "location_text", "latitude", "longitude", "is_approximate", "date_noticed", "submitted_at", "status", "admin_note", "active_volunteer", "is_deleted", "is_demo"];
      const rows = data.reports.map((r) => [
        r.report_code, r.title, r.category, r.description, r.location_text,
        r.latitude ?? "", r.longitude ?? "", r.is_approximate, r.date_noticed ?? "",
        r.submitted_at, r.status, r.admin_note ?? "",
        activeAcceptByReport.get(r.id)?.volunteer_username ?? "",
        r.is_deleted, r.is_demo,
      ]);
      downloadCsv("greenconnect-reports.csv", buildCsv(headers, rows));
    });

    tabContent.querySelector("#csv-updates").addEventListener("click", () => {
      const headers = ["report_code", "volunteer_username", "notes", "visited_location", "created_at", "is_deleted", "is_demo"];
      const rows = data.updates.map((u) => [
        reportById.get(u.report_id)?.report_code ?? u.report_id,
        u.volunteer_username, u.notes, u.visited_location, u.created_at, u.is_deleted, u.is_demo,
      ]);
      downloadCsv("greenconnect-progress-updates.csv", buildCsv(headers, rows));
    });

    tabContent.querySelector("#csv-history").addEventListener("click", () => {
      const headers = ["report_code", "previous_status", "new_status", "admin_username", "note", "changed_at", "is_demo"];
      const rows = data.statusHistory.map((h) => [
        reportById.get(h.report_id)?.report_code ?? h.report_id,
        h.previous_status ?? "", h.new_status, h.admin_username, h.note ?? "", h.changed_at, h.is_demo,
      ]);
      downloadCsv("greenconnect-status-history.csv", buildCsv(headers, rows));
    });

    tabContent.querySelector("#csv-combined").addEventListener("click", () => {
      const headers = ["record_type", "report_code", "timestamp", "actor", "status_or_category", "title_or_change", "details", "location", "is_demo"];
      const rows = [
        ...data.reports.map((r) => ["report", r.report_code, r.submitted_at, "Resident", r.category, r.title, r.description, r.location_text, r.is_demo]),
        ...data.updates.map((u) => ["progress_update", reportById.get(u.report_id)?.report_code ?? u.report_id, u.created_at, `Volunteer: ${u.volunteer_username}`, "", "Site visit update", u.notes, "", u.is_demo]),
        ...data.statusHistory.map((h) => ["status_history", reportById.get(h.report_id)?.report_code ?? h.report_id, h.changed_at, `Admin: ${h.admin_username}`, h.new_status, `${h.previous_status ?? "None"} -> ${h.new_status}`, h.note ?? "", "", h.is_demo]),
      ];
      downloadCsv("greenconnect-full-export.csv", buildCsv(headers, rows));
    });
  }

  // ---- TAB 7: ACTIVITY LOG ----
  function drawLogTab() {
    tabContent.innerHTML = `
      <p class="muted small">Chronological audit trail (up to 300 most recent events). Passwords are never recorded.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Action</th>
              <th>Actor</th>
              <th>Report</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            ${data.activityLog.length === 0 ? `<tr><td colspan="5" class="muted">No activity recorded yet.</td></tr>` : data.activityLog.map((l) => `
              <tr>
                <td class="small" style="white-space:nowrap;">${escapeHtml(formatDateTime(l.created_at))}</td>
                <td><span class="badge badge-neutral">${escapeHtml(l.action)}</span></td>
                <td class="small">${escapeHtml(l.actor_label)}</td>
                <td class="small">${l.report_code ? escapeHtml(l.report_code) : "—"}</td>
                <td class="small">${escapeHtml(l.details || "")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  }

  drawTab();
}

