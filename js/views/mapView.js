/**
 * Map View — Leaflet + OpenStreetMap (no API keys)
 * Shows markers ONLY when the resident supplied coordinates.
 * Never estimates coordinates from text. Falls back to a location list cleanly.
 */
import { statusCssClass, formatDate } from "../constants.js";
import { escapeHtml } from "../security.js";
import { fetchPublicReports } from "../api.js";
import { isBackendConfigured } from "../supabaseClient.js";

let activeMap = null;

export async function renderMap(container) {
  if (activeMap) {
    activeMap.remove();
    activeMap = null;
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Reports Map</h1>
        <p class="muted">
          Markers appear <strong>only</strong> for reports where a resident supplied coordinates.
          Locations are never estimated from text descriptions.
        </p>
      </div>
      <a href="#/reports" class="btn btn-secondary">List View</a>
    </div>
    <div id="map-body"><div class="loading-state">Loading reported locations...</div></div>
  `;

  const body = container.querySelector("#map-body");

  if (!isBackendConfigured()) {
    body.innerHTML = `
      <div class="empty-state">
        <h3>Backend not connected</h3>
        <p>Connect Supabase in <code>config.js</code> to load reports. No fake or sample-location map is displayed.</p>
      </div>
    `;
    return;
  }

  let reports = [];
  try {
    reports = await fetchPublicReports();
  } catch (err) {
    body.innerHTML = `<div class="alert alert-error">Could not load reports for the map: ${escapeHtml(err.message)}</div>`;
    return;
  }

  const withCoords = reports.filter(
    (r) => typeof r.latitude === "number" && typeof r.longitude === "number" && !Number.isNaN(r.latitude) && !Number.isNaN(r.longitude)
  );
  const withoutCoords = reports.filter((r) => !withCoords.includes(r));

  if (reports.length === 0) {
    body.innerHTML = `
      <div class="empty-state">
        <h3>No reports with locations yet</h3>
        <p>Once residents submit reports with optional map coordinates, markers will appear here.</p>
      </div>
    `;
    return;
  }

  const leafletReady = Boolean(window.L && typeof window.L.map === "function");

  body.innerHTML = `
    <div id="map-status-area"></div>
    ${leafletReady && withCoords.length > 0 ? `<div id="gc-map" class="map-box" aria-label="Map of reported green-space issues"></div>` : ""}
    <div class="card" style="margin-top:1.25rem;">
      <h2>Location List (${reports.length} report${reports.length === 1 ? "" : "s"})</h2>
      <p class="muted small">
        ${withCoords.length} with supplied coordinates · ${withoutCoords.length} with text area only (not plotted on map)
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Report</th>
              <th>Location</th>
              <th>Coordinates</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${reports.map((r) => {
              const hasPin = typeof r.latitude === "number" && typeof r.longitude === "number";
              return `
                <tr>
                  <td><a href="#/reports/${encodeURIComponent(r.report_code)}"><strong>${escapeHtml(r.report_code)}</strong></a></td>
                  <td>${escapeHtml(r.title)} ${r.is_demo ? `<span class="badge badge-demo">Demo data</span>` : ""}</td>
                  <td>${escapeHtml(r.location_text)} ${r.is_approximate ? `<span class="badge badge-warn">Approximate</span>` : ""}</td>
                  <td class="small">${hasPin ? `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}` : "Not supplied"}</td>
                  <td><span class="badge ${statusCssClass(r.status)}">${escapeHtml(r.status)}</span></td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const statusArea = body.querySelector("#map-status-area");

  if (!leafletReady) {
    statusArea.innerHTML = `<div class="alert alert-warn">Interactive map library could not load. Showing the location list below instead.</div>`;
    return;
  }

  if (withCoords.length === 0) {
    statusArea.innerHTML = `<div class="alert alert-info">None of the current reports include map coordinates. Showing the location list below (coordinates are never guessed from text).</div>`;
    return;
  }

  try {
    const mapEl = body.querySelector("#gc-map");
    activeMap = window.L.map(mapEl);
    const tileLayer = window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    });

    let tileErrors = 0;
    tileLayer.on("tileerror", () => {
      tileErrors++;
      if (tileErrors >= 3) {
        statusArea.innerHTML = `<div class="alert alert-warn">OpenStreetMap tiles could not load reliably. Use the location list below instead.</div>`;
      }
    });
    tileLayer.addTo(activeMap);

    const bounds = [];
    for (const r of withCoords) {
      const approxLabel = r.is_approximate ? `<br/><strong style="color:#8a5300;">Approximate location</strong>` : "";
      const popupHtml = `
        <div style="min-width:190px;">
          <strong>${escapeHtml(r.report_code)}</strong><br/>
          ${escapeHtml(r.title)}<br/>
          <small>${escapeHtml(r.location_text)}</small>${approxLabel}<br/>
          <small>Status: ${escapeHtml(r.status)} · ${escapeHtml(formatDate(r.submitted_at))}</small><br/>
          <a href="#/reports/${encodeURIComponent(r.report_code)}">Open report details &rarr;</a>
        </div>
      `;
      const marker = window.L.marker([r.latitude, r.longitude]).addTo(activeMap);
      marker.bindPopup(popupHtml);
      bounds.push([r.latitude, r.longitude]);
    }

    if (bounds.length === 1) {
      activeMap.setView(bounds[0], 15);
    } else {
      activeMap.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    }
  } catch (err) {
    statusArea.innerHTML = `<div class="alert alert-warn">Could not initialize map (${escapeHtml(err.message)}). Showing the location list below.</div>`;
  }
}

