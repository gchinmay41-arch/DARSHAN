/**
 * GreenConnect Bengaluru — Public frontend configuration example.
 * Copy this file to config.js and fill in ONLY your public Supabase URL and anon key.
 * NEVER place service_role keys, database passwords, VOLUNTEER_PASSWORD,
 * or ADMIN_PASSWORD in this file or any frontend file.
 */
window.GC_CONFIG = {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  // Set true only after the database schema, RLS policies, and role-login function are deployed.
  BACKEND_READY: false,
  // Optional override if your Edge Function URL differs from standard Supabase URL:
  ROLE_LOGIN_URL: "",
  // Optional site URL used for Google OAuth redirectTo (leave blank to use window.location.origin + pathname):
  REDIRECT_URL: "",
  // Leave blank to show "Contact details not provided yet." on About & Contact page:
  CONTACT_TEXT: ""
};
