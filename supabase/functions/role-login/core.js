// Pure login logic, shared by the Edge Function and the Node tests. Never logs passwords.
const enc = new TextEncoder();
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hmac = async (key, data) => crypto.subtle.sign("HMAC",
  await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(data));

// Compares fixed-length HMAC digests so timing does not depend on the password.
export async function safeEqual(a, b) {
  const key = crypto.randomUUID();
  const [x, y] = (await Promise.all([hmac(key, a), hmac(key, b)])).map((v) => new Uint8Array(v));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function signJwt(claims, secret) {
  const body = [{ alg: "HS256", typ: "JWT" }, claims].map((p) => b64url(enc.encode(JSON.stringify(p)))).join(".");
  return `${body}.${b64url(await hmac(secret, body))}`;
}

const FAIL = [401, { status: "error", error: "Incorrect username or password" }];
const LOCKED = [429, { status: "error", error: "Too many attempts. Try again in 15 minutes." }];

export async function handleLogin(body, ip, { passwords, jwtSecret, rpc, now = Date.now() }) {
  if (!(await rpc("login_begin", { p_ip: ip }))) return LOCKED;
  const { role, username, password } = body || {};
  const name = typeof username === "string" ? username.trim() : "";
  const expected = role === "admin" ? passwords.admin : role === "volunteer" ? passwords.volunteer : null;
  const nameOk = name.length >= (role === "volunteer" ? 3 : 2) && name.length <= 30 && !/[\x00-\x1f<>]/.test(name);
  const passOk = await safeEqual(typeof password === "string" ? password : "", expected || crypto.randomUUID());
  if (!expected || !nameOk || !passOk || !(await rpc("login_succeeded", { p_ip: ip, p_role: role, p_username: name }))) {
    await rpc("login_failed", { p_ip: ip });
    return FAIL;
  }
  const iat = Math.floor(now / 1000), exp = iat + 8 * 3600;
  const token = await signJwt({ role: "authenticated", aud: "authenticated", sub: crypto.randomUUID(), app_role: role, username: name, iat, exp }, jwtSecret);
  return [200, { status: "success", token, role, username: name, expiresAt: new Date(exp * 1000).toISOString() }];
}
