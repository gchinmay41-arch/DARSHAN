/**
 * GreenConnect Bengaluru — Authentication State & Flows
 * Exactly three roles:
 *   1. resident  -> Supabase Auth Google OAuth (never shows email/name publicly)
 *   2. volunteer -> Edge Function password check against VOLUNTEER_PASSWORD secret
 *   3. admin     -> Edge Function password check against ADMIN_PASSWORD secret
 */

import {
  isBackendConfigured,
  getConfig,
  getResidentClient,
  getRoleLoginEndpoint,
  getStoredRoleSession,
  saveRoleSession,
  clearRoleSession,
} from "./supabaseClient.js";

let googleUser = null;
let listeners = [];

export function onAuthChange(fn) {
  listeners.push(fn);
}

function notifyAuthChange() {
  const state = getAuthState();
  for (const fn of listeners) fn(state);
}

export async function initAuth() {
  if (!isBackendConfigured()) {
    googleUser = null;
    notifyAuthChange();
    return getAuthState();
  }

  const client = getResidentClient();
  const { data } = await client.auth.getSession();
  googleUser = data?.session?.user || null;

  client.auth.onAuthStateChange((_event, session) => {
    googleUser = session?.user || null;
    notifyAuthChange();
  });

  notifyAuthChange();
  return getAuthState();
}

export function getAuthState() {
  const roleSession = getStoredRoleSession();
  if (roleSession) {
    return {
      isLoggedIn: true,
      role: roleSession.role, // 'volunteer' | 'admin'
      username: roleSession.username,
      expiresAt: roleSession.expiresAt,
      googleUser,
    };
  }
  if (googleUser) {
    return {
      isLoggedIn: true,
      role: "resident",
      username: null,
      userId: googleUser.id,
      googleUser,
    };
  }
  return {
    isLoggedIn: false,
    role: "guest",
    username: null,
    googleUser: null,
  };
}

export async function signInWithGoogle() {
  if (!isBackendConfigured()) {
    throw new Error("Backend not connected. Configure Supabase in config.js first.");
  }
  // Ensure role session is cleared so user acts cleanly as Google resident
  clearRoleSession();

  const client = getResidentClient();
  const { redirectUrl } = getConfig();
  const target = redirectUrl || (window.location.origin + window.location.pathname);

  const { error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: target,
    },
  });
  if (error) {
    throw new Error(error.message || "Google sign-in failed.");
  }
}

export async function loginWithRolePassword(role, username, password) {
  if (!isBackendConfigured()) {
    throw new Error("Backend not connected. Configure Supabase in config.js first.");
  }
  const cleanUser = String(username || "").trim();
  const minLen = role === "volunteer" ? 3 : 2;
  if (cleanUser.length < minLen || cleanUser.length > 30) {
    throw new Error(`Username must be between ${minLen} and 30 characters.`);
  }
  if (!password) {
    throw new Error("Incorrect username or password");
  }

  const endpoint = getRoleLoginEndpoint();
  const { anonKey } = getConfig();

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
    },
    body: JSON.stringify({
      role,
      username: cleanUser,
      password,
    }),
  });

  let payload = {};
  try {
    payload = await res.json();
  } catch {
    payload = {};
  }

  if (!res.ok || payload.status !== "success" || !payload.token) {
    throw new Error(payload.error || "Incorrect username or password");
  }

  saveRoleSession({
    role: payload.role,
    username: payload.username,
    token: payload.token,
    expiresAt: payload.expiresAt,
  });

  notifyAuthChange();
  return payload;
}

export async function signOutAll() {
  clearRoleSession();
  if (isBackendConfigured()) {
    const client = getResidentClient();
    if (googleUser) {
      await client.auth.signOut();
    }
  }
  googleUser = null;
  notifyAuthChange();
}

