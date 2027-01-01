import { createClient } from "npm:@supabase/supabase-js@2";
import { handleLogin } from "./core.js";

const env = (k: string) => Deno.env.get(k) ?? "";
const serverKey = () => {
  try { const k = JSON.parse(env("SUPABASE_SECRET_KEYS")).default; if (k) return k; } catch { /* legacy project */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
};
const origins = ["https://darshan-coral-two.vercel.app", "https://darshan-kyn4.netlify.app", "http://127.0.0.1:8765", "http://localhost:8765"];

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = {
    "Access-Control-Allow-Origin": origins.includes(origin) ? origin : origins[0],
    "Access-Control-Allow-Headers": "content-type, apikey",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });

  const passwords = { admin: env("ADMIN_PASSWORD"), volunteer: env("VOLUNTEER_PASSWORD") };
  const jwtSecret = env("ROLE_JWT_SECRET");
  const configured = Boolean(passwords.admin && passwords.volunteer && jwtSecret);
  if (req.method === "GET") return reply(configured ? 200 : 503, { configured });
  if (req.method !== "POST" || !configured) return reply(configured ? 405 : 503, { status: "error", error: "Login is unavailable." });

  // Client IP as set by the platform edge; a client-supplied body value is never used.
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown";
  const db = createClient(env("SUPABASE_URL"), serverKey(), { auth: { persistSession: false } });
  try {
    const body = await req.json().catch(() => null);
    const [status, payload] = await handleLogin(body, ip, {
      passwords, jwtSecret,
      rpc: async (fn: string, args: Record<string, unknown>) => {
        const { data, error } = await db.rpc(fn, args);
        if (error) throw new Error(error.code);
        return data;
      },
    });
    return reply(status as number, payload);
  } catch {
    return reply(500, { status: "error", error: "Login is unavailable." });
  }
});
