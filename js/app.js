/**
 * GreenConnect Bengaluru — Main App Shell, Hash Router & Modals
 */
import { escapeHtml } from "./security.js";
import { isBackendConfigured, verifyBackend } from "./supabaseClient.js";
import { initAuth, getAuthState, onAuthChange, signInWithGoogle, loginWithRolePassword, signOutAll } from "./auth.js";
import { renderHome } from "./views/home.js";
import { renderReports } from "./views/reports.js";
import { renderReportDetail } from "./views/reportDetail.js";
import { renderReportForm } from "./views/reportForm.js";
import { renderMyReports } from "./views/myReports.js";
import { renderMap } from "./views/mapView.js";
import { renderVolunteer } from "./views/volunteer.js";
import { renderAdmin } from "./views/admin.js";
import { renderAbout } from "./views/about.js";

const appRoot = document.getElementById("app-root");
const backendWarning = document.getElementById("backend-warning");
const mainNav = document.getElementById("main-nav");
const mobileMenuBtn = document.getElementById("mobile-menu-btn");
const headerAuthArea = document.getElementById("header-auth-area");

const navMyReports = document.getElementById("nav-my-reports");
const navVolunteer = document.getElementById("nav-volunteer");
const navAdmin = document.getElementById("nav-admin");

const loginModal = document.getElementById("login-modal");
const loginError = document.getElementById("login-error");
const loginPanelResident = document.getElementById("login-panel-resident");
const loginFormVolunteer = document.getElementById("login-form-volunteer");
const loginFormAdmin = document.getElementById("login-form-admin");

const confirmModal = document.getElementById("confirm-modal");
const confirmTitle = document.getElementById("confirm-modal-title");
const confirmMessage = document.getElementById("confirm-modal-message");
let pendingConfirmAction = null;

