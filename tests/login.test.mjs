import test from "node:test";
import assert from "node:assert/strict";
import { handleLogin, safeEqual } from "../supabase/functions/role-login/core.js";

// throwaway values generated per run; real secrets never appear in tests
const passwords = { admin: crypto.randomUUID(), volunteer: crypto.randomUUID() };
const deps = (allowed = true) => ({ passwords, jwtSecret: "test-only", rpc: async (f) => (f === "login_begin" ? allowed : true) });

test("constant-time compare helper", async () => {
  assert.equal(await safeEqual("a", "a"), true);
  assert.equal(await safeEqual("a", "ab"), false);
});
test("success issues role claims and never echoes the password", async () => {
  const [status, body] = await handleLogin({ role: "admin", username: "Al", password: passwords.admin }, "ip", deps());
  assert.equal(status, 200);
  const claims = JSON.parse(Buffer.from(body.token.split(".")[1], "base64url"));
  assert.deepEqual([claims.role, claims.app_role, claims.username], ["authenticated", "admin", "Al"]);
  assert.ok(!JSON.stringify(body).includes(passwords.admin));
});
test("generic failure for wrong password, wrong role, bad role", async () => {
  for (const b of [{ role: "admin", username: "Al", password: passwords.volunteer }, { role: "root", username: "Al", password: passwords.admin }, null]) {
    const [status, body] = await handleLogin(b, "ip", deps());
    assert.deepEqual([status, body.error], [401, "Incorrect username or password"]);
  }
});
test("locked IP is rejected even with the right password", async () => {
  const [status] = await handleLogin({ role: "admin", username: "Al", password: passwords.admin }, "ip", deps(false));
  assert.equal(status, 429);
});
