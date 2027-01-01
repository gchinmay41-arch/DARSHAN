/**
 * GreenConnect Bengaluru — Supabase Client Initialization
 * Keeps resident Google Auth client separate from the custom-JWT Volunteer/Admin client
 * so Postgres RLS always verifies the active role token directly.
 */

const ROLE_SESSION_STORAGE_KEY = "gc_role_session_v1";

let residentClient = null;
let cachedRoleToken = null;
let cachedRoleClient = null;

export function getConfig() {
  const cfg = window.GC_CONFIG || {};
  return {
    url: String(cfg.SUPABASE_URL || "").trim().replace(/\/+$/, ""),
    anonKey: String(cfg.SUPABASE_ANON_KEY || "").trim(),
    roleLoginUrl: String(cfg.ROLE_LOGIN_URL || "").trim(),
    redirectUrl: String(cfg.REDIRECT_URL || "").trim(),
    contactText: String(cfg.CONTACT_TEXT || "").trim(),
  };
}

export function isBackendConfigured() {
  const { url, anonKey } = getConfig();
  const backendReady = window.GC_CONFIG?.BACKEND_READY === true;
  return Boolean(backendReady && url && anonKey && window.supabase && typeof window.supabase.createClient === "function");
}

/**
 * BACKEND_READY only permits a check. The app stays disabled unless the live
 * database and login function both confirm they are set up.
 */
export async function verifyBackend() {
  if (!isBackendConfigured()) return;
  const { url, anonKey } = getConfig();
  try {
    const signal = AbortSignal.timeout(8000);
    const [db, fn] = await Promise.all([
      fetch(`${url}/rest/v1/rpc/backend_health`, { method: "POST", headers: { apikey: anonKey, "Content-Type": "application/json" }, body: "{}", signal }),
      fetch(getRoleLoginEndpoint(), { headers: { apikey: anonKey }, signal }),
    ]);
    if (db.ok && (await db.json()) === true && fn.ok) return;
  } catch { /* unreachable counts as not ready */ }
  window.GC_CONFIG.BACKEND_READY = false;
}

export function getRoleLoginEndpoint() {
  const { url, roleLoginUrl } = getConfig();
  if (roleLoginUrl) return roleLoginUrl;
  return url ? `${url}/functions/v1/role-login` : "";
}

/**
 * Public / Google Resident Supabase client.
 */
export function getResidentClient() {
  if (!isBackendConfigured()) return null;
  if (!residentClient) {
    const { url, anonKey } = getConfig();
    residentClient = window.supabase.createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce", // keeps OAuth data out of the #/ hash router
        storageKey: "gc_resident_auth",
      },
    });
  }
  return residentClient;
}

/**
 * Read active Volunteer/Admin JWT session from sessionStorage.
 */
export function getStoredRoleSession() {
  try {
    const raw = sessionStorage.getItem(ROLE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.token || !parsed.role || !parsed.username || !parsed.expiresAt) {
      sessionStorage.removeItem(ROLE_SESSION_STORAGE_KEY);
      return null;
    }
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      sessionStorage.removeItem(ROLE_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveRoleSession(session) {
  sessionStorage.setItem(ROLE_SESSION_STORAGE_KEY, JSON.stringify(session));
  cachedRoleToken = null;
  cachedRoleClient = null;
}

export function clearRoleSession() {
  sessionStorage.removeItem(ROLE_SESSION_STORAGE_KEY);
  cachedRoleToken = null;
  cachedRoleClient = null;
}

/**
 * Supabase client authenticated with the server-issued Volunteer/Admin JWT.
 * Used for all volunteer & admin mutations/reads so RLS enforces every permission.
 */
export function getRoleClient() {
  if (!isBackendConfigured()) return null;
  const session = getStoredRoleSession();
  if (!session) return null;

  if (cachedRoleClient && cachedRoleToken === session.token) {
    return cachedRoleClient;
  }

  const { url, anonKey } = getConfig();
  cachedRoleToken = session.token;
  cachedRoleClient = window.supabase.createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${session.token}`,
      },
    },
  });
  return cachedRoleClient;
}

/**
 * Returns the best client for public read queries (uses admin client if admin is logged in).
 */
export function getReadClient() {
  const roleSession = getStoredRoleSession();
  if (roleSession && roleSession.role === "admin") {
    return getRoleClient();
  }
  return getResidentClient();
}

