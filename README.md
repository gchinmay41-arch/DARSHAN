# GreenConnect Bengaluru

A student prototype for reporting tree and green-space issues in one Bengaluru campus or neighbourhood. It is not a BBMP or government service, and reports are not sent to any authority.

## Current project state

The frontend and backend code (migrations, RLS, storage policies, `role-login` function) are in this repo. They are **not yet deployed**, so `BACKEND_READY` stays false. See [DEPLOY.md](DEPLOY.md).

## Run locally

On Windows, double-click `run-local.bat` in this folder. It uses the included zero-dependency Node server and opens the preview in your browser. Keep its server window open while using the site. This is required because browsers block the app's JavaScript modules when `index.html` is opened directly as a `file://` URL.

You can also serve this directory over HTTP yourself. For example, with Node.js installed:

```sh
node dev-server.js
```

The server opens `http://127.0.0.1:8765`. The site will show a backend-not-ready banner until the required Supabase schema, policies, and Edge Function have been deployed and `BACKEND_READY` is set to `true`. Never put a service-role key or a password secret in frontend config.

## Make the Netlify site reachable by other people

The current Netlify preview is marked **private**. Anyone outside your Netlify account may be unable to open it even though the production URL exists. In Netlify, open the site's **Manage** settings and change site access/visibility to **Public** (the exact menu label can vary). Confirm the change, then share `https://darshan-kyn4.netlify.app/`. If you keep the site private, other people will need the access Netlify requires for private sites. Making the site public only changes who can view the frontend; it does not complete Supabase or enable report submission.
