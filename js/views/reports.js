/**
 * Reports List View — Searchable & Filterable Cards
 */
import { CATEGORIES, CATEGORY_ICONS, STATUSES, statusCssClass, formatDate } from "../constants.js";
import { escapeHtml, safeUrl } from "../security.js";
import { fetchPublicReports } from "../api.js";
import { isBackendConfigured } from "../supabaseClient.js";

export async function renderReports(container) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Community Reports</h1>
        <p class="muted">Browse, search, and filter reported tree and green-space issues. No login required.</p>
      </div>
      <a href="#/report" class="btn btn-primary">Report an Issue</a>
    </div>
    <div id="reports-body"><div class="loading-state">Loading reports...</div></div>
  `;

  const body = container.querySelector("#reports-body");

  if (!isBackendConfigured()) {
    body.innerHTML = `
      <div class="empty-state">
        <h3>Backend not connected</h3>
        <p>Supabase is not configured in <code>config.js</code> yet, so reports cannot be loaded. Follow <code>SETUP.md</code> to connect your database.</p>
      </div>
    `;
    return;
  }

  let allReports = [];
  try {
    allReports = await fetchPublicReports();
  } catch (err) {
    body.innerHTML = `<div class="alert alert-error">Could not load reports: ${escapeHtml(err.message)}</div>`;
    return;
  }

  const locations = Array.from(new Set(allReports.map((r) => r.location_text).filter(Boolean))).sort();

  body.innerHTML = `
    <div class="filters-bar" role="search" aria-label="Filter reports">
      <label class="field" style="margin:0;">
        <span>Search</span>
        <input type="search" id="f-search" placeholder="ID, title, description..." />
      </label>
      <label class="field" style="margin:0;">
        <span>Category</span>
        <select id="f-category">
          <option value="">All categories</option>
          ${CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("")}
        </select>
      </label>
      <label class="field" style="margin:0;">
        <span>Location / Area</span>
        <select id="f-location">
          <option value="">All locations</option>
          ${locations.map((l) => `<option value="${escapeHtml(l)}">${escapeHtml(l)}</option>`).join("")}
        </select>
      </label>
      <label class="field" style="margin:0;">
        <span>Status</span>
        <select id="f-status">
          <option value="">All statuses</option>
          ${STATUSES.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}
        </select>
      </label>
      <label class="field" style="margin:0;">
        <span>Availability</span>
        <select id="f-open">
          <option value="">Open &amp; Accepted</option>
          <option value="open">Open only</option>
          <option value="accepted">Accepted only</option>
        </select>
      </label>
    </div>

    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.75rem; flex-wrap:wrap; gap:0.5rem;">
      <span id="reports-count" class="muted small"></span>
      <button type="button" id="f-reset" class="btn btn-secondary btn-sm">Clear filters</button>
    </div>

    <div id="reports-list"></div>
  `;

  const searchEl = body.querySelector("#f-search");
  const catEl = body.querySelector("#f-category");
  const locEl = body.querySelector("#f-location");
  const statusEl = body.querySelector("#f-status");
  const openEl = body.querySelector("#f-open");
  const listEl = body.querySelector("#reports-list");
  const countEl = body.querySelector("#reports-count");

  function draw() {
    const q = searchEl.value.trim().toLowerCase();
    const cat = catEl.value;
    const loc = locEl.value;
    const st = statusEl.value;
    const op = openEl.value;

    const filtered = allReports.filter((r) => {
      if (q) {
        const hay = `${r.report_code} ${r.title} ${r.description} ${r.location_text} ${r.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (cat && r.category !== cat) return false;
      if (loc && r.location_text !== loc) return false;
      if (st && r.status !== st) return false;
      if (op === "open" && r.acceptance) return false;
      if (op === "accepted" && !r.acceptance) return false;
      return true;
    });

    countEl.textContent = `Showing ${filtered.length} of ${allReports.length} report(s)`;

    if (allReports.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h3>No reports yet</h3>
          <p>Be the first resident to report a tree or green-space issue in your area.</p>
          <a href="#/report" class="btn btn-primary">Report an Issue</a>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="empty-state">
          <h3>No matching reports</h3>
          <p>Try clearing or adjusting your search and filter options.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = `<div class="reports-grid">${filtered.map(renderCard).join("")}</div>`;
  }

  function renderCard(r) {
    const isAccepted = Boolean(r.acceptance);
    const icon = CATEGORY_ICONS[r.category] || "🌿";
    const thumb = r.thumbnailUrl
      ? `<img class="report-thumb" src="${escapeHtml(safeUrl(r.thumbnailUrl))}" alt="${escapeHtml(r.title)}" loading="lazy" />`
      : `<div class="report-thumb-placeholder">No photo provided</div>`;

    return `
      <article class="report-card">
        ${thumb}
        <div class="report-card-body">
          <div class="report-card-badges">
            <span class="report-code">${escapeHtml(r.report_code)}</span>
            ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}
          </div>
          <div class="report-card-badges">
            <span class="badge ${statusCssClass(r.status)}">${escapeHtml(r.status)}</span>
            <span class="badge ${isAccepted ? "badge-accepted" : "badge-open"}">${isAccepted ? "Accepted" : "Open"}</span>
          </div>
          <h3 class="report-card-title">${escapeHtml(r.title)}</h3>
          <div class="report-card-meta">
            <span>${icon} ${escapeHtml(r.category)}</span>
            <span>📍 ${escapeHtml(r.location_text)}</span>
            <span>📅 Submitted ${escapeHtml(formatDate(r.submitted_at))}</span>
          </div>
          <div class="report-card-footer">
            <a href="#/reports/${encodeURIComponent(r.report_code)}" class="btn btn-secondary btn-sm btn-block">View details</a>
          </div>
        </div>
      </article>
    `;
  }

  [searchEl, catEl, locEl, statusEl, openEl].forEach((el) => {
    el.addEventListener("input", draw);
    el.addEventListener("change", draw);
  });

  body.querySelector("#f-reset").addEventListener("click", () => {
    searchEl.value = "";
    catEl.value = "";
    locEl.value = "";
    statusEl.value = "";
    openEl.value = "";
    draw();
  });

  draw();
}

