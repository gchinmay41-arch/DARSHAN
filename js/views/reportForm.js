/**
 * Report an Issue View (Google Sign-In Required)
 * Never asks for home address, phone, or email.
 * Optional photo is re-encoded in the browser to strip EXIF/GPS metadata.
 */
import { CATEGORIES } from "../constants.js";
import { escapeHtml, validateReportInput, validatePhotoFile } from "../security.js";
import { submitResidentReport } from "../api.js";
import { getAuthState } from "../auth.js";
import { isBackendConfigured } from "../supabaseClient.js";

let pickerMap = null;
let pickerMarker = null;

export function renderReportForm(container, ctx) {
  if (pickerMap) {
    pickerMap.remove();
    pickerMap = null;
    pickerMarker = null;
  }

  const auth = getAuthState();

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Report an Issue</h1>
        <p class="muted">
          Share only the public location needed to find the tree or green space.
          <strong>Never enter a home address, phone number, or email.</strong>
        </p>
      </div>
    </div>
    <div id="report-form-body"></div>
  `;

  const body = container.querySelector("#report-form-body");

  if (!isBackendConfigured()) {
    body.innerHTML = `
      <div class="empty-state">
        <h3>Backend not connected</h3>
        <p>Supabase is not configured in <code>config.js</code> yet. Submitting reports is disabled until the backend is connected.</p>
      </div>
    `;
    return;
  }

  if (auth.role !== "resident") {
    body.innerHTML = `
      <div class="card" style="max-width:560px;">
        <h2>Resident Google sign-in required</h2>
        <p class="muted">
          To submit a report, please sign in with Google. Your email address and Google name are
          <strong>never shown publicly</strong> — public pages display <em>"Reported by a resident"</em>.
        </p>
        ${auth.isLoggedIn ? `<div class="alert alert-info">You are currently signed in as <strong>${escapeHtml(auth.role)}</strong>. Sign out first to report as a resident.</div>` : ""}
        <button type="button" class="btn btn-primary" id="rf-google-btn">Continue with Google</button>
      </div>
    `;
    body.querySelector("#rf-google-btn")?.addEventListener("click", () => ctx.openLoginModal("resident"));
    return;
  }

  const leafletReady = Boolean(window.L && typeof window.L.map === "function");

  body.innerHTML = `
    <div class="notice-box" style="margin-bottom:1.1rem;">
      Reports are stored in this student prototype only and are <strong>not sent to BBMP or any government authority</strong>.
      Residents may submit up to 5 new reports per day.
    </div>

    <div id="rf-feedback"></div>

    <form id="rf-form" class="card" novalidate>
      <label class="field">
        <span>Issue title *</span>
        <input type="text" id="rf-title" maxlength="120" required placeholder="e.g. Leaning rain tree branch near park gate" />
      </label>

      <label class="field">
        <span>Category *</span>
        <select id="rf-category" required>
          <option value="">Select a category...</option>
          ${CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("")}
        </select>
      </label>

      <label class="field">
        <span>Description *</span>
        <textarea id="rf-description" maxlength="2000" required placeholder="Describe what you observed and any helpful landmarks (no personal contact info)."></textarea>
      </label>

      <label class="field">
        <span>Location or area name *</span>
        <input type="text" id="rf-location" maxlength="200" required placeholder="e.g. Near East Gate, College Main Quad (or public park/road name)" />
      </label>
      <p class="field-hint">Do not enter a home address, apartment number, phone, or email.</p>

      <div class="grid-2">
        <label class="field">
          <span>Date you noticed the issue (optional)</span>
          <input type="date" id="rf-date-noticed" />
        </label>

        <label class="field">
          <span>Photo (optional — JPG, PNG, WebP, max 5 MB)</span>
          <input type="file" id="rf-photo" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" />
        </label>
      </div>
      <p class="field-hint">Photos are re-encoded in your browser before upload to remove metadata including GPS location.</p>
      <div id="rf-photo-preview" class="preview-row"></div>

      <fieldset style="border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.9rem; margin:1rem 0;">
        <legend style="font-weight:700; padding:0 0.4rem; font-size:0.92rem;">Optional map pin / coordinates</legend>
        <p class="muted small" style="margin-bottom:0.6rem;">
          Leave blank if you prefer not to share exact coordinates. We never guess coordinates from text.
        </p>
        <div class="grid-2">
          <label class="field" style="margin-bottom:0.5rem;">
            <span>Latitude (optional)</span>
            <input type="number" step="any" min="-90" max="90" id="rf-lat" placeholder="e.g. 12.9716" />
          </label>
          <label class="field" style="margin-bottom:0.5rem;">
            <span>Longitude (optional)</span>
            <input type="number" step="any" min="-180" max="180" id="rf-lng" placeholder="e.g. 77.5946" />
          </label>
        </div>
        <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center; margin-bottom:0.5rem;">
          <button type="button" id="rf-clear-pin" class="btn btn-secondary btn-sm">Clear coordinates</button>
          <label class="checkbox-field" style="margin:0;">
            <input type="checkbox" id="rf-approx" />
            <span>This location is approximate</span>
          </label>
        </div>
        ${leafletReady ? `<div id="rf-picker-map" class="map-picker-box" aria-label="Click to optionally place a map pin"></div><p class="muted small" style="margin:0.4rem 0 0;">Click on the map to set optional coordinates.</p>` : `<p class="muted small">Map picker unavailable — you may type latitude/longitude above or leave blank.</p>`}
      </fieldset>

      <label class="checkbox-field">
        <input type="checkbox" id="rf-consent-public" required />
        <span>I agree this photo and location description may be shown publicly *</span>
      </label>

      <label class="checkbox-field">
        <input type="checkbox" id="rf-consent-nofaces" required />
        <span>No faces or private property in the photo. *</span>
      </label>

      <div style="margin-top:1.1rem; display:flex; gap:0.75rem; flex-wrap:wrap; align-items:center;">
        <button type="submit" id="rf-submit" class="btn btn-primary btn-lg">Submit Report</button>
        <a href="#/reports" class="btn btn-secondary">Cancel</a>
      </div>
    </form>
  `;

  const latEl = body.querySelector("#rf-lat");
  const lngEl = body.querySelector("#rf-lng");
  const photoEl = body.querySelector("#rf-photo");
  const previewEl = body.querySelector("#rf-photo-preview");
  const feedbackEl = body.querySelector("#rf-feedback");
  const submitBtn = body.querySelector("#rf-submit");

  // Restrict date noticed to today or earlier
  body.querySelector("#rf-date-noticed").max = new Date().toISOString().split("T")[0];

  if (leafletReady) {
    try {
      const mapEl = body.querySelector("#rf-picker-map");
      pickerMap = window.L.map(mapEl).setView([12.9716, 77.5946], 12);
      window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(pickerMap);

      pickerMap.on("click", (e) => {
        const lat = e.latlng.lat.toFixed(6);
        const lng = e.latlng.lng.toFixed(6);
        latEl.value = lat;
        lngEl.value = lng;
        if (pickerMarker) {
          pickerMarker.setLatLng(e.latlng);
        } else {
          pickerMarker = window.L.marker(e.latlng).addTo(pickerMap);
        }
      });
    } catch {
      // Map picker is purely optional
    }
  }

  body.querySelector("#rf-clear-pin").addEventListener("click", () => {
    latEl.value = "";
    lngEl.value = "";
    if (pickerMarker && pickerMap) {
      pickerMap.removeLayer(pickerMarker);
      pickerMarker = null;
    }
  });

  photoEl.addEventListener("change", () => {
    previewEl.innerHTML = "";
    const file = photoEl.files?.[0];
    if (!file) return;
    const err = validatePhotoFile(file);
    if (err) {
      feedbackEl.innerHTML = `<div class="alert alert-error">${escapeHtml(err)}</div>`;
      photoEl.value = "";
      return;
    }
    feedbackEl.innerHTML = "";
    const url = URL.createObjectURL(file);
    const img = document.createElement("img");
    img.src = url;
    img.alt = "Selected photo preview";
    img.onload = () => URL.revokeObjectURL(url);
    previewEl.appendChild(img);
  });

  body.querySelector("#rf-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    feedbackEl.innerHTML = "";

    const data = {
      title: body.querySelector("#rf-title").value,
      category: body.querySelector("#rf-category").value,
      description: body.querySelector("#rf-description").value,
      location_text: body.querySelector("#rf-location").value,
      latitude: latEl.value.trim(),
      longitude: lngEl.value.trim(),
      is_approximate: body.querySelector("#rf-approx").checked,
      date_noticed: body.querySelector("#rf-date-noticed").value || null,
      public_photo_consent: body.querySelector("#rf-consent-public").checked,
      no_faces_consent: body.querySelector("#rf-consent-nofaces").checked,
    };

    const errors = validateReportInput(data);
    const file = photoEl.files?.[0] || null;
    if (file) {
      const fErr = validatePhotoFile(file);
      if (fErr) errors.push(fErr);
    }

    if (errors.length > 0) {
      feedbackEl.innerHTML = `<div class="alert alert-error"><strong>Please fix the following:</strong><ul style="margin:0.4rem 0 0; padding-left:1.2rem;">${errors.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul></div>`;
      feedbackEl.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Submitting...";

    try {
      const created = await submitResidentReport(data, file);
      if (pickerMap) {
        pickerMap.remove();
        pickerMap = null;
        pickerMarker = null;
      }
      body.innerHTML = `
        <div class="card" style="max-width:600px;">
          <span class="badge badge-open" style="margin-bottom:0.6rem;">Report Submitted</span>
          <h2>Thank you for reporting!</h2>
          <p>Your report has been saved with unique report ID:</p>
          <p style="font-family:ui-monospace,SFMono-Regular,monospace; font-size:1.35rem; font-weight:800; color:var(--primary);">
            ${escapeHtml(created.report_code)}
          </p>
          <p class="muted small">
            Public pages show <em>"Reported by a resident"</em> — your email and Google name are kept private.
            This report is not forwarded to BBMP or any official authority.
          </p>
          <div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-top:1rem;">
            <a href="#/reports/${encodeURIComponent(created.report_code)}" class="btn btn-primary">View Report Details</a>
            <a href="#/my-reports" class="btn btn-secondary">Go to My Reports</a>
            <a href="#/report" class="btn btn-secondary">Submit Another</a>
          </div>
        </div>
      `;
    } catch (err) {
      feedbackEl.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      submitBtn.disabled = false;
      submitBtn.textContent = "Submit Report";
    }
  });
}