function toast(message, type = "info") {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${type === "error" ? "toast-error" : type === "success" ? "toast-success" : ""}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function showLoginTab(tab) {
  loginError.classList.add("hidden");
  loginError.textContent = "";
  document.querySelectorAll("[data-login-tab]").forEach((btn) => {
    const active = btn.dataset.loginTab === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  loginPanelResident.classList.toggle("hidden", tab !== "resident");
  loginFormVolunteer.classList.toggle("hidden", tab !== "volunteer");
  loginFormAdmin.classList.toggle("hidden", tab !== "admin");
}

function openLoginModal(initialTab = "resident") {
  showLoginTab(initialTab);
  loginModal.classList.remove("hidden");
}

function closeLoginModal() {
  loginModal.classList.add("hidden");
  loginFormVolunteer.reset();
  loginFormAdmin.reset();
  loginError.classList.add("hidden");
}

function openConfirmModal(title, message, onConfirm) {
  confirmTitle.textContent = title;
  confirmMessage.textContent = message;
  pendingConfirmAction = onConfirm;
  confirmModal.classList.remove("hidden");
}

function closeConfirmModal() {
  confirmModal.classList.add("hidden");
  pendingConfirmAction = null;
}

const ctx = {
  toast,
  openLoginModal,
  openConfirmModal,
};

function updateHeaderUI(auth) {
  navMyReports.classList.toggle("hidden", auth.role !== "resident");
  navVolunteer.classList.toggle("hidden", auth.role !== "volunteer" && auth.role !== "admin");
  navAdmin.classList.toggle("hidden", auth.role !== "admin");

  if (!auth.isLoggedIn) {
    headerAuthArea.innerHTML = `<button type="button" class="btn btn-primary btn-sm" id="header-signin-btn">Sign in</button>`;
    headerAuthArea.querySelector("#header-signin-btn").addEventListener("click", () => openLoginModal("resident"));
    return;
  }

  let label = "Resident (signed in)";
  if (auth.role === "volunteer") label = `Volunteer: ${auth.username}`;
  if (auth.role === "admin") label = `Admin: ${auth.username}`;

  headerAuthArea.innerHTML = `
    <span class="session-pill" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
    <button type="button" class="btn btn-secondary btn-sm" id="header-signout-btn">Sign out</button>
  `;
  headerAuthArea.querySelector("#header-signout-btn").addEventListener("click", async () => {
    await signOutAll();
    toast("Signed out.", "info");
    if (window.location.hash === "#/admin" || window.location.hash === "#/volunteer" || window.location.hash === "#/my-reports") {
      window.location.hash = "#/";
    } else {
      route();
    }
  });
}

function updateActiveNav(path) {
  mainNav.querySelectorAll("a[data-route]").forEach((link) => {
    const r = link.dataset.route;
    const isActive = r === "/" ? path === "/" : path === r || path.startsWith(r + "/");
    link.classList.toggle("active", isActive);
  });
}

function route() {
  const rawHash = window.location.hash || "#/";
  const path = rawHash.startsWith("#") ? rawHash.slice(1) : rawHash;
  const cleanPath = path.split("?")[0] || "/";

  mainNav.classList.remove("open");
  mobileMenuBtn.setAttribute("aria-expanded", "false");
  updateActiveNav(cleanPath);

  if (cleanPath === "/" || cleanPath === "") {
    renderHome(appRoot, ctx);
  } else if (cleanPath === "/reports") {
    renderReports(appRoot, ctx);
  } else if (cleanPath.startsWith("/reports/")) {
    const idOrCode = cleanPath.slice("/reports/".length);
    renderReportDetail(appRoot, ctx, idOrCode);
  } else if (cleanPath === "/report") {
    renderReportForm(appRoot, ctx);
  } else if (cleanPath === "/my-reports") {
    renderMyReports(appRoot, ctx);
  } else if (cleanPath === "/map") {
    renderMap(appRoot, ctx);
  } else if (cleanPath === "/volunteer") {
    renderVolunteer(appRoot, ctx);
  } else if (cleanPath === "/admin") {
    renderAdmin(appRoot, ctx);
  } else if (cleanPath === "/about") {
    renderAbout(appRoot, ctx);
  } else {
    renderHome(appRoot, ctx);
  }

  window.scrollTo({ top: 0, behavior: "auto" });
}

// Wire mobile menu
mobileMenuBtn.addEventListener("click", () => {
  const open = mainNav.classList.toggle("open");
  mobileMenuBtn.setAttribute("aria-expanded", String(open));
});

// Wire login modal
document.getElementById("login-modal-close").addEventListener("click", closeLoginModal);
loginModal.addEventListener("click", (e) => {
  if (e.target === loginModal) closeLoginModal();
});
document.querySelectorAll("[data-login-tab]").forEach((btn) => {
  btn.addEventListener("click", () => showLoginTab(btn.dataset.loginTab));
});

document.getElementById("btn-google-login").addEventListener("click", async () => {
  loginError.classList.add("hidden");
  try {
    await signInWithGoogle();
  } catch (err) {
    loginError.textContent = err.message;
    loginError.classList.remove("hidden");
  }
});

loginFormVolunteer.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.classList.add("hidden");
  const username = document.getElementById("vol-username").value;
  const password = document.getElementById("vol-password").value;
  const submitBtn = loginFormVolunteer.querySelector("button[type='submit']");
  submitBtn.disabled = true;
  submitBtn.textContent = "Checking...";
  try {
    await loginWithRolePassword("volunteer", username, password);
    closeLoginModal();
    toast("Volunteer login successful.", "success");
    window.location.hash = "#/volunteer";
    route();
  } catch (err) {
    loginError.textContent = err.message;
    loginError.classList.remove("hidden");
  } finally {
    document.getElementById("vol-password").value = "";
    submitBtn.disabled = false;
    submitBtn.textContent = "Volunteer Login";
  }
});

loginFormAdmin.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.classList.add("hidden");
  const username = document.getElementById("admin-username").value;
  const password = document.getElementById("admin-password").value;
  const submitBtn = loginFormAdmin.querySelector("button[type='submit']");
  submitBtn.disabled = true;
  submitBtn.textContent = "Checking...";
  try {
    await loginWithRolePassword("admin", username, password);
    closeLoginModal();
    toast("Admin login successful.", "success");
    window.location.hash = "#/admin";
    route();
  } catch (err) {
    loginError.textContent = err.message;
    loginError.classList.remove("hidden");
  } finally {
    document.getElementById("admin-password").value = "";
    submitBtn.disabled = false;
    submitBtn.textContent = "Admin Login";
  }
});

// Wire confirm modal
document.getElementById("confirm-modal-close").addEventListener("click", closeConfirmModal);
document.getElementById("confirm-cancel-btn").addEventListener("click", closeConfirmModal);
confirmModal.addEventListener("click", (e) => {
  if (e.target === confirmModal) closeConfirmModal();
});
document.getElementById("confirm-ok-btn").addEventListener("click", async () => {
  const fn = pendingConfirmAction;
  closeConfirmModal();
  if (typeof fn === "function") {
    await fn();
  }
});

// Escape key closes modals
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!loginModal.classList.contains("hidden")) closeLoginModal();
    if (!confirmModal.classList.contains("hidden")) closeConfirmModal();
  }
});

// Boot
async function boot() {
  await verifyBackend();
  if (!isBackendConfigured()) {
    backendWarning.classList.remove("hidden");
  }
  onAuthChange((auth) => {
    updateHeaderUI(auth);
  });
  await initAuth();
  updateHeaderUI(getAuthState());
  window.addEventListener("hashchange", route);
  route();
}

boot().catch((error) => {
  console.error("GreenConnect startup failed.", error);
  appRoot.innerHTML = `
    <section class="card" role="alert" style="max-width: 760px; margin: 2rem auto; padding: 2rem;">
      <span class="badge badge-warn">Startup error</span>
      <h1 style="margin-top: 1rem;">GreenConnect could not finish loading</h1>
      <p class="muted">${escapeHtml(error?.message || "A required frontend resource failed to load.")}</p>
      <p class="muted">Refresh the page. If this page was opened from a file, run <strong>run-local.bat</strong> and open it through the local server.</p>
    </section>`;
});

