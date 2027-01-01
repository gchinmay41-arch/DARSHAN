# GreenConnect Bengaluru

A student prototype for reporting tree and green-space issues in one Bengaluru campus or neighbourhood. It is not a BBMP or government service, and reports are not sent to any authority.

## Current project state

This ZIP contains a responsive vanilla JavaScript frontend with pages for home, reports, report details, map, resident reports, volunteer workflows, admin screens, and about/contact. The UI and API layer are written to use Supabase. The Supabase project URL and public publishable key are configured in `config.js`. The project dashboard currently shows no database migrations and no Edge Functions, so `BACKEND_READY` remains false and the app disables saving, login, uploads, and admin actions. The schema, RLS/storage policies, and `role-login` Edge Function still need to be implemented, reviewed, and deployed.

## Run locally

On Windows, double-click `run-local.bat` in this folder. It uses the included zero-dependency Node server and opens the preview in your browser. Keep its server window open while using the site. This is required because browsers block the app's JavaScript modules when `index.html` is opened directly as a `file://` URL.

You can also serve this directory over HTTP yourself. For example, with Node.js installed:

```sh
node dev-server.js
```

The server opens `http://127.0.0.1:8765`. The site will show a backend-not-ready banner until the required Supabase schema, policies, and Edge Function have been deployed and `BACKEND_READY` is set to `true`. Never put a service-role key or a password secret in frontend config.

## Supabase and Netlify setup status

The connection is not complete yet. Required backend deliverables are a Postgres schema with RLS policies, storage policies for `greenconnect-photos`, and the `role-login` Edge Function with server-side lockout and secret checks. Those files are absent from the supplied ZIP. The project dashboard currently reports no migrations and zero Edge Functions. Configure them before enabling backend actions:

1. Create a Supabase project and apply the project schema/migrations and storage policies.
2. Enable Google under Supabase Authentication providers. In Google Cloud, create an OAuth client, add the Supabase callback URL shown by Supabase, and register the deployed site and local development URLs in Supabase's redirect URL allowlist.
3. Set Supabase Edge Function secrets named `VOLUNTEER_PASSWORD` and `ADMIN_PASSWORD` using the values supplied in the project brief. Do not put either value in source, build variables, browser config, or Git.
4. Deploy the `role-login` Edge Function only after its implementation and database-backed IP lockout have been reviewed.
5. Set Netlify `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the project's public URL and anon key. Add a build step that safely generates `config.js` from those environment variables, or set the public values in `config.js` before deployment. These two values are public; all other keys remain server-side.
6. Set the OAuth redirect URL to the deployed site URL. Confirm the Supabase and Google redirect allowlists match it.
7. Test report submission, RLS, acceptance concurrency/limits, role permissions, lockout, and photo metadata removal using separate accounts before opening the site to users.

The dashboard provided the project URL and public publishable key, which are present in `config.js`. The setup instructions above are not evidence that the backend is deployed or that the project-brief tests pass.

## Make the Netlify site reachable by other people

The current Netlify preview is marked **private**. Anyone outside your Netlify account may be unable to open it even though the production URL exists. In Netlify, open the site's **Manage** settings and change site access/visibility to **Public** (the exact menu label can vary). Confirm the change, then share `https://darshan-kyn4.netlify.app/`. If you keep the site private, other people will need the access Netlify requires for private sites. Making the site public only changes who can view the frontend; it does not complete Supabase or enable report submission.

## Current implementation boundaries

- The client includes Supabase Auth, CRUD/RPC calls, image re-encoding, public report browsing, and admin/volunteer UI code.
- Those calls depend on database tables, RLS, RPCs, storage policies, and an Edge Function that are not part of the ZIP.
- The Netlify config publishes the project root and applies security headers, but it does not generate Supabase config from environment variables.
- Google OAuth, persistence, password logins, database-enforced permissions, and the specified end-to-end tests remain unverified until a Supabase project is connected.


