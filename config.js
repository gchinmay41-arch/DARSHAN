/**
 * GreenConnect Bengaluru — Public frontend configuration.
 * Only put your public SUPABASE_URL and SUPABASE_ANON_KEY here.
 * Leave blank if backend is not connected yet — the site will show a clear
 * "Backend not connected" banner and will NOT simulate saving, login, or permissions.
 *
 * When deploying to Netlify, you can either edit this file before uploading
 * or generate config.js from Netlify environment variables during build (see SETUP.md).
 */
window.GC_CONFIG = {
  SUPABASE_URL: "https://tpkbgrtanieemeinotgp.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_eKWq24GB-29CKbO7cwvA6Q_v8McqD5E",
  // Enable only after the database schema, RLS policies, and role-login function are deployed.
  BACKEND_READY: false,
  ROLE_LOGIN_URL: "",
  REDIRECT_URL: "",
  CONTACT_TEXT: ""
};
