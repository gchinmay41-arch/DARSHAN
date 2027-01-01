# Deploying the backend

Code in this repo is **not live** until these steps are done.

## 1. Database and login function (from the repo root)
    npx supabase login
    npx supabase link --project-ref tpkbgrtanieemeinotgp
    npx supabase db push

Supabase Dashboard > Edge Functions > Secrets, add (dashboard only, so values stay out of shell history):
- `VOLUNTEER_PASSWORD` and `ADMIN_PASSWORD`: the values from the project brief (they must differ).
- `ROLE_JWT_SECRET`: Project Settings > JWT Keys > Legacy JWT Secret. Do not revoke that key, or volunteer/admin tokens stop working.

Then:

    npx supabase functions deploy role-login

## 2. Google sign-in
Google Cloud Console > Google Auth Platform: configure the consent screen (add test users or publish), then create an OAuth client of type Web application.
- Authorized JavaScript origins: `https://darshan-kyn4.netlify.app`, `http://127.0.0.1:8765`
- Authorized redirect URI: `https://tpkbgrtanieemeinotgp.supabase.co/auth/v1/callback`

Supabase > Authentication > Sign In / Providers: enable Google, paste the client ID and secret, and disable Email sign-up.
Authentication > URL Configuration:
- Site URL: `https://darshan-kyn4.netlify.app/`
- Redirect URLs: `https://darshan-kyn4.netlify.app/`, `http://127.0.0.1:8765/`

## 3. Go live
Set `BACKEND_READY: true` in `config.js`, commit and push. The app still checks `backend_health()` and the function on load and stays disabled if either fails.
Netlify needs no environment variables: `config.js` holds only the public URL and publishable key. No build command; publish directory `.`.

## 4. Verify on the live site
- Google sign-in, submit a report with a photo, then download the photo and check it has no EXIF/GPS data.
- Volunteer: accept, post progress with photos, withdraw. Admin: every tab, including permanent delete.
- Enter a wrong password 5 times: the 6th attempt must be refused. In the admin activity log, the lockout entry should show your real public IP.

## Tests
    PGHOST=... PGUSER=<local superuser> node --test tests/*.test.mjs
Uses a throwaway local database `gc_test` with stand-ins for Supabase auth/storage.

## Known limits
- The photo bucket is public: a soft-deleted report's photo stays reachable by anyone who already has its exact URL.
- EXIF/GPS is stripped by browser re-encoding only; the server checks the declared type and size, not the file bytes.
- The daily report limit follows the India (IST) calendar day.
