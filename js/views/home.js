/**
 * Home Page View
 */
export function renderHome(container, ctx) {
  container.innerHTML = `
    <section class="hero">
      <span class="hero-tag">Student Innovation &amp; Design Project Prototype</span>
      <h1>Community care for Bengaluru's trees and green spaces</h1>
      <p>
        GreenConnect Bengaluru helps residents document damaged trees, neglected planters, dry saplings,
        and blocked tree pits in one neighbourhood or campus — so local volunteers can respond and
        track outcomes transparently.
      </p>
      <div class="hero-actions">
        <a href="#/report" class="btn btn-primary btn-lg">Report an Issue</a>
        <a href="#/reports" class="btn btn-secondary btn-lg">Browse Reports</a>
        <a href="#/map" class="btn btn-secondary btn-lg">Explore Map</a>
      </div>
    </section>

    <div class="notice-box" style="margin-bottom: 1.5rem;">
      <strong>Prototype Notice:</strong> GreenConnect Bengaluru is a student Innovation and Design Project prototype.
      It is <strong>NOT an official BBMP or government service</strong>, and reports submitted here are never sent
      to BBMP or any civic authority.
    </div>

    <section style="margin-bottom: 1.75rem;">
      <h2>Why community participation matters</h2>
      <div class="grid-3">
        <div class="card">
          <h3>Spot problems early</h3>
          <p class="muted">
            Dry saplings, damaged tree guards, and choked tree pits often go unnoticed until a tree
            is lost. Simple local reporting helps spot issues sooner.
          </p>
        </div>
        <div class="card">
          <h3>Coordinate local volunteers</h3>
          <p class="muted">
            One volunteer accepts an issue at a time, visits the site, and posts clear progress notes
            and photos — avoiding duplicated effort.
          </p>
        </div>
        <div class="card">
          <h3>Keep a transparent record</h3>
          <p class="muted">
            Community reports, volunteer progress, and admin status updates stay clearly separated
            so everyone can see what happened and when.
          </p>
        </div>
      </div>
    </section>

    <section style="margin-bottom: 1.75rem;">
      <h2>How GreenConnect works</h2>
      <div class="grid-4">
        <div class="step-card">
          <div class="step-num">1</div>
          <h3>Resident reports</h3>
          <p class="muted small">Sign in with Google and describe the green-space issue, area, and optional photo or map pin.</p>
        </div>
        <div class="step-card">
          <div class="step-num">2</div>
          <h3>Volunteer accepts</h3>
          <p class="muted small">A volunteer claims an open report (up to 5 active at once) so ownership is clear.</p>
        </div>
        <div class="step-card">
          <div class="step-num">3</div>
          <h3>Progress posted</h3>
          <p class="muted small">After visiting the site, the volunteer adds notes and up to 4 photos (metadata stripped).</p>
        </div>
        <div class="step-card">
          <div class="step-num">4</div>
          <h3>Admin reviews</h3>
          <p class="muted small">Project admins update status with history and record the final outcome.</p>
        </div>
      </div>
    </section>

    <section>
      <h2>How you can take part</h2>
      <div class="grid-3">
        <div class="card">
          <h3>Residents</h3>
          <p class="muted">Browse reports with no login needed. Sign in with Google to submit a new issue (up to 5 per day) and follow your reports read-only. Your email is never shown publicly.</p>
          <a href="#/report" class="btn btn-primary btn-sm">Report an Issue</a>
        </div>
        <div class="card">
          <h3>Volunteers</h3>
          <p class="muted">Sign in with the volunteer login to accept open reports, post site-visit progress updates, or withdraw if you can no longer help.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="home-vol-login">Volunteer Login</button>
        </div>
        <div class="card">
          <h3>Project Admins</h3>
          <p class="muted">Project reviewers manage statuses, acceptances, volunteer/user blocks, removed items, CSV exports, and the activity log.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="home-admin-login">Admin Login</button>
        </div>
      </div>
    </section>
  `;

  container.querySelector("#home-vol-login")?.addEventListener("click", () => ctx.openLoginModal("volunteer"));
  container.querySelector("#home-admin-login")?.addEventListener("click", () => ctx.openLoginModal("admin"));
}

