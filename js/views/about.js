/**
 * About and Contact Page View
 */
import { escapeHtml } from "../security.js";
import { getConfig } from "../supabaseClient.js";

export function renderAbout(container) {
  const { contactText } = getConfig();
  const safeContact = contactText ? escapeHtml(contactText) : "Contact details not provided yet.";

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>About &amp; Contact</h1>
        <p class="muted">Purpose, privacy notes, and prototype limitations.</p>
      </div>
    </div>

    <div class="notice-box" style="margin-bottom: 1.25rem;">
      <strong>Important Notice:</strong> GreenConnect Bengaluru is a <strong>student Innovation and Design Project prototype</strong>
      built for one college campus or one Bengaluru neighbourhood. It is <strong>NOT an official BBMP or government platform</strong>.
      Reports are not forwarded to BBMP or any civic authority.
    </div>

    <div class="grid-2" style="margin-bottom: 1rem;">
      <div class="card">
        <h2>Project Purpose</h2>
        <p>
          GreenConnect Bengaluru provides a simple, structured workflow for documenting tree and green-space issues,
          coordinating local volunteers, and recording outcomes transparently:
          <em>User reports &rarr; Volunteer accepts &rarr; Volunteer posts progress &rarr; Admin reviews and sets status &rarr; outcome recorded.</em>
        </p>
        <p class="muted">
          This platform supports urban greening by encouraging timely maintenance of saplings, planters,
          tree pits, and shared neighbourhood parks while preserving public privacy.
        </p>
      </div>

      <div class="card">
        <h2>Intended Users</h2>
        <ul style="margin: 0; padding-left: 1.2rem;">
          <li><strong>Residents:</strong> Report issues (with Google sign-in) and view progress read-only.</li>
          <li><strong>Volunteers:</strong> Claim open reports, visit the site, and post progress updates with photos.</li>
          <li><strong>Project Admins:</strong> Review reports, update statuses, moderate users/volunteers, and export CSV records.</li>
        </ul>
      </div>
    </div>

    <div class="card">
      <h2>Volunteer Identity &amp; Privacy Limitations</h2>
      <ul style="margin: 0; padding-left: 1.2rem;">
        <li>
          <strong>Unverified volunteer usernames:</strong> Volunteer login uses a shared server-checked password and a
          self-typed display name (3–30 characters). Volunteers are displayed as
          <em>"Volunteer: &lt;username&gt; (name not verified)"</em>. Anyone with the volunteer password who types the
          same username acts as that volunteer.
        </li>
        <li>
          <strong>Admin role clarity:</strong> "Verified" status means a project Admin reviewed the report — it is
          <strong>not</strong> official or government verification.
        </li>
        <li>
          <strong>Resident privacy:</strong> Public pages never display a resident's email address or Google name.
          Reports show <em>"Reported by a resident"</em>.
        </li>
        <li>
          <strong>Photo metadata protection:</strong> Uploaded JPG, PNG, and WebP photos (max 5 MB) are re-encoded in
          your browser before upload to strip embedded metadata including GPS coordinates.
        </li>
        <li>
          <strong>No automatic actions:</strong> No status ever changes automatically. Accepted reports with no progress
          update for 14 days are flagged visually on the Admin dashboard only.
        </li>
      </ul>
    </div>

    <div class="card">
      <h2>Contact</h2>
      <p>${safeContact}</p>
    </div>
  `;
}

